/* Categorias com ícone e "Outros" sempre por último (21/12/2026).
   Executa os módulos reais: ordenação única, opções do filtro, memória de
   ícones por conta e a gravação que se repete sem o ícone só quando o banco
   ainda não conhece a coluna. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.join(__dirname, '..');
const igual = (a, b, m) => { assert.equal(JSON.stringify(a), JSON.stringify(b), m); n++; };
const vale = (v, m) => { assert.ok(v, m); n++; };
let n = 0;

function novo(dubles) {
  const cache = {};
  return function carregar(arquivo) {
    if (cache[arquivo]) return cache[arquivo];
    const exports = (cache[arquivo] = {});
    vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, arquivo), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText, { exports, console: { ...console, error() {} }, require: (id) => {
      if (id in dubles) return dubles[id];
      if (id.startsWith('@/')) return carregar(id.slice(2) + '.ts');
      if (id.startsWith('./')) return carregar(path.posix.join(path.posix.dirname(arquivo), id) + '.ts');
      throw new Error(`import não simulado em ${arquivo}: ${id}`);
    } }, { filename: arquivo });
    return exports;
  };
}

function ordem() {
  const { outrosPorUltimo } = novo({})('lib/ordem-categorias.ts');
  const nomes = (l) => outrosPorUltimo(l, (x) => x);
  igual(nomes(['Outros', 'Moradia', 'Lazer']), ['Moradia', 'Lazer', 'Outros'], 'Outros no começo vai para o fim');
  igual(nomes(['Moradia', 'Outros', 'Padaria', 'Academia']), ['Moradia', 'Padaria', 'Academia', 'Outros'], 'categorias da pessoa ficam antes, na mesma ordem');
  igual(nomes([' outros ', 'Zelo']), ['Zelo', ' outros '], 'maiúsculas e espaços não enganam a regra');
  igual(nomes(['Outros gastos', 'Lazer']), ['Outros gastos', 'Lazer'], 'nome parecido não é "Outros"');
  igual(nomes([]), [], 'lista vazia');
  const original = ['Outros', 'Lazer']; nomes(original);
  igual(original, ['Outros', 'Lazer'], 'não altera a lista recebida');

  const { opcoesDeCategoria } = novo({})('lib/filtro-compras.ts');
  const compra = (category) => ({ category, color: '#111111' });
  const opcoes = opcoesDeCategoria([compra('Outros'), compra('Outros'), compra('Outros'), compra('Padaria'), compra('Lazer')]);
  igual(opcoes[opcoes.length - 1][0], 'Outros', 'o filtro põe Outros no fim mesmo sendo a mais usada');
  vale(opcoes.some(([nome]) => nome === 'Padaria'), 'categoria da pessoa continua no filtro');

  // Uma regra só: nenhuma tela reordena "Outros" por conta própria.
  for (const arquivo of ['app/(app)/index.tsx', 'components/CategoryChips.tsx', 'components/CategoryPickerModal.tsx', 'lib/filtro-compras.ts'])
    vale(/outrosPorUltimo\(/.test(fs.readFileSync(path.join(root, arquivo), 'utf8')), `${arquivo} usa a regra compartilhada`);
}

function memoria(disco = {}) {
  const gravacoes = [];
  const carregar = novo({
    '@react-native-async-storage/async-storage': { __esModule: true, default: {
      getItem: async (k) => disco[k] ?? null,
      setItem: async (k, v) => { disco[k] = v; gravacoes.push(k); },
    } },
    './cache-de-tela': { lerTela: async () => null },
  });
  return { api: carregar('lib/categorias-icones.ts'), disco, gravacoes };
}
const linha = (id, name, icon, user_id = 'A') => ({ id, name, user_id, icon });

async function icones() {
  const { api, disco } = memoria();
  let avisos = 0;
  const parar = api.assinarIconesCategoria(() => { avisos++; });
  await api.sincronizarIconesCategoria([linha('1', 'Padaria', 'alimentacao'), linha('2', 'Lazer', null)]);
  igual([...api.lerIconesCategoria()], [['Padaria', 'alimentacao']], 'ícone do banco fica disponível por nome');
  igual(avisos, 1, 'avisou uma vez');
  await api.sincronizarIconesCategoria([linha('1', 'Padaria', 'alimentacao'), linha('2', 'Lazer', null)]);
  igual(avisos, 1, 'lista igual não redesenha');

  await api.guardarIconeCategoria('A', '2', 'Lazer', 'lazer');
  igual(api.lerIconesCategoria().get('Lazer'), 'lazer', 'escolha aparece na hora');
  await api.guardarIconeCategoria('A', '2', 'Passeios', undefined, 'Lazer');
  igual(api.lerIconesCategoria().get('Passeios'), 'lazer', 'renomear mantém o ícone');
  vale(!api.lerIconesCategoria().has('Lazer'), 'nome antigo não fica para trás');
  vale(!JSON.stringify(disco).includes('Passeios'), 'o disco não guarda nome de categoria');

  // Aplicativo reaberto, banco ainda sem a coluna: vale a escolha do aparelho.
  const reaberto = memoria(disco).api;
  await reaberto.sincronizarIconesCategoria([linha('2', 'Passeios', undefined)]);
  igual(reaberto.lerIconesCategoria().get('Passeios'), 'lazer', 'a escolha sobrevive ao fechar o app');
  await reaberto.sincronizarIconesCategoria([linha('2', 'Passeios', 'viagem')]);
  igual(reaberto.lerIconesCategoria().get('Passeios'), 'viagem', 'o valor do banco manda');
  // Outra conta no mesmo aparelho não herda nada.
  await reaberto.sincronizarIconesCategoria([linha('9', 'Passeios', null, 'B')]);
  igual(reaberto.lerIconesCategoria().size, 0, 'a conta seguinte começa limpa');
  parar();
}

function resolucao() {
  let escolhidos = new Map();
  const { resolverIconeCategoria } = novo({
    react: {}, 'react/jsx-runtime': { jsx: () => null, jsxs: () => null },
    '@/components/IconeGrana': { __esModule: true, default: 'IconeGrana', ICONES_GRANA: Object.fromEntries([...fonteIcones.slice(0, fonteIcones.indexOf('export type NomeIconeGrana')).matchAll(/^  ['"]?([a-z0-9_-]+)['"]?: \{ rotulo/gm)].map((m) => [m[1], {}])) },
    '@/lib/categorias-icones': { lerIconesCategoria: () => escolhidos },
    '@/lib/use-icones-categoria': { useIconesCategoria: () => escolhidos },
    '@/lib/cor-visivel': { corVisivel: (c) => c }, '@/lib/theme': { theme: {} },
  })('components/IconeCategoria.tsx');
  const padrao = resolverIconeCategoria('Moradia');
  vale(padrao && padrao !== 'outros', 'categoria padrão já tem ícone próprio');
  igual(resolverIconeCategoria('Nome que ninguém usa'), 'outros', 'sem escolha e sem pista, ícone genérico');
  igual(resolverIconeCategoria('Moradia', 'lazer'), 'lazer', 'o ícone salvo vence o padrão');
  escolhidos = new Map([['Moradia', 'saude']]);
  igual(resolverIconeCategoria('Moradia'), 'saude', 'a escolha da conta vence o padrão');
  igual(resolverIconeCategoria('Moradia', 'icone_inexistente'), 'saude', 'ícone desconhecido é ignorado');
}
const fonteIcones = fs.readFileSync(path.join(root, 'components/IconeGrana.tsx'), 'utf8');

async function gravacao() {
  // Só o trecho real de escrita, com o banco simulado.
  const fonte = fs.readFileSync(path.join(root, 'lib/data.ts'), 'utf8').replace(/\r\n/g, '\n');
  const ini = fonte.indexOf('const BANCO_SEM_ICONE'); const upd = fonte.indexOf('export async function updateCategory');
  vale(ini > 0 && upd > ini, 'trecho de escrita encontrado');
  const trecho = fonte.slice(ini, fonte.indexOf('\n}\n', upd) + 3);
  const codigo = ts.transpileModule(trecho, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const rodar = (codigoErro) => {
    const envios = []; const guardados = [];
    const responder = (corpo) => {
      envios.push(corpo);
      const temIcone = 'icon' in corpo || 'p_icon' in corpo;
      return codigoErro && (temIcone || codigoErro === 'sempre') ? { data: null, error: { code: codigoErro } } : { data: { id: '1', name: corpo.name, color: corpo.color }, error: null };
    };
    const exports = {};
    vm.runInNewContext(codigo, { exports, Set, currentUserId: async () => 'A', atualizarTelaGuardada: async () => {},
      guardarIconeCategoria: async (...a) => { guardados.push(a); },
      supabase: { from: () => ({ insert: (c) => ({ select: () => ({ single: async () => responder(c) }) }) }), rpc: async (_f, c) => responder(c) } });
    return { ...exports, envios, guardados };
  };
  const nova = { name: 'Padaria', color: '#111111', icon: 'alimentacao' };
  const troca = { name: 'Padaria', color: '#111111', icon: 'alimentacao' };

  let b = rodar(null);
  igual((await b.addCategory(nova)).icon, 'alimentacao', 'criar devolve o ícone'); igual(b.envios.length, 1, 'banco atual: um envio só');
  igual(b.envios[0].icon, 'alimentacao', 'o ícone vai para o banco');
  await b.updateCategory('1', 'Pão', troca); igual(b.envios[1].p_icon, 'alimentacao', 'editar envia o ícone');
  await b.updateCategory('1', 'Pão', { name: 'Padaria', color: '#111111' }); vale(!('p_icon' in b.envios[2]), 'sem troca, o ícone não é enviado');

  for (const codigoErro of ['PGRST204', '42703', 'PGRST202', '42883']) {
    b = rodar(codigoErro);
    igual((await b.addCategory(nova)).icon, 'alimentacao', `${codigoErro}: cria sem perder a escolha`);
    vale(b.envios.length === 2 && !('icon' in b.envios[1]), `${codigoErro}: repete sem o ícone`);
    await b.updateCategory('1', 'Pão', troca);
    vale(b.envios.length === 4 && !('p_icon' in b.envios[3]), `${codigoErro}: edição repete sem o ícone`);
    igual(b.guardados.length, 2, `${codigoErro}: escolha guardada no aparelho`);
  }
  for (const codigoErro of ['23505', '42501', '23514']) {
    b = rodar(codigoErro);
    await assert.rejects(b.addCategory(nova), (e) => e.code === codigoErro); await assert.rejects(b.updateCategory('1', 'Pão', troca), (e) => e.code === codigoErro);
    igual(b.envios.length, 2, `${codigoErro}: sobe na primeira, sem repetir`); igual(b.guardados.length, 0, `${codigoErro}: nada guardado`);
  }
}

(async () => {
  ordem(); await icones(); resolucao(); await gravacao();
  console.log(`categorias-icones-e-ordem: ${n} verificações passaram`);
})().catch((e) => { console.error(e); process.exit(1); });
