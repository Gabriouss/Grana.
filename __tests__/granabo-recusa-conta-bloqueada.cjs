/*
 * O Granabô recusa conta bloqueada, e recusa ANTES de gastar qualquer coisa.
 *
 * Decisão do autor em 23/09/2026, respondendo à auditoria de backend: o
 * Granabô faz parte do que a assinatura libera, então conta sem direito de
 * acesso não deve ser atendida. Até então a Edge Function só conferia o token
 * — a conta bloqueada recebia "você não tem carteira cadastrada", porque a
 * RLS das tabelas de dinheiro devolve vazio, depois de já ter debitado cota
 * de IA. Gasta, não entrega e não explica.
 *
 * O teste roda o HANDLER REAL de `supabase/functions/assistente-financeiro`,
 * transpilado em memória e executado em `vm` com dublês para cada import e
 * para o `Deno` (o módulo é Deno e não carrega no Node). Testar uma
 * reimplementação não valeria: é o arquivo publicado que decide quem entra.
 *
 * O que fica preso aqui:
 *
 * 1. sem direito de acesso -> 403 com recado que explica o motivo;
 * 2. a cota de IA NÃO é consumida nesse caso, e o modelo não é chamado —
 *    asserção em QUAIS chamadas aconteceram, porque o custo é o ponto;
 * 3. falha ao CONSULTAR o direito de acesso recusa, não libera: portão que
 *    abre quando o banco tosse não é portão;
 * 4. com direito de acesso, o pedido passa do portão normalmente, carrega a
 *    memória do usuário de verdade (as três leituras de `carregarMemoria`) e
 *    ela chega ao prompt; a conta bloqueada, ao contrário, nem lê a memória;
 * 5. a porta de trás do banco continua fechada, com a leitura livre.
 *
 * O dublê do cliente grava cada consulta encadeada. Até 29/09/2026 ele não
 * tinha `.neq`: `carregarMemoria` caía no `catch`, voltava vazia, e o caso 4
 * passava com 500 porque só conferia "não é 403".
 */
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { casaLike, predicadoOr } = require('./helpers/postgrest-filtro.cjs');

let total = 0;
let falhas = 0;
function conferir(nome, ok, visto) {
  total++;
  if (ok) return;
  falhas++;
  console.error(`x ${nome}${visto === undefined ? '' : ` — visto: ${JSON.stringify(visto)}`}`);
}

