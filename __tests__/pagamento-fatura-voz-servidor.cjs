/*
 * Pagamento de fatura por voz (`pagar_fatura_voz`) num Postgres de verdade (PGlite),
 * usando as tabelas e RPCs reais de `supabase/schema.sql` (`credit_card_invoices`,
 * `pagar_fatura_cartao`, `pagar_restante_fatura_cartao`) e a migration real
 * `20261206143200_pagamento_fatura_voz.sql`.
 *
 *   node __tests__/pagamento-fatura-voz-servidor.cjs
 *
 * Cobre: pagamento parcial, replay/idempotência entre app e widget, conflito de
 * payload no mesmo request_id, isolamento entre usuários e RLS, valor acima do
 * saldo, nova captura com mesmo valor e data, ciclo ambíguo vs explícito, baixa
 * manual complementar em coexistência com voz, fechamento de fim de mês (29..31)
 * em compra parcelada, nova captura do mesmo pagamento depois de um ciclo quitado
 * (achado P1 do Auditor, 06/12/2026) e mutantes que provam que cada guarda falha quando quebrada.
 * Nunca conecta à produção.
 */
'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { novoBanco, aplicar, tentar } = require('./helpers/postgres-t5.cjs');

const schema = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8').replace(/\r\n/g, '\n');
function trecho(regex, rotulo) {
  const m = schema.match(regex);
  if (!m) throw new Error('trecho do schema.sql nao encontrado: ' + rotulo + ' (o schema mudou?)');
  return m[0];
}

const MIGRATION = '20261206143200';
const USERS = {
  A: '00000000-0000-4000-8000-00000000000a',
  B: '00000000-0000-4000-8000-00000000000b',
};
const CARDS = {
  nubank: '20000000-0000-4000-8000-000000000010',
  c6: '20000000-0000-4000-8000-00000000000a',
  fimDeMes: '20000000-0000-4000-8000-000000000030',
};
const WALLET_A = '10000000-0000-4000-8000-00000000000a';

let aprovadas = 0;
const ok = (r) => { aprovadas++; console.log('  ok  ' + r); };

function hojeSaoPaulo() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function cicloDe(dataISO, fechamento) {
  const [ano, mes, dia] = dataISO.split('-').map(Number);
  const limite = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return new Date(Date.UTC(ano, mes - 1 + (dia >= Math.min(limite, fechamento) ? 1 : 0), 1));
}

