'use strict';
// Banco de contatos do aviso do iPhone (24/12/2026). Roda a migration real num
// PostgreSQL embutido (PGlite) e o handler real da Edge Function registrar-lead
// (TypeScript transpilado), ligado a esse banco. Sem rede, sem credencial.
// Cobre: válido, inválido, repetido, sem novidades, excesso, robô, campo
// desconhecido, origem errada, anon/authenticated sem ler nem gravar, limpeza
// por prazo e a volta.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const raiz = path.join(__dirname, '..');
const ler = (rel) => fs.readFileSync(path.join(raiz, rel), 'utf8');
const MIGRATION = ler('supabase/migrations/20261224140000_leads_aviso_iphone.sql');
const VOLTA = ler('supabase/volta/20261224140000_leads_aviso_iphone.volta.sql');

let checks = 0;
const ok = (v, nome) => { assert.ok(v, nome); checks++; console.log(`  ok  ${nome}`); };

// Carrega um .ts de supabase/functions/_shared no mesmo realm do Node.
const cache = new Map();
function carregar(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const exports = {};
  cache.set(rel, exports);
  const js = ts.transpileModule(ler(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const requerer = (id) => {
    if (id.startsWith('./')) return carregar(path.posix.join(path.posix.dirname(rel), id));
    throw new Error(`import inesperado ${id}`);
  };
  new Function('exports', 'require', js)(exports, requerer);
  return exports;
}

(async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public to anon, authenticated, service_role;
    -- Como no Supabase: privilégios padrão dão acesso a anon/authenticated em tudo que nasce em public.
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
    create schema cron;
    create table cron.job(jobid bigint generated always as identity, jobname text unique, schedule text, command text, active boolean default true);
    create function cron.schedule(text, text, text) returns bigint language plpgsql as $$declare v bigint; begin
      insert into cron.job(jobname, schedule, command) values ($1, $2, $3) returning jobid into v; return v; end$$;
    create function cron.unschedule(bigint) returns boolean language plpgsql as $$begin
      delete from cron.job where jobid = $1; return found; end$$;
    create table public.outra(id int); insert into public.outra values (1);
    select cron.schedule('outro-job', '0 0 * * *', 'select 1');
  `);

  // ---------- migration: aplica duas vezes ----------
  await db.exec(MIGRATION);
  await db.exec(MIGRATION);
  ok(true, 'migration aplica e reaplica');
  const jobs = (await db.query(`select jobname, schedule, command from cron.job order by jobname`)).rows;
  ok(jobs.length === 2 && jobs.some((j) => j.jobname === 'outro-job'), 'um job novo só, e o outro job intacto');
  const job = jobs.find((j) => j.jobname === 'grana-limpa-leads');
  ok(job && job.schedule === '23 6 * * *' && job.command === 'select public.leads_limpar(null)', 'job diário chama leads_limpar(null)');

  // ---------- anon e authenticated não leem nem gravam ----------
  const negado = async (papel, sql) => {
    await db.exec(`set role ${papel}`);
    try { await db.query(sql); return false; } catch (e) { return /permission denied/.test(e.message); } finally { await db.exec('reset role'); }
  };
  for (const papel of ['anon', 'authenticated']) {
    ok(await negado(papel, 'select * from public.leads'), `${papel} não lê leads`);
    ok(await negado(papel, `insert into public.leads(nome,email,aviso_texto) values ('Ana','a@b.co','x')`), `${papel} não grava leads`);
    ok(await negado(papel, 'select * from public.leads_limite'), `${papel} não lê leads_limite`);
    ok(await negado(papel, `insert into public.leads_limite(chave,janela) values ('h:${'0'.repeat(64)}', now())`), `${papel} não grava leads_limite`);
    ok(await negado(papel, `select public.registrar_lead('${'0'.repeat(64)}','Ana','a@b.co',null,false,'outro','{}','iphone-2026-12-24',null)`), `${papel} não executa registrar_lead`);
    ok(await negado(papel, 'select public.leads_limpar(null)'), `${papel} não executa leads_limpar`);
  }
  const definer = (await db.query(`select p.proname, p.prosecdef, p.proconfig from pg_proc p where p.proname in ('registrar_lead','leads_limpar') order by 1`)).rows;
  ok(definer.find((r) => r.proname === 'registrar_lead').prosecdef === true, 'registrar_lead é security definer');
  ok(definer.find((r) => r.proname === 'leads_limpar').prosecdef === false, 'leads_limpar não é security definer');
  ok(definer.every((r) => (r.proconfig || []).some((c) => /^search_path=("")?$/.test(c))), 'as duas fixam search_path vazio');
  const rls = (await db.query(`select relname, relrowsecurity from pg_class where relname in ('leads','leads_limite')`)).rows;
  ok(rls.length === 2 && rls.every((r) => r.relrowsecurity), 'RLS ligado nas duas tabelas');
  const politicas = (await db.query(`select count(*)::int n from pg_policies where tablename in ('leads','leads_limite')`)).rows[0].n;
  ok(politicas === 0, 'nenhuma policy: só service_role passa');

  // ---------- handler real ligado ao banco ----------
  const mod = carregar('supabase/functions/_shared/registrar-lead.ts');
  const consent = ler('lib/consentimento-marketing.ts');
  ok(consent.includes(`export const CHAVES_CAMPANHA = ${JSON.stringify(mod.CHAVES_CAMPANHA).replace(/"/g, "'").replace(/,/g, ', ')};`), 'chaves de UTM iguais às de lib/consentimento-marketing.ts');
  // O site pode filtrar mais que a função, nunca o contrário: o que ele manda tem de ser aceito aqui.
  const site = carregar('lib/consentimento-marketing.ts');
  const aceitosNoSite = ['instagram', 'natal_2026', 'cpc', 'R3-v5', '1234567', 'a', 'Cj0KCQiA_x-9', 'x'.repeat(512)];
  const recusadosNosDois = ['', 'a b', 'ana@exemplo.com', '12345678901', 'x'.repeat(513), 'é', '<b>', null];
  ok(aceitosNoSite.every((v) => site.valorDeCampanhaValido(v) && mod.valorDeCampanhaValido(v)), 'valor de UTM que o site aceita, a função aceita');
  ok(recusadosNosDois.every((v) => !site.valorDeCampanhaValido(v) && !mod.valorDeCampanhaValido(v)), 'valor de UTM livre é recusado no site e na função');

  const logs = [];
  const chamadasRpc = [];
  let falharRpc = false;
  const rpc = async (args) => {
    chamadasRpc.push(args);
    if (falharRpc) return { data: null, error: { code: '23514', message: 'falhou com Ana a@b.co' } };
    await db.exec('set role service_role');
    try {
      const r = await db.query(`select public.registrar_lead($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) as r`,
        [args.p_chave, args.p_nome, args.p_email, args.p_celular, args.p_novidades, args.p_sistema, JSON.stringify(args.p_utm), args.p_aviso_texto, args.p_novidades_texto]);
      return { data: r.rows[0].r, error: null };
    } catch (e) { return { data: null, error: { code: e.code } }; } finally { await db.exec('reset role'); }
  };
  const novoHandler = () => mod.criarHandlerLead({ segredo: 'SEGREDO_DE_TESTE', configurado: true, rpc, log: (l) => logs.push(l) });
  let handler = novoHandler();
  const SITE = 'https://www.granaponto.com.br';
  const pedir = (corpo, { origem = SITE, metodo = 'POST', ip = '203.0.113.7', bruto, h = handler } = {}) => {
    const headers = { 'content-type': 'application/json', 'cf-connecting-ip': ip };
    if (origem) headers.Origin = origem;
    return h(new Request('https://x.supabase.co/functions/v1/registrar-lead', {
      method: metodo, headers, body: metodo === 'POST' ? (bruto ?? JSON.stringify(corpo)) : undefined,
    }));
  };
  const base = { nome: '  Ana   Souza ', email: ' Ana@Exemplo.COM ', celular: '(11) 98765-4321', novidades: false, sistema: 'iphone', tempo_ms: 4000, versao: 'iphone-2026-12-24' };
  const linhas = async () => (await db.query(`select * from public.leads order by criado_em, email`)).rows;
  const corpoDe = async (r) => ({ status: r.status, texto: await r.text(), cache: r.headers.get('cache-control'), cors: r.headers.get('access-control-allow-origin') });

  // origem errada, método e preflight
  let r = await corpoDe(await pedir(base, { origem: 'https://golpe.example' }));
  ok(r.status === 403 && r.cors === null && r.cache === 'no-store', 'origem errada: 403 sem CORS');
  r = await corpoDe(await pedir(base, { origem: null }));
  ok(r.status === 403, 'sem Origin: 403');
  r = await corpoDe(await pedir(null, { metodo: 'OPTIONS' }));
  const pre = await pedir(null, { metodo: 'OPTIONS' });
  ok(r.status === 204 && r.cors === SITE && pre.headers.get('access-control-allow-methods') === 'POST, OPTIONS', 'preflight do site: 204 com CORS');
  r = await corpoDe(await pedir(null, { metodo: 'GET' }));
  ok(r.status === 405 && r.cache === 'no-store', 'GET: 405');
  r = await corpoDe(await pedir(base, { origem: 'https://granaponto.com.br' }));
  ok(r.status === 200, 'domínio sem www também é aceito');
  await db.exec('delete from public.leads; delete from public.leads_limite');
  chamadasRpc.length = 0;

  // válido, sem novidades
  r = await corpoDe(await pedir(base));
  ok(r.status === 200 && r.texto === '{"ok":true}' && r.cache === 'no-store' && r.cors === SITE, 'válido: 200 {ok:true} no-store');
  let ls = await linhas();
  ok(ls.length === 1, 'válido: uma linha');
  const a = ls[0];
  ok(a.nome === 'Ana Souza' && a.email === 'ana@exemplo.com' && a.celular === '11987654321', 'nome limpo, e-mail minúsculo e celular só com números');
  ok(a.sistema === 'iphone' && a.aviso_texto === 'iphone-2026-12-24' && a.interesse === 'app_iphone' && a.origem === 'landing', 'sistema, versão do texto, interesse e origem');
  ok(a.novidades === false && a.novidades_em === null && a.novidades_texto === null, 'sem novidades: nada de prova de novidades');
  ok(JSON.stringify(a.utm) === '{}', 'sem medição: UTM vazia');
  const chave = chamadasRpc[0].p_chave;
  ok(/^[0-9a-f]{64}$/.test(chave) && !JSON.stringify(chamadasRpc[0]).includes('203.0.113.7'), 'IP vira HMAC; o IP não chega ao banco');
  const limite = (await db.query('select chave from public.leads_limite order by chave')).rows.map((x) => x.chave);
  ok(limite.length === 3 && limite.filter((c) => c !== 'g:total').every((c) => c.endsWith(chave)) && limite.includes('g:total') && !limite.join().includes('203'), 'leads_limite guarda só o hash, por hora e por dia, mais o total do dia');

  // repetido: mesma resposta, atualiza sem duplicar
  const respostaNova = r.texto;
  r = await corpoDe(await pedir({ ...base, nome: 'Ana Maria', email: 'ana@exemplo.com', celular: '', novidades: true, sistema: 'android', medir: true, utm: { utm_source: 'outra' } }));
  ok(r.status === 200 && r.texto === respostaNova, 'repetido: resposta idêntica à do e-mail novo');
  ls = await linhas();
  ok(ls.length === 1, 'repetido: continua uma linha');
  ok(ls[0].nome === 'Ana Maria' && ls[0].celular === '11987654321', 'repetido: nome mais novo; celular vazio não apaga o antigo');
  ok(ls[0].novidades === true && ls[0].novidades_em !== null && ls[0].novidades_texto === 'novidades-2026-12-24', 'marcar novidades liga com data e versão');
  ok(JSON.stringify(ls[0].utm) === '{}' && ls[0].criado_em.getTime() === a.criado_em.getTime(), 'UTM e data de cadastro ficam as do primeiro cadastro');
  const novidadesEm = ls[0].novidades_em.getTime();
  r = await corpoDe(await pedir({ ...base, novidades: false, celular: '21 99876-5432' }));
  ls = await linhas();
  ok(r.status === 200 && ls[0].novidades === true && ls[0].novidades_em.getTime() === novidadesEm, 'desmarcar depois não desliga novidades');
  ok(ls[0].celular === '21998765432', 'celular novo troca o antigo');

  // UTM com medição permitida: só chaves e valores aceitos
  r = await corpoDe(await pedir({ ...base, email: 'bia@exemplo.com', medir: true, utm: { utm_source: 'instagram', utm_campaign: 'natal_2026', gclid: 'a b', utm_term: '12345678901', livre: 'x', utm_content: 'x'.repeat(513) } }));
  ls = (await db.query(`select utm from public.leads where email = 'bia@exemplo.com'`)).rows;
  ok(r.status === 200 && JSON.stringify(ls[0].utm) === '{"utm_source":"instagram","utm_campaign":"natal_2026"}', 'UTM: só chaves e valores aceitos, com medição');
  r = await corpoDe(await pedir({ ...base, email: 'cid@exemplo.com', medir: false, utm: { utm_source: 'instagram' } }));
  ls = (await db.query(`select utm from public.leads where email = 'cid@exemplo.com'`)).rows;
  ok(JSON.stringify(ls[0].utm) === '{}', 'UTM descartada sem medição');
  // B4: 7 valores de 512 caracteres não podem estourar o teto da coluna
  const utmGrande = Object.fromEntries(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'].map((k) => [k, 'a'.repeat(512)]));
  r = await corpoDe(await pedir({ ...base, email: 'utm-grande@exemplo.com', medir: true, utm: utmGrande }, { ip: '198.51.100.150' }));
  ls = (await db.query(`select utm from public.leads where email = 'utm-grande@exemplo.com'`)).rows;
  ok(r.status === 200 && ls.length === 1 && Object.values(ls[0].utm).join('').length <= 1200, 'UTM longa: grava, cortando o que passa de 1200 caracteres no total');

  // inválidos
  await db.exec('delete from public.leads_limite');
  handler = novoHandler();
  const invalidos = [
    [{ ...base, nome: 'A' }, 'nome'], [{ ...base, nome: '12345' }, 'nome'], [{ ...base, nome: 'x'.repeat(81) }, 'nome'],
    [{ ...base, nome: 'Ana\u0000' }, 'nome'], [{ ...base, email: 'sem-arroba' }, 'email'], [{ ...base, email: `${'a'.repeat(250)}@b.co` }, 'email'],
    [{ ...base, celular: '1198765432' }, 'celular'], [{ ...base, celular: '11887654321' }, 'celular'], [{ ...base, celular: 11987654321 }, 'celular'],
    [{ ...base, novidades: 'sim' }, 'novidades'], [{ ...base, sistema: 'windows' }, 'sistema'], [{ ...base, versao: 'inventada' }, 'versao'],
    [{ ...base, utm: [] }, 'utm'], [{ ...base, medir: 'sim' }, 'medir'],
  ];
  const antes = (await linhas()).length;
  for (const [corpo, campo] of invalidos) {
    r = await corpoDe(await pedir(corpo, { ip: `198.51.100.${invalidos.findIndex((x) => x[0] === corpo) + 1}` }));
    ok(r.status === 400 && JSON.parse(r.texto).campo === campo, `inválido: 400 com o campo ${campo}`);
  }
  ok((await linhas()).length === antes, 'inválido não grava nada');
  r = await corpoDe(await pedir(null, { bruto: '{nao e json', ip: '198.51.100.90' }));
  ok(r.status === 400 && JSON.parse(r.texto).campo === 'corpo', 'JSON quebrado: 400');
  r = await corpoDe(await pedir(null, { bruto: '[1,2]', ip: '198.51.100.91' }));
  ok(r.status === 400, 'JSON que não é objeto: 400');
  r = await corpoDe(await pedir({ ...base, nome: 'x'.repeat(5000) }, { ip: '198.51.100.92' }));
  ok(r.status === 413, 'corpo acima de 4 KB: 413');

  // campo desconhecido
  r = await corpoDe(await pedir({ ...base, papel: 'admin' }, { ip: '198.51.100.93' }));
  ok(r.status === 400 && JSON.parse(r.texto).campo === 'desconhecido' && !r.texto.includes('papel'), 'campo desconhecido: 400, sem ecoar o campo');

  // robô
  const antesRobo = (await linhas()).length;
  const nRpc = chamadasRpc.length;
  for (const [corpo, nome] of [
    [{ ...base, email: 'robo1@exemplo.com', website: 'http://spam' }, 'campo escondido preenchido'],
    [{ ...base, email: 'robo2@exemplo.com', tempo_ms: 800 }, 'enviado em menos de 2 s'],
    [{ ...base, email: 'robo3@exemplo.com', tempo_ms: undefined }, 'sem tempo'],
    [{ ...base, email: 'robo4@exemplo.com', tempo_ms: '9000' }, 'tempo como texto'],
    [{ ...base, email: 'sem-arroba', website: 'x' }, 'robô com e-mail inválido'],
  ]) {
    r = await corpoDe(await pedir(corpo, { ip: '192.0.2.50' }));
    ok(r.status === 200 && r.texto === respostaNova, `robô (${nome}): mesmo sucesso`);
  }
  ok((await linhas()).length === antesRobo && chamadasRpc.length === nRpc, 'robô não grava nem chega ao banco');

  // excesso: 30 por hora e 100 por dia por origem, e 1000 por dia no total, contados no banco
  await db.exec('delete from public.leads_limite');
  handler = novoHandler();
  ok((await pedir({ ...base, email: 'lote0@exemplo.com' }, { ip: '192.0.2.10' })).status === 200, 'excesso: 1º envio da origem passa');
  await db.exec(`update public.leads_limite set envios = 29 where chave like 'h:%'`);
  ok((await pedir({ ...base, email: 'lote29@exemplo.com' }, { ip: '192.0.2.10' })).status === 200, 'excesso: o 30º envio da hora ainda passa');
  ok((await pedir({ ...base, email: 'lote30@exemplo.com' }, { ip: '192.0.2.10' })).status === 429, 'excesso: o 31º envio da hora recebe 429');
  ok((await db.query(`select count(*)::int n from public.leads where email = 'lote30@exemplo.com'`)).rows[0].n === 0, 'excesso: o envio recusado não grava');
  ok((await pedir({ ...base, email: 'outra-rede@exemplo.com' }, { ip: '192.0.2.11' })).status === 200, 'outra origem de rede não é afetada');
  await db.exec(`delete from public.leads_limite where chave like 'h:%'; update public.leads_limite set envios = 100 where chave like 'd:%'`);
  ok((await pedir({ ...base, email: 'dia@exemplo.com' }, { ip: '192.0.2.10' })).status === 429, 'excesso: passou de 100 no dia, 429');
  // IPv6 conta pela /64 (M1): trocar o fim do endereço não zera o limite
  await db.exec('delete from public.leads_limite');
  handler = novoHandler();
  ok((await pedir({ ...base, email: 'v6a@exemplo.com' }, { ip: '2001:db8:1:2::a' })).status === 200, 'IPv6: 1º envio passa');
  await db.exec(`update public.leads_limite set envios = 30 where chave like 'h:%'`);
  ok((await pedir({ ...base, email: 'v6b@exemplo.com' }, { ip: '2001:db8:1:2:ffff:1:2:3' })).status === 429, 'IPv6: outro endereço da mesma /64 cai no mesmo limite');
  ok((await pedir({ ...base, email: 'v6c@exemplo.com' }, { ip: '2001:db8:1:3::a' })).status === 200, 'IPv6: outra /64 tem limite próprio');
  const chavesV6 = new Set(chamadasRpc.slice(-3).map((c) => c.p_chave));
  ok(chavesV6.size === 2, 'IPv6: mesma /64 gera a mesma chave');
  await pedir({ ...base, email: 'mapeado@exemplo.com' }, { ip: '::ffff:192.0.2.77' });
  const chaveMapeada = chamadasRpc[chamadasRpc.length - 1].p_chave;
  await pedir({ ...base, email: 'mapeado2@exemplo.com' }, { ip: '192.0.2.77' });
  ok(chaveMapeada === chamadasRpc[chamadasRpc.length - 1].p_chave, 'IPv4 dentro de IPv6 conta como o IPv4');
  // teto global: 1000 por dia somando todas as origens
  await db.exec(`update public.leads_limite set envios = 1000 where chave = 'g:total'`);
  ok((await pedir({ ...base, email: 'global@exemplo.com' }, { ip: '192.0.2.123' })).status === 429, 'teto global: o 1001º cadastro do dia recebe 429');
  ok((await db.query(`select count(*)::int n from public.leads where email = 'global@exemplo.com'`)).rows[0].n === 0, 'teto global: recusado não grava');
  handler = novoHandler();
  const rapidos = [];
  for (let i = 0; i < 11; i++) rapidos.push((await pedir({ ...base, papel: 1 }, { ip: '192.0.2.99' })).status);
  ok(rapidos.slice(0, 10).every((s) => s === 400) && rapidos[10] === 429, 'limitador em memória: 11º pedido no minuto recebe 429');

  // falha do banco: 500 sem vazar a mensagem
  falharRpc = true;
  r = await corpoDe(await pedir({ ...base, email: 'falha@exemplo.com' }, { ip: '192.0.2.200' }));
  falharRpc = false;
  ok(r.status === 500 && r.texto === '{"ok":false}', 'erro do banco: 500 genérico');
  const semConfig = mod.criarHandlerLead({ segredo: '', configurado: false, rpc, log: (l) => logs.push(l) });
  ok((await pedir(base, { h: semConfig })).status === 500, 'sem chave de serviço: 500');

  // logs sem dado pessoal
  const tudo = logs.join('\n');
  ok(logs.length > 30 && logs.every((l) => Object.keys(JSON.parse(l)).join() === 'fn,status,motivo'), 'log só com fn, status e motivo');
  ok(!/exemplo\.com|Ana|Souza|98765|203\.0\.113|192\.0\.2|instagram|SEGREDO|spam/.test(tudo), 'log sem nome, e-mail, celular, IP, UTM ou segredo');
  ok(tudo.includes('"motivo":"rpc:23514"') && !tudo.includes('falhou'), 'erro do banco loga só o código');

  // limpeza por prazo
  await db.exec(`delete from public.leads; delete from public.leads_limite;
    insert into public.leads(nome,email,aviso_texto,criado_em) values
      ('Velho','velho@x.co','v', now() - interval '25 months'),
      ('Recente','recente@x.co','v', now() - interval '3 months');
    insert into public.leads(nome,email,aviso_texto,criado_em,novidades,novidades_em,novidades_texto) values
      ('Fiel','fiel@x.co','v', now() - interval '30 months', true, now() - interval '30 months', 'n');
    insert into public.leads_limite(chave,janela) values
      ('h:${'a'.repeat(64)}', now() - interval '3 days'), ('h:${'b'.repeat(64)}', now() - interval '1 day');`);
  let res = (await db.query('select public.leads_limpar(null) r')).rows[0].r;
  let restam = (await db.query('select email from public.leads order by email')).rows.map((x) => x.email);
  ok(res.leads === 1 && restam.join() === 'fiel@x.co,recente@x.co', 'sem data de lançamento: sai só quem passou de 24 meses');
  ok(res.leads_limite === 1 && (await db.query('select count(*)::int n from public.leads_limite')).rows[0].n === 1, 'leads_limite: sai o que passou de 2 dias');
  res = (await db.query(`select public.leads_limpar(now() - interval '89 days') r`)).rows[0].r;
  ok(res.leads === 0, 'lançamento há 89 dias: ninguém sai ainda');
  res = (await db.query(`select public.leads_limpar(now() - interval '91 days') r`)).rows[0].r;
  restam = (await db.query('select email from public.leads order by email')).rows.map((x) => x.email);
  ok(res.leads === 1 && restam.join() === 'fiel@x.co', 'lançamento há 91 dias: sai quem pediu só o aviso; quem aceitou novidades fica');

  // restrições da tabela
  await db.exec('set role service_role');
  await assert.rejects(db.query(`insert into public.leads(nome,email,aviso_texto,novidades) values ('Ana','ana2@x.co','v',true)`), /leads_novidades_prova/); checks++;
  await assert.rejects(db.query(`insert into public.leads(nome,email,aviso_texto) values ('Ana','Maiuscula@x.co','v')`), /check/); checks++;
  await assert.rejects(db.query(`insert into public.leads_limite(chave,janela) values ('203.0.113.7', now())`), /check/); checks++;
  await assert.rejects(db.query(`select public.registrar_lead('curta','Ana','a@b.co',null,false,'outro','{}','v',null)`), /chave invalida/); checks++;
  await db.exec('reset role');
  console.log('  ok  restrições: prova de novidades, e-mail minúsculo, chave sem IP cru, chave inválida');

  // volta
  await db.exec(VOLTA);
  const sobra = (await db.query(`select
      to_regclass('public.leads') l, to_regclass('public.leads_limite') ll,
      (select count(*)::int from pg_proc where proname in ('registrar_lead','leads_limpar')) f,
      (select string_agg(jobname, ',') from cron.job) j,
      (select count(*)::int from public.outra) o`)).rows[0];
  ok(sobra.l === null && sobra.ll === null && sobra.f === 0, 'volta: tabelas e funções saem');
  ok(sobra.j === 'outro-job' && sobra.o === 1, 'volta: o outro job e a outra tabela ficam');
  await db.exec(VOLTA);
  ok(true, 'volta reaplicável');
  await db.exec(MIGRATION);
  ok((await db.query(`select count(*)::int n from cron.job where jobname = 'grana-limpa-leads'`)).rows[0].n === 1, 'migration volta a aplicar depois da volta');

  console.log(`OK leads-aviso-iphone: ${checks} checagens.`);
})().catch((e) => { console.error('FALHOU leads-aviso-iphone:', e); process.exitCode = 1; });