const FONTE = 'supabase/functions/assistente-financeiro/index.ts';
const codigo = ts.transpileModule(fs.readFileSync(FONTE, 'utf8'), {
  fileName: FONTE,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
/* O pacote legado (scripts/pacote-granabo-legado.cjs) roda esta suíte contra o
   handler anterior à v63, que não tem carteira.ts: as checagens de memória
   seguem a geração do handler carregado, e cada geração tem as suas. */
const COM_CARTEIRA = /from '\.\/carteira\.ts'/.test(fs.readFileSync(FONTE, 'utf8'));

/* Carrega o módulo e devolve o handler que ele registrou em `Deno.serve`,
   junto com o diário do que foi chamado. */
/* Memória que o banco "devolve" para o usuário do teste. Cada item tem um
   marcador próprio para conferir, no prompt, que ele chegou lá. */
/* Desde a v63 a memória é lida por `memoriaDaCarteira` (carteira.ts): no Total
   valem as chaves `v3:total:` e as legadas sem `v3:`; estado interno legado
   (`__*`) e chaves de outra carteira nunca chegam ao prompt. As duas últimas
   linhas abaixo existem para provar isso: o banco as devolve, o prompt não. */
const LINHAS_MEMORIA = [
  { user_id: 'usuario-1', tipo: 'vocabulario', chave: 'categoria:rango', valor: 'Alimentacao' },
  { user_id: 'usuario-1', tipo: 'fato', chave: 'salario', valor: 'recebe no dia 5' },
  { user_id: 'usuario-1', tipo: 'fato', chave: 'preferencia:formato', valor: 'respostas curtas' },
  { user_id: 'usuario-1', tipo: 'exemplo', chave: 'quanto gastei com rango?', valor: JSON.stringify({ versao: 2, validacao: 'execucao_verificada', plano: [] }) },
  { user_id: 'usuario-1', tipo: 'fato', chave: '__conversa', valor: 'ESTADO-INTERNO-LEGADO' },
  { user_id: 'usuario-1', tipo: 'fato', chave: 'v3:carteira-b:salario', valor: JSON.stringify({ versao: 3, escopo: 'carteira-b', conteudo: 'FATO-DE-OUTRA-CARTEIRA' }) },
  { user_id: 'outro-usuario', tipo: 'fato', chave: 'salario', valor: 'FATO-DE-OUTRO-USUARIO' },
];

/* O que a leitura encadeada devolve, decidido pelos filtros que ela recebeu,
   com a semântica do PostgREST (helpers/postgrest-filtro.cjs). */
function dadosDaConsulta(consulta) {
  if (consulta.tabela !== 'assistant_memory') return [];
  let linhas = LINHAS_MEMORIA.slice();
  let limite;
  let intervalo;
  for (const [op, args] of consulta.ops) {
    const [k, v] = args;
    if (op === 'eq') linhas = linhas.filter((r) => r[k] === v);
    else if (op === 'neq') linhas = linhas.filter((r) => r[k] !== v);
    else if (op === 'in') linhas = linhas.filter((r) => v.includes(r[k]));
    else if (op === 'like') linhas = linhas.filter((r) => casaLike(r[k], v));
    else if (op === 'or') linhas = linhas.filter(predicadoOr(k));
    else if (op === 'limit') limite = k;
    else if (op === 'range') intervalo = [k, v];
  }
  if (intervalo) linhas = linhas.slice(intervalo[0], intervalo[1] + 1);
  if (limite !== undefined) linhas = linhas.slice(0, limite);
  return linhas;
}

function carregar({ acesso, acessoError = null, cotaResposta, cotaError = null }) {
  const diario = { cota: 0, modelo: 0, provedores: [], rpcs: [], consultas: [], erros: [], prompts: [] };
  let handler = null;

  const clienteFake = {
    auth: { getUser: async () => ({ data: { user: { id: 'usuario-1' } }, error: null }) },
    rpc: async (nome, args) => {
      diario.rpcs.push(nome);
      if (nome === 'tem_direito_acesso') return { data: acesso, error: acessoError };
      if (nome === 'consumir_cota_ia') { diario.cota++; return { data: cotaResposta, error: cotaError }; }
      /* Desde a v63 os exemplos são lidos por memoriaDaCarteira direto na tabela,
         com filtro de escopo; a RPC antiga não pode voltar a ser usada (ela não
         filtra carteira). */
      if (nome === 'buscar_exemplos_similares') {
        if (COM_CARTEIRA) throw new Error('RPC sem escopo de carteira nao deve ser chamada');
        return { data: LINHAS_MEMORIA.filter((r) => r.user_id === args.p_user_id && r.tipo === 'exemplo'), error: null };
      }
      return { data: null, error: null };
    },
    from: (tabela) => {
      const consulta = { tabela, ops: [] };
      diario.consultas.push(consulta);
      const q = {};
      for (const op of ['select', 'eq', 'neq', 'in', 'like', 'or', 'order', 'limit', 'range', 'gte', 'lte', 'not', 'delete']) {
        q[op] = (...args) => { consulta.ops.push([op, args]); return q; };
      }
      q.insert = async (...args) => { consulta.ops.push(['insert', args]); return { error: null }; };
      q.maybeSingle = async () => ({ data: null, error: null });
      q.single = async () => ({ data: null, error: null });
      q.then = (resolver, rejeitar) => Promise.resolve({ data: dadosDaConsulta(consulta), error: null }).then(resolver, rejeitar);
      return q;
    },
  };

  /* O console do módulo é gravado, para o teste afirmar que NENHUM erro foi
     logado no caminho feliz (o `catch` de `carregarMemoria` só loga). */
  const consoleFake = {
    ...console,
    error: (...args) => { diario.erros.push(args.map(String).join(' ')); },
    log: () => {},
  };

  const requireStub = (nome) => {
    if (nome.includes('request-body')) return require('./helpers/request-body-real.cjs')();
    /* O escopo por carteira (v63) decide o que o handler lê; ele roda de
       verdade aqui, nunca pelo Proxy inofensivo lá embaixo. */
    if (nome === './carteira.ts') {
      const api = {};
      vm.runInNewContext(ts.transpileModule(fs.readFileSync('supabase/functions/assistente-financeiro/carteira.ts', 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      }).outputText, { exports: api, TextEncoder });
      return api;
    }
    if (nome.startsWith('./')) throw new Error(`import local sem duble: ${nome}`);
    if (nome.includes('supabase-js/cors')) return { corsHeaders: {} };
    if (nome.includes('supabase-js')) return { createClient: () => clienteFake };
    if (nome.includes('ai-quota')) {
      if (cotaResposta || cotaError) {
        const api = {};
        vm.runInNewContext(ts.transpileModule(fs.readFileSync('supabase/functions/_shared/ai-quota.ts', 'utf8'), {
          compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
        }).outputText, { exports: api, console: consoleFake });
        return api;
      }
      return {
        consumirCotaIA: async () => { diario.cota++; return { permitido: true }; },
        mensagemCotaEsgotada: () => 'cota esgotada',
      };
    }
    if (nome.includes('assistant-learning')) {
      /* A conversa com o modelo tem suíte própria (test:assistente-*). Aqui
         ela só grava o prompt que recebeu, que é onde a memória tem de chegar. */
      return {
        conduzirConversa: async ({ messages, tools, chamar }) => {
          diario.prompts.push(messages[0].content);
          diario.ferramentas = tools;
          if (cotaResposta) await chamar({ messages });
          return { resposta: 'resposta do teste', registros: [], recuperado: false };
        },
        respostaFinalSegura: (resposta) => resposta,
        // Sem pergunta de lançamento pendente no histórico deste teste.
        lancamentoPendenteDescartado: () => null,
        exemploElegivel: () => false,
        feedbackExplicito: () => null,
      };
    }
    if (nome.includes('seguranca')) {
      return {
        fetchComTimeout: async (url, opts) => {
          diario.modelo++;
          if (!cotaResposta) throw new Error('o teste nao deveria chegar no modelo');
          diario.provedores.push({ url, modelo: JSON.parse(opts.body).model });
          return new Response(JSON.stringify({ choices: [{ message: { content: 'resposta' } }] }));
        },
        criarRateLimiter: () => () => false,
      };
    }
    /* Os demais compartilhados não participam da decisão de portão; um Proxy
       devolve algo inofensivo para qualquer nome que o módulo importe. */
    return new Proxy({}, {
      get: (_alvo, prop) => {
        if (prop === '__esModule') return false;
        if (typeof prop !== 'string') return undefined;
        if (prop === 'CATEGORIES' || prop === 'CATEGORY_KEYWORDS') return [];
        return () => undefined;
      },
    });
  };

  const module = { exports: {} };
  vm.runInNewContext(codigo, {
    module,
    exports: module.exports,
    require: requireStub,
    console: consoleFake,
    Date, JSON, Math, String, Number, Object, Array, Set, Map, RegExp, Error, Promise,
    Response, Request, Headers, URL, TextEncoder, TextDecoder,
    setTimeout, clearTimeout, AbortController,
    fetch: async () => { diario.modelo++; throw new Error('o teste nao deveria chegar no modelo'); },
    Deno: {
      env: {
        get: (chave) => ({
          GEMINI_API_KEY: 'chave-de-teste',
          SUPABASE_URL: 'https://exemplo.supabase.co',
          SUPABASE_ANON_KEY: 'anon',
        })[chave] ?? '',
      },
      serve: (fn) => { handler = fn; },
    },
  });

  if (!handler) throw new Error('o modulo nao registrou nenhum handler em Deno.serve');
  return { handler, diario };
}

function pedido() {
  return new Request('https://exemplo.supabase.co/functions/v1/assistente-financeiro', {
    method: 'POST',
    headers: { Authorization: 'Bearer token-de-teste', 'Content-Type': 'application/json' },
    body: JSON.stringify({ mensagem: 'quanto gastei esse mes?' }),
  });
}

module.exports = { carregar, pedido };
if (require.main === module) (async () => {
  /* -- 1 e 2. Conta bloqueada ------------------------------------------ */
  {
    const { handler, diario } = carregar({ acesso: false });
    const res = await handler(pedido());
    const corpo = await res.json();
    conferir('conta bloqueada recebe 403', res.status === 403, res.status);
    conferir('com o codigo que diz o motivo', corpo.code === 'sem_assinatura', corpo.code);
    conferir('e um recado que explica, nao um erro generico', /assinatura/i.test(corpo.mensagem ?? ''), corpo.mensagem);
    conferir('a cota de IA NAO e consumida', diario.cota === 0, diario.cota);
    conferir('o modelo nao chega a ser chamado', diario.modelo === 0, diario.modelo);
    conferir('o direito de acesso foi de fato consultado', diario.rpcs.includes('tem_direito_acesso'), diario.rpcs);
    conferir('conta bloqueada nem le a memoria do assistente',
      !diario.consultas.some((c) => c.tabela === 'assistant_memory') && !diario.rpcs.includes('buscar_exemplos_similares'),
      diario.consultas.map((c) => c.tabela));
    conferir('e a recusa nao loga erro', diario.erros.length === 0, diario.erros);
  }

  /* -- 3. Nao deu para confirmar -> recusa ------------------------------ */
  {
    const { handler, diario } = carregar({ acesso: null, acessoError: { code: '57014', message: 'timeout' } });
    const res = await handler(pedido());
    conferir('falha ao consultar o acesso recusa, e nao libera', res.status === 503, res.status);
    conferir('e tambem nao gasta cota', diario.cota === 0, diario.cota);
    conferir('e deixa recibo no log', diario.erros.some((e) => e.includes('direito de acesso')), diario.erros);
  }

  /* -- 4. Conta com acesso passa do portao ------------------------------ */
  {
    const { handler, diario } = carregar({ acesso: true });
    const res = await handler(pedido());
    const corpo = await res.json();
    conferir('conta com acesso nao e barrada pelo portao', res.status !== 403, res.status);
    conferir('e o fluxo segue ate consumir a cota', diario.cota === 1, diario.cota);
    conferir('e termina em 200 com a resposta da conversa', res.status === 200 && corpo.resposta === 'resposta do teste', { status: res.status, corpo });
    conferir('sem nenhum erro no log (memoria e resposta)', diario.erros.length === 0, diario.erros);

    const memoria = diario.consultas.filter((c) => c.tabela === 'assistant_memory');
    const temOp = (c, op, a, b) => c.ops.some(([o, args]) => o === op && args[0] === a && (b === undefined || args[1] === b));
    conferir('le o vocabulario do proprio usuario',
      memoria.some((c) => temOp(c, 'eq', 'user_id', 'usuario-1') && temOp(c, 'eq', 'tipo', 'vocabulario') && temOp(c, 'limit', 20)),
      memoria.map((c) => c.ops));
    /* v63: no Total o estado da conversa é a chave escopada `v3:total:__conversa`;
       a legada `__conversa` o banco devolve (filtro de legado), e quem a barra é
       memoriaDaCarteira — conferido abaixo pelo prompt. */
    if (COM_CARTEIRA) {
      conferir('le os fatos sem o estado da conversa (.neq chave v3:total:__conversa)',
        memoria.some((c) => temOp(c, 'eq', 'user_id', 'usuario-1') && temOp(c, 'eq', 'tipo', 'fato') && temOp(c, 'neq', 'chave', 'v3:total:__conversa') && temOp(c, 'limit', 10)),
        memoria.map((c) => c.ops));
      conferir('toda leitura da memoria leva o filtro de escopo do Total',
        memoria.filter((c) => c.ops.some(([o]) => o === 'select')).every((c) =>
          c.ops.some(([o, args]) => o === 'or' && String(args[0]).includes('chave.like.v3:total:*'))),
        memoria.map((c) => c.ops));
      conferir('busca os exemplos parecidos (na tabela, com escopo, sem a RPC antiga)',
        memoria.some((c) => temOp(c, 'eq', 'user_id', 'usuario-1') && temOp(c, 'eq', 'tipo', 'exemplo') && temOp(c, 'or', 'chave.like.v3:total:*,chave.not.like.v3:*'))
          && !diario.rpcs.includes('buscar_exemplos_similares'),
        { rpcs: diario.rpcs, memoria: memoria.map((c) => c.ops) });
    } else {
      conferir('le os fatos sem o estado da conversa (.neq chave __conversa)',
        memoria.some((c) => temOp(c, 'eq', 'user_id', 'usuario-1') && temOp(c, 'eq', 'tipo', 'fato') && temOp(c, 'neq', 'chave', '__conversa') && temOp(c, 'limit', 10)),
        memoria.map((c) => c.ops));
      conferir('busca os exemplos parecidos', diario.rpcs.includes('buscar_exemplos_similares'), diario.rpcs);
    }

    const prompt = diario.prompts[0] ?? '';
    conferir('estado interno legado nao chega ao prompt', !prompt.includes('ESTADO-INTERNO-LEGADO'));
    conferir('memoria de outro usuario nao chega ao prompt', !prompt.includes('FATO-DE-OUTRO-USUARIO'));
    // Antes da v63 não havia carteira na memória; o isolamento só existe com carteira.ts.
    if (COM_CARTEIRA) conferir('memoria de outra carteira nao chega ao prompt do Total', !prompt.includes('FATO-DE-OUTRA-CARTEIRA'));
    conferir('a conversa recebe um prompt so', diario.prompts.length === 1, diario.prompts.length);
    conferir('o vocabulario carregado chega ao prompt', prompt.includes('"rango" = Alimentacao'), prompt.slice(0, 400));
    conferir('o fato carregado chega ao prompt', prompt.includes('chave=salario: recebe no dia 5'));
    conferir('a preferencia carregada chega ao prompt', prompt.includes('chave=formato: respostas curtas'));
    conferir('o exemplo verificado chega ao prompt', prompt.includes('quanto gastei com rango?'));
    conferir('o modelo real continua sem ser chamado', diario.modelo === 0, diario.modelo);
  }

  /* -- 5. A porta de tras do banco -------------------------------------- */
  {
    const schema = fs.readFileSync('supabase/schema.sql', 'utf8');
    for (const tabela of ['assistant_messages', 'assistant_memory']) {
      /* Desde a B4 (16/10/2026) a escrita são três políticas, uma por comando,
         para o SELECT ter uma só. Cada uma tem de exigir o direito de acesso. */
      for (const [cmd, nome] of [['insert', 'insere'], ['update', 'altera'], ['delete', 'apaga']]) {
        const inicio = schema.indexOf(`create policy "${tabela}: dono com acesso ${nome}"`);
        const bloco = inicio < 0 ? '' : schema.slice(inicio, schema.indexOf(';', inicio));
        conferir(
          `${tabela}: ${cmd} exige dono e direito de acesso`,
          bloco.includes(`for ${cmd} to authenticated`) && bloco.includes('(select auth.uid()) = user_id') && bloco.includes('(select public.tem_direito_acesso())')
        );
      }
      conferir(
        `${tabela}: a politica FOR ALL nao volta (duplicaria o SELECT)`,
        !schema.includes(`create policy "${tabela}: dono com acesso escreve"`)
      );
      conferir(
        `${tabela}: leitura continua livre para o dono (export da LGPD)`,
        schema.includes(`create policy "${tabela}: dono le sempre"`)
      );
    }
    const depoisDaTroca = schema.slice(schema.indexOf('create policy "assistant_messages: dono le sempre"'));
    conferir(
      'a politica antiga, sem checagem de assinatura, nao volta depois',
      !/create policy "usuario acessa propri[ao] (historico|memoria)"/.test(depoisDaTroca)
    );
  }

  console.log(`\n${total - falhas}/${total} checagens da recusa do Granabo passaram — ${falhas} falhas`);
  if (falhas > 0) process.exit(1);
})().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