async function preparar({ hojeISO = hojeSaoPaulo(), trocas = [] } = {}) {
  const db = await novoBanco();
  let pronto = false;
  try {
    await db.exec(`
      grant usage on schema public, auth to authenticated;
      grant select, insert, update, delete on all tables in schema public to authenticated;
      create function public.tem_direito_acesso() returns boolean language sql stable
        as $$ select auth.uid() is not null $$;
    `);
    await db.exec(trecho(/create table if not exists credit_card_invoices \([\s\S]*?\n\);/, 'credit_card_invoices'));
    await db.exec(trecho(/alter table credit_card_invoices\n\s+add column if not exists extra_transaction_ids[^;]*;/, 'extra_transaction_ids'));
    await db.exec(trecho(/create or replace function public\.pagar_fatura_cartao\([\s\S]*?grant execute on function public\.pagar_restante_fatura_cartao\([^;]*;/, 'pagar_fatura_cartao + restante'));
    await aplicar(db, MIGRATION, trocas);

    await db.query('insert into auth.users (id) values ($1), ($2)', [USERS.A, USERS.B]);
    await db.query(
      "insert into public.wallets (id, user_id, name, is_default) values ($1, $2, 'AUDIT carteira', true)",
      [WALLET_A, USERS.A],
    );
    await db.query(
      `insert into public.credit_cards (id, user_id, name, bank, color, limit_amount, closing_day, due_day)
       values ($1, $4, 'Nubank', 'nubank', '#664488', 10000, 10, 17),
              ($2, $4, 'C6', 'c6', '#555555', 10000, 20, 27),
              ($3, $4, 'FimMes', 'itau', '#335577', 10000, 30, 7)`,
      [CARDS.nubank, CARDS.c6, CARDS.fimDeMes, USERS.A],
    );

    const ciclo = cicloDe(hojeISO, 10);
    const compraDaFatura = new Date(Date.UTC(ciclo.getUTCFullYear(), ciclo.getUTCMonth() - 1, 12))
      .toISOString()
      .slice(0, 10);
    await db.query(
      `insert into public.transactions (user_id, type, description, amount, category, card_id, payment_method, occurred_on, wallet_id)
       values ($1, 'out', 'Compra sintética Nubank', 500, 'Outros', $2, 'credit', $4, $5),
              ($1, 'out', 'Compra sintética C6', 90, 'Outros', $3, 'credit', $4, $5),
              ($1, 'in', 'Saldo inicial sintético', 1000, 'Outros', null, null, $4, $5)`,
      [USERS.A, CARDS.nubank, CARDS.c6, compraDaFatura, WALLET_A],
    );

    const pagar = (user, args) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('app.uid', $1, true)", [user ?? '']);
        await tx.exec('set local role authenticated');
        const { rows } = await tx.query(
          'select public.pagar_fatura_voz($1, $2, $3, $4) as resultado',
          [args.p_request_id, args.p_source, args.p_kind, args.p_payload],
        );
        return rows[0].resultado;
      });

    const pagarRestanteManual = (user, args) =>
      db.transaction(async (tx) => {
        await tx.query("select set_config('app.uid', $1, true)", [user]);
        await tx.exec('set local role authenticated');
        const { rows } = await tx.query(
          'select * from public.pagar_restante_fatura_cartao($1, $2, $3, $4, $5)',
          [args.p_invoice_id, args.p_valor_ja_pago, args.p_amount, args.p_paid_on, args.p_wallet_id],
        );
        return rows[0];
      });

    const estado = async () => {
      const { rows: faturas } = await db.query(
        'select id, card_id, year, month, amount, paid_transaction_id, extra_transaction_ids from public.credit_card_invoices order by card_id, year, month',
      );
      const { rows: transacoes } = await db.query(
        'select id, type, description, amount, category, card_id, payment_method, occurred_on from public.transactions where user_id = $1 order by description, id',
        [USERS.A],
      );
      const { rows: [{ n: operacoes }] } = await db.query(
        'select count(*)::integer as n from public.voice_invoice_payments where user_id = $1',
        [USERS.A],
      );
      const consumo = transacoes
        .filter((t) => t.type === 'out' && !/^Pagamento da fatura /.test(t.description))
        .reduce((s, t) => s + Number(t.amount), 0);
      const caixa = transacoes
        .filter((t) => t.payment_method !== 'credit')
        .reduce((s, t) => s + (t.type === 'in' ? 1 : -1) * Number(t.amount), 0);
      return { faturas, transacoes, operacoes, consumo, caixa };
    };

    pronto = true;
    return { db, pagar, pagarRestanteManual, estado, hojeISO, ciclo };
  } finally {
    if (!pronto) await db.close();
  }
}

