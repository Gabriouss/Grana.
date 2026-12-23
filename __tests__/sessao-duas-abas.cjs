/* Duas abas do navegador na mesma gaveta: sair numa delas tem de tirar a outra
   da conta. Módulos reais (`lib/supabase.ts` e os dois da sessão) com o
   supabase-js instalado; gaveta, evento `storage` e servidor são sintéticos. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const repo = path.resolve(__dirname, '..');
const fonte = process.env.DUAS_ABAS_FONTE || repo;
const ts = require(path.join(repo, 'node_modules/typescript'));
const { createClient } = require(path.join(repo, 'node_modules/@supabase/supabase-js'));

const CHAVE = 'sb-ficticio-auth-token';
const espera = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
const b64 = valor => Buffer.from(JSON.stringify(valor)).toString('base64url');

function sessao(pessoa, numero) {
  const agora = Math.floor(Date.now() / 1000);
  return {
    access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: pessoa, session_id: `sid-${pessoa}-${numero}`, exp: agora + 3600 })}.x`,
    refresh_token: `renova-${pessoa}-${numero}`, token_type: 'bearer', expires_in: 3600, expires_at: agora + 3600,
    user: { id: pessoa, aud: 'authenticated', email: `${pessoa}@example.com`, app_metadata: {}, user_metadata: {} },
  };
}

/** Navegador com gaveta única. Como no real, `storage` só chega às outras abas. */
function navegador(inicial = {}) {
  const itens = new Map(Object.entries(inicial));
  const abas = [];
  let entradas = 0;
  function abrir({ os = 'web' } = {}) {
    const aba = { chamadas: [], gravacoes: [], eventos: [], ouvintes: [], avisos: [], antesDaEntrada: null };
    const mudou = (key, newValue) => {
      aba.gravacoes.push(key);
      for (const outra of abas) if (outra !== aba) for (const f of outra.ouvintes) setTimeout(() => f({ key, newValue }), 0);
    };
    const localStorage = {
      getItem: key => itens.get(key) ?? null,
      setItem: (key, valor) => { if (itens.get(key) === valor) return; itens.set(key, valor); mudou(key, valor); },
      removeItem: key => { if (itens.delete(key)) mudou(key, null); },
    };
    const assincrona = { getItem: async key => localStorage.getItem(key), setItem: async (k, v) => localStorage.setItem(k, v), removeItem: async k => localStorage.removeItem(k) };
    const fetch = async (entrada, init) => {
      const url = String(entrada);
      aba.chamadas.push(url.replace(/^https:\/\/[^/]+/, ''));
      if (url.includes('grant_type=password')) {
        await aba.antesDaEntrada;
        return Response.json(sessao(JSON.parse(init.body).email.split('@')[0], ++entradas));
      }
      if (url.includes('/logout')) return new Response(null, { status: 204 });
      return Response.json({ message: 'rota não prevista no teste' }, { status: 500 });
    };
    const console = { log() {}, warn: (...a) => aba.avisos.push(a.join(' ')), error: (...a) => aba.avisos.push(a.join(' ')) };
    const modulos = new Map();
    const falsos = {
      'react-native-get-random-values': {}, 'aes-js': require(path.join(repo, 'node_modules/aes-js')),
      '@react-native-async-storage/async-storage': { __esModule: true, default: assincrona },
      'expo-secure-store': { getItemAsync: assincrona.getItem, setItemAsync: assincrona.setItem, deleteItemAsync: assincrona.removeItem },
      '@supabase/supabase-js': { createClient },
      'react-native': { Platform: { OS: os }, AppState: { addEventListener() {} } },
      './alerta': { Alert: { alert: titulo => aba.avisos.push(titulo) } },
      './fetch-com-prazo': { comPrazo: f => f },
      './modo-teste': { MODO_TESTE: false, RedeDesligadaNoTeste: Error },
      './vigia-acesso': { avisarAcessoNegado() {}, respostaNegaAcesso: () => false },
    };
    const contexto = vm.createContext({
      console, localStorage, fetch, crypto: webcrypto, atob, URL, Response, AbortController,
      setTimeout, clearTimeout, setInterval, clearInterval,
      process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://ficticio.invalid', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'publica-ficticia' } },
      location: { pathname: '/', href: 'https://ficticio.invalid/' },
      addEventListener: (tipo, f) => { if (tipo === 'storage') aba.ouvintes.push(f); },
    });
    const carregar = nome => {
      if (nome in falsos) return falsos[nome];
      if (!modulos.has(nome)) {
        const exports = {};
        modulos.set(nome, exports);
        const codigo = ts.transpileModule(fs.readFileSync(path.join(fonte, 'lib', nome.slice(2) + '.ts'), 'utf8'),
          { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
        vm.runInContext(`(function (exports, require) {${codigo}\n})`, contexto, { filename: nome })(exports, carregar);
      }
      return modulos.get(nome);
    };
    const m = carregar('./supabase');
    aba.entrar = pessoa => m.supabase.auth.signInWithPassword({ email: `${pessoa}@example.com`, password: 'ficticia' });
    aba.sair = () => m.supabase.auth.signOut({ scope: 'local' });
    aba.quem = async () => (await m.supabase.auth.getSession()).data.session?.user.id ?? null;
    aba.disco = async () => { const s = await m.armazenamentoSessao.getItem(CHAVE); return s ? JSON.parse(s).user.id : null; };
    aba.fechar = () => m.supabase.auth.stopAutoRefresh();
    m.supabase.auth.onAuthStateChange((evento, s) => { aba.eventos.push(evento + ':' + (s?.user.id ?? '-')); });
    abas.push(aba);
    return aba;
  }
  return { itens, abrir, fechar: () => Promise.all(abas.map(a => a.fechar())) };
}

async function prova(nome, corpo, inicial) {
  const nav = navegador(inicial);
  try { await corpo(nav); console.log('  ok  ' + nome); }
  finally { await nav.fechar(); }
}
const saidas = aba => aba.eventos.filter(e => e.startsWith('SIGNED_OUT')).length;

async function sairNumaTiraAOutra(nav, entrarPelaTela) {
  const um = nav.abrir();
  if (entrarPelaTela) await um.entrar('ana');
  const dois = nav.abrir();
  await espera();
  assert.equal(await dois.quem(), 'ana', 'a segunda aba abre na mesma conta');
  const antes = dois.chamadas.length;
  dois.gravacoes.length = 0;
  await um.sair();
  await espera();
  assert.equal(saidas(dois), 1, 'a outra aba avisa a saída uma vez');
  assert.equal(await dois.quem(), null, 'a outra aba fica sem sessão');
  assert.equal(await dois.disco(), null, 'a leitura sem rede também recusa');
  assert.equal(dois.chamadas.length, antes, 'a outra aba não chama o servidor');
  assert.deepEqual(dois.gravacoes, [], 'a outra aba não regrava a gaveta');
  assert.equal(saidas(um), 1, 'quem saiu não recebe o próprio aviso de volta');
  assert.equal(um.chamadas.filter(c => c.includes('/logout')).length, 1, 'uma única saída no servidor');
}

(async () => {
  await prova('sair numa aba tira a outra da conta', nav => sairNumaTiraAOutra(nav, true));
  await prova('vale para a sessão de antes da atualização', nav => sairNumaTiraAOutra(nav, false), { [CHAVE]: JSON.stringify(sessao('ana', 0)) });

  await prova('entrar com outra conta depois de sair não mistura as abas', async nav => {
    const um = nav.abrir();
    await um.entrar('ana');
    const dois = nav.abrir();
    await espera();
    await um.sair();
    await um.entrar('bia');
    await espera();
    assert.equal(await um.quem(), 'bia', 'a conta nova segue na aba 1');
    assert.equal(saidas(um), 1);
    assert.equal(await dois.quem(), null, 'a aba 2 saiu e não adota a conta nova sozinha');
    assert.equal(await nav.abrir().quem(), 'bia', 'recarregar abre a conta nova');
  });

  await prova('a saída de uma geração não derruba outra', async nav => {
    const um = nav.abrir();
    await um.entrar('ana');
    const dois = nav.abrir();
    await dois.entrar('bia');
    await espera();
    await um.sair();
    await espera();
    assert.equal(saidas(dois), 0, 'nenhum aviso de saída na outra geração');
    assert.equal(await dois.quem(), 'bia');
    assert.equal(await dois.disco(), 'bia');
  });

  await prova('entrada em curso na outra aba não é cancelada', async nav => {
    const um = nav.abrir();
    await um.entrar('ana');
    const dois = nav.abrir();
    await espera();
    let liberar;
    dois.antesDaEntrada = new Promise(resolve => { liberar = resolve; });
    const entrada = dois.entrar('bia');
    await espera(20);
    await um.sair();
    await espera(20);
    liberar();
    assert.equal((await entrada).error, null);
    assert.equal(await dois.quem(), 'bia');
  });

  await prova('mudança que não é a marca desta geração é ignorada', async nav => {
    const um = nav.abrir();
    await um.entrar('ana');
    await espera();
    const { id } = JSON.parse(nav.itens.get(`${CHAVE}:geracao-ativa`));
    for (const evento of [
      { key: null, newValue: null }, { key: `${CHAVE}:saida:${id}`, newValue: null }, { key: `${CHAVE}:saida:g-${'0'.repeat(32)}`, newValue: '1' },
      { key: `${CHAVE}:saida:legado`, newValue: '1' }, { key: CHAVE, newValue: '1' },
    ]) for (const ouvir of um.ouvintes) ouvir(evento);
    await espera();
    assert.equal(saidas(um), 0);
    assert.equal(await um.quem(), 'ana');
  });

  await prova('no aparelho não existe esse ouvinte', async nav => {
    assert.equal(nav.abrir({ os: 'android' }).ouvintes.length, 0);
  });
  console.log('sessao-duas-abas: ok');
  // Os relógios internos do supabase-js segurariam o processo por mais 10 s.
  process.exit(0);
})().catch(erro => { console.error(erro); process.exit(1); });