async function roteiroPrincipal(b) {
  const args = {
    p_request_id: randomUUID(),
    p_source: 'app',
    p_kind: 'invoice_payment',
    p_payload: {
      amount: 150,
      card_id: CARDS.nubank,
      wallet_id: WALLET_A,
      occurred_on: b.hojeISO,
    },
  };

  // 0. Acesso sem usuário autenticado e leitura direta de voice_invoice_payments bloqueados
  const semAuth = await tentar(() => b.pagar('', args));
  assert.equal(semAuth.ok, false);
  assert.equal(semAuth.code, '42501');

  const leituraDireta = await tentar(() =>
    b.db.transaction(async (tx) => {
      await tx.query("select set_config('app.uid', $1, true)", [USERS.A]);
      await tx.exec('set local role authenticated');
      await tx.query('select * from public.voice_invoice_payments');
    }),
  );
  assert.equal(leituraDireta.ok, false);
  assert.equal(leituraDireta.code, '42501', 'tabela voice_invoice_payments revogada para authenticated');

  // 1. Pagamento parcial inicial (R$ 150 de R$ 500 -> restam R$ 350)
  const primeiro = await b.pagar(USERS.A, args);
  assert.equal(primeiro.status, 'committed');
  assert.equal(primeiro.replayed, false);
  assert.equal(primeiro.fatura.balance, 350);
  assert.equal(primeiro.fatura.year, b.ciclo.getUTCFullYear());
  assert.equal(primeiro.fatura.month, b.ciclo.getUTCMonth());

  // 2. Replay idempotente pelo widget com mesmo request_id
  const repetido = await b.pagar(USERS.A, { ...args, p_source: 'widget' });
  assert.deepEqual(repetido, { ...primeiro, replayed: true });

  // 3. Conflito de payload para o mesmo request_id
  await assert.rejects(
    b.pagar(USERS.A, { ...args, p_payload: { ...args.p_payload, amount: 149 } }),
    /request_id ja pertence/,
  );

  // 4. Isolamento entre contas e valor acima do saldo
  await assert.rejects(b.pagar(USERS.B, args), { code: '22023', hint: 'conferir_fatura_voz' });
  await assert.rejects(
    b.pagar(USERS.A, { ...args, p_request_id: randomUUID(), p_payload: { ...args.p_payload, amount: 351 } }),
    { code: '22023', hint: 'conferir_fatura_voz' },
  );

  let dados = await b.estado();
  assert.equal(dados.operacoes, 1);
  assert.equal(dados.faturas.length, 1);
  assert.equal(Number(dados.faturas[0].amount), 150);
  assert.equal(dados.consumo, 590);
  assert.equal(dados.caixa, 850);
  assert.equal(dados.transacoes.length, 4);

  // 5. Nova captura com novo request_id mas mesmo valor e data (app e widget) pede conferência sem efeito
  for (const source of ['app', 'widget']) {
    await assert.rejects(
      b.pagar(USERS.A, { ...args, p_request_id: randomUUID(), p_source: source }),
      { code: '22023', hint: 'conferir_fatura_voz', message: /pagamento com este valor e data/ },
    );
    assert.deepEqual(await b.estado(), dados, 'novo ID repetido não altera caixa, consumo, fatura ou saídas');
  }

  // 6. Dois ciclos em aberto: sem ciclo explícito recusa; com year/month explícitos baixa a fatura certa
  const outroCiclo = new Date(Date.UTC(b.ciclo.getUTCFullYear(), b.ciclo.getUTCMonth() - 1, 1));
  const outraCompra = new Date(Date.UTC(outroCiclo.getUTCFullYear(), outroCiclo.getUTCMonth(), 5))
    .toISOString()
    .slice(0, 10);
  await b.db.query(
    "insert into public.transactions (user_id, type, description, amount, category, card_id, payment_method, occurred_on, wallet_id) values ($1, 'out', 'Compra Nubank de outro ciclo', 120, 'Outros', $2, 'credit', $3, $4)",
    [USERS.A, CARDS.nubank, outraCompra, WALLET_A],
  );

  const complemento = {
    ...args,
    p_request_id: randomUUID(),
    p_source: 'widget',
    p_payload: { ...args.p_payload, amount: 100 },
  };
  await assert.rejects(
    b.pagar(USERS.A, complemento),
    { code: '22023', hint: 'conferir_fatura_voz', message: /determinar uma única fatura com saldo/ },
  );

  complemento.p_payload.year = b.ciclo.getUTCFullYear();
  complemento.p_payload.month = b.ciclo.getUTCMonth();
  const recebido = await b.pagar(USERS.A, complemento);
  assert.equal(recebido.fatura.balance, 250);
  assert.deepEqual(await b.pagar(USERS.A, complemento), { ...recebido, replayed: true });

  dados = await b.estado();
  assert.equal(dados.operacoes, 2);
  assert.equal(dados.faturas.length, 1);
  assert.equal(Number(dados.faturas[0].amount), 250);
  assert.equal(dados.faturas[0].extra_transaction_ids.length, 1);
  assert.equal(dados.consumo, 710);
  assert.equal(dados.caixa, 750);
  assert.equal(dados.transacoes.filter((t) => /^Pagamento da fatura /.test(t.description)).length, 2);

  // 7. Pagamento manual complementar + proteção contra repetição por voz de pagamento manual
  const faturaId = dados.faturas[0].id;
  const manual = await b.pagarRestanteManual(USERS.A, {
    p_invoice_id: faturaId,
    p_valor_ja_pago: 250,
    p_amount: 50,
    p_paid_on: b.hojeISO,
    p_wallet_id: WALLET_A,
  });
  assert.equal(Number(manual.amount), 300);

  const aposManual = await b.estado();
  assert.equal(aposManual.operacoes, 2);
  assert.equal(aposManual.caixa, 700);
  assert.equal(aposManual.consumo, 710);
  assert.equal(aposManual.faturas[0].extra_transaction_ids.length, 2);

  const igualAoManual = {
    ...complemento,
    p_request_id: randomUUID(),
    p_payload: { ...complemento.p_payload, amount: 50 },
  };
  await assert.rejects(
    b.pagar(USERS.A, igualAoManual),
    { code: '22023', hint: 'conferir_fatura_voz', message: /pagamento com este valor e data/ },
  );
  assert.deepEqual(await b.estado(), aposManual);

  // 8. Cartão com closing_day = 30 e parcela > 1 ancorada na compra pai (espelho de creditoFaturas.ts)
  const paiId = (
    await b.db.query(
      `insert into public.transactions (user_id, type, description, amount, category, card_id, payment_method, occurred_on, wallet_id, installment_current, installment_total)
       values ($1, 'out', 'Notebook 1/2', 200, 'Outros', $2, 'credit', '2026-01-30', $3, 1, 2) returning id`,
      [USERS.A, CARDS.fimDeMes, WALLET_A],
    )
  ).rows[0].id;
  await b.db.query(
    `insert into public.transactions (user_id, type, description, amount, category, card_id, payment_method, occurred_on, wallet_id, installment_current, installment_total, parent_id)
     values ($1, 'out', 'Notebook 2/2', 200, 'Outros', $2, 'credit', '2026-02-28', $3, 2, 2, $4)`,
    [USERS.A, CARDS.fimDeMes, WALLET_A, paiId],
  );
  // 30/01 >= min(30, 31) => parcela 1 cai no ciclo 02/2026 (month=1); parcela 2 desloca +1 => 03/2026 (month=2)
  const quitaParcela2 = await b.pagar(USERS.A, {
    p_request_id: randomUUID(),
    p_source: 'app',
    p_kind: 'invoice_payment',
    p_payload: {
      amount: 200,
      card_id: CARDS.fimDeMes,
      wallet_id: WALLET_A,
      occurred_on: b.hojeISO,
      year: 2026,
      month: 2,
    },
  });
  assert.equal(quitaParcela2.fatura.year, 2026);
  assert.equal(quitaParcela2.fatura.month, 2);
  assert.equal(quitaParcela2.fatura.balance, 0);
}

/*
 * Achado P1 do Auditor (06/12/2026, sonda-ciclo-sql): novembro (R$ 150) e dezembro
 * (R$ 500) em aberto; baixa novembro com ciclo explícito; uma NOVA captura do mesmo
 * pagamento (mesmo cartão, valor e data, novo request_id, sem mês) baixava dezembro.
 * Agora devolve para conferência sem efeito. Reenvio com o mesmo request_id segue
 * idempotente e o controle com valor diferente continua baixando dezembro.
 */
async function roteiroCicloQuitado(b) {
  const novo = (outros = {}, source = 'app') => ({
    p_request_id: randomUUID(), p_source: source, p_kind: 'invoice_payment',
    p_payload: { card_id: CARDS.nubank, wallet_id: WALLET_A, amount: 150, occurred_on: b.hojeISO, ...outros },
  });
  await b.db.query(
    "insert into public.transactions (user_id, type, description, amount, category, card_id, payment_method, occurred_on, wallet_id) values ($1, 'out', 'Compra sintética anterior', 150, 'Outros', $2, 'credit', '2026-10-12', $3)",
    [USERS.A, CARDS.nubank, WALLET_A],
  );
  const novembro = novo({ year: 2026, month: 10 });
  const primeira = await b.pagar(USERS.A, novembro);
  assert.deepEqual(JSON.parse(JSON.stringify(primeira.fatura)), { year: 2026, month: 10, balance: 0 });
  const antes = await b.estado();
  for (const source of ['app', 'widget']) {
    await assert.rejects(
      b.pagar(USERS.A, novo({}, source)),
      { code: '22023', hint: 'conferir_fatura_voz', message: /pagamento com este valor e data/ },
      `${source}: nova captura sem mês não pode baixar dezembro depois de novembro quitado`,
    );
    assert.deepEqual(await b.estado(), antes, `${source}: recusa sem efeito em caixa, faturas ou operações`);
  }
  // Mesmo request_id: replay idempotente, não recusa.
  assert.deepEqual(await b.pagar(USERS.A, { ...novembro, p_source: 'widget' }), { ...primeira, replayed: true });
  // Controle: outro valor, sem mês, baixa a única fatura com saldo (dezembro).
  const dezembro = await b.pagar(USERS.A, novo({ amount: 100 }));
  assert.deepEqual(JSON.parse(JSON.stringify(dezembro.fatura)), { year: 2026, month: 11, balance: 400 });
}

(async () => {
  const b = await preparar({ hojeISO: '2026-12-06' });
  try {
    await roteiroPrincipal(b);
    ok('fluxo completo: parcial, replay app/widget, conflito, isolamento/RLS, valor excessivo, deduplicação valor+data, ciclo ambíguo/explícito, baixa manual complementar e fechamento 29..31');
  } finally {
    await b.db.close();
  }

  const quitado = await preparar({ hojeISO: '2026-12-06' });
  try {
    await roteiroCicloQuitado(quitado);
    ok('nova captura do mesmo pagamento após ciclo quitado devolve para conferência (app e widget), replay segue idempotente');
  } finally {
    await quitado.db.close();
  }
  const semGuardaDoCartao = await preparar({
    hojeISO: '2026-12-06',
    trocas: [['where i.user_id = v_user and i.card_id = v_card.id\n      and t.amount = v_valor', 'where false and t.amount = v_valor']],
  });
  let pegou = false;
  try {
    await roteiroCicloQuitado(semGuardaDoCartao);
  } catch {
    pegou = true;
  } finally {
    await semGuardaDoCartao.db.close();
  }
  assert.equal(pegou, true, 'mutante deveria ter falhado: sem deduplicação entre ciclos do cartão');
  ok('mutante pego: sem deduplicação entre ciclos do cartão');

  for (const [rotulo, trocas] of [
    ['sem trava de valor acima do saldo', [['if v_valor > v_total - v_pago_antes then', 'if false then']]],
    ['sem deduplicação de mesmo valor e data', [['and t.amount = v_valor and t.occurred_on = v_data', 'and false']]],
    ['sem recusa de múltiplos ciclos em aberto', [['coalesce(cardinality(v_ciclos), 0) <> 1', 'false']]],
    ['sem detecção de conflito de payload no mesmo request_id', [['if v_existente.payload is distinct from p_payload then', 'if false then']]],
  ]) {
    const mutante = await preparar({ hojeISO: '2026-12-06', trocas });
    let falhou = false;
    try {
      await roteiroPrincipal(mutante);
    } catch {
      falhou = true;
    } finally {
      await mutante.db.close();
    }
    assert.equal(falhou, true, 'mutante deveria ter falhado: ' + rotulo);
    ok('mutante pego: ' + rotulo);
  }

  console.log(`\npagamento-fatura-voz-servidor: ${aprovadas} verificações passaram.`);
})().catch((erro) => {
  console.error(erro);
  process.exitCode = 1;
});
