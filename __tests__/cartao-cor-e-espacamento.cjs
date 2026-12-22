/* Adendo da Onda 3 do DS 2.2.1 (aprovado em 14/12/2026): módulos reais de
 * lib/theme.ts (espaçamento entre letras e paleta do cartão) e
 * lib/cartaoCor.ts (derivação da cor do cartão).
 *
 *   node __tests__/cartao-cor-e-espacamento.cjs
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const raiz = path.resolve(__dirname, '..');
let passou = 0;
function ok(condicao, mensagem) {
  assert.ok(condicao, mensagem);
  passou++;
}
function igual(a, b, mensagem) {
  assert.deepEqual(a, b, mensagem);
  passou++;
}

function compilar(relPath) {
  const codigo = fs.readFileSync(path.join(raiz, relPath), 'utf8');
  return ts.transpileModule(codigo, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
}

const estado = { OS: 'android' };
const rnMock = {
  Platform: { get OS() { return estado.OS; }, select: (m) => m[estado.OS] ?? m.default },
  StyleSheet: { create: (s) => s },
};

function carregar(relPath, imports) {
  const exp = {};
  vm.runInNewContext(compilar(relPath), {
    exports: exp,
    Object,
    require: (id) => {
      if (id in imports) return imports[id];
      throw new Error(`Import inesperado em ${relPath}: ${id}`);
    },
  });
  return exp;
}

const tema = carregar('lib/theme.ts', { 'react-native': rnMock });
const tipos = carregar('lib/types.ts', {});
const cor = carregar('lib/cartaoCor.ts', { './theme': tema, './types': tipos });

/* 1. Espaçamento entre letras: os cinco níveis aprovados e a exceção `nenhum` (zero) */
igual({ ...tema.tracking }, { nenhum: 0, destaque: 0.2, titulo: 0.3, corpo: 0.5, rotulo: 0.7, pequeno: 0.6 }, 'tracking tem os 5 níveis aprovados e o zero');
for (const [px, esperado] of [[32, 0.2], [24, 0.2], [22, 0.3], [20, 0.3], [18, 0.5], [16, 0.5], [15, 0.7], [14, 0.7], [13, 0.6], [12, 0.6], [11, 0.6]]) {
  ok(tema.trackingPara(px) === esperado, `trackingPara(${px}) = ${esperado}`);
}
ok(Object.entries(tema.tracking).every(([nome, v]) => nome === 'nenhum' ? v === 0 : v > 0), 'só `nenhum` é zero; nenhum nível negativo (só aumentar)');
ok(tema.textStyles.body.letterSpacing === 0.5 && tema.textStyles.title.letterSpacing === 0.3 && tema.textStyles.headline.letterSpacing === tema.trackingPara(tema.textStyles.headline.fontSize) && tema.textStyles.label.letterSpacing === 0.7, 'textStyles usam o nível do papel');

/* Os tokens espelhados em design-system e DESIGN.md */
const tokensJson = JSON.parse(fs.readFileSync(path.join(raiz, 'design-system/tokens/tokens.json'), 'utf8'));
const ent = tokensJson.tipografia.entreletras;
ok(ent.destaque.valor === 0.2 && ent.titulo.valor === 0.3 && ent.corpo.valor === 0.5 && ent.rotulo.valor === 0.7 && ent.pequeno.valor === 0.6 && ent.nenhum.valor === 0, 'tokens.json espelha os 5 níveis e o zero');
const tokensCss = fs.readFileSync(path.join(raiz, 'design-system/tokens/tokens.css'), 'utf8');
ok(['destaque: 0.2px', 'titulo: 0.3px', 'corpo: 0.5px', 'rotulo: 0.7px', 'pequeno: 0.6px', 'nenhum: 0px'].every((t) => tokensCss.includes(`--grana-tracking-${t}`)), 'tokens.css espelha os 5 níveis e o zero');
const design = fs.readFileSync(path.join(raiz, 'DESIGN.md'), 'utf8');
ok(/label:[\s\S]*?letterSpacing: "0\.7px"/.test(design) && /body:[\s\S]*?letterSpacing: "0\.5px"/.test(design), 'DESIGN.md com os níveis novos');
ok(/`nenhum` \(0\)[^\n]*`smartActionTextCompacto`/.test(design), 'DESIGN.md registra o zero como exceção dos atalhos compactos');

/* Nenhum letterSpacing solto (número) nas telas do app; landing fora */
const FORA = new Set(['app/index.tsx', 'app/admin.tsx', 'app/privacidade.tsx', 'app/termos.tsx', 'app/exclusao-de-dados.tsx', 'app/baixar.tsx', 'components/TrustMarquee.tsx', 'components/BentoFerramentas.tsx', 'components/NoSeuBolso.tsx', 'components/ConversaGranachat.tsx']);
function listar(dir) {
  const out = [];
  for (const e of fs.readdirSync(path.join(raiz, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) { if (rel !== 'components/admin') out.push(...listar(rel)); }
    else if (e.name.endsWith('.tsx') && !FORA.has(rel)) out.push(rel);
  }
  return out;
}
const soltos = [];
const usosDoZero = [];
for (const rel of [...listar('app'), ...listar('components')]) {
  const src = fs.readFileSync(path.join(raiz, rel), 'utf8');
  for (const m of src.matchAll(/letterSpacing:\s*(-?[\d.]+)/g)) soltos.push(`${rel}: ${m[0]}`);
  for (const linha of src.split(/\r?\n/)) if (/\btracking\s*(\.\s*nenhum\b|\[)/.test(linha)) usosDoZero.push(`${rel}: ${linha.trim().split(':')[0]}`);
}
igual(soltos, [], 'nenhum letterSpacing numérico solto em app/ e components/ (fora a landing)');
/* O zero não pode virar atalho para fugir da regra: um único estilo o usa. */
igual(usosDoZero, ['app/(app)/index.tsx: smartActionTextCompacto'], 'tracking.nenhum só no rótulo dos atalhos compactos da Início');

/* 2. Paleta do cartão: 8 tons sóbrios, cada um com o par escuro no tema */
const paleta = tema.paletaCartao;
ok(paleta.length === 8, 'paleta tem 8 tons');
igual(Array.from(paleta, (t) => t.id), ['grafite', 'marinho', 'verde', 'vinho', 'roxo', 'bronze', 'prata', 'petroleo'], 'tons na ordem aprovada');
ok(paleta.every((t) => /^#[0-9a-f]{6}$/.test(t.cor) && /^#[0-9a-f]{6}$/.test(t.escuro) && t.cor !== t.escuro), 'cada tom tem cor e par escuro em hex');
ok(paleta.every((t) => !tipos.BANKS.some((b) => b.color.toLowerCase() === t.cor)), 'nenhum tom confunde com a cor de um banco');

/* 3. Derivação de cor: banco, paleta e cor antiga */
for (const b of tipos.BANKS) {
  const c = cor.coresDoCartao(b.color, b.id);
  ok(c.origem === 'banco' && c.escuro === b.bgDark, `${b.name}: corpo vem do bgDark do banco`);
}
const nu = cor.coresDoCartao('#820ad1', 'nubank');
ok(nu.destaque === '#820ad1', 'Nubank: destaque na cor do banco');
const vinho = paleta.find((t) => t.id === 'vinho');
const pv = cor.coresDoCartao(vinho.cor, 'nubank');
ok(pv.origem === 'paleta' && pv.destaque === vinho.cor && pv.escuro === vinho.escuro, 'tom da paleta: destaque e par escuro do tema');
ok(cor.coresDoCartao(vinho.cor.toUpperCase(), 'itau').origem === 'paleta', 'tom da paleta reconhecido sem depender de caixa');
const antiga = cor.coresDoCartao('#123456', 'itau');
ok(antiga.origem === 'banco' && antiga.escuro === '#5e2d00' && antiga.destaque === '#ec7000', 'cor desconhecida (dado antigo) cai para o banco');
ok(cor.coresDoCartao(null, 'bb').escuro === '#5e4e00', 'sem cor nenhuma: banco');
ok(cor.coresDoCartao('#ec7000', 'banco-que-nao-existe').escuro === '#2a2f35', 'banco desconhecido: Outro Banco (cinza neutro)');

/* Casos especiais: C6 e BTG ganham destaque legível e borda mais clara */
const c6 = cor.coresDoCartao('#242424', 'c6');
const btg = cor.coresDoCartao('#001e62', 'btg');
const itau = cor.coresDoCartao('#ec7000', 'itau');
ok(c6.destaque !== '#242424' && btg.destaque !== '#001e62', 'C6 e BTG: destaque diferente da cor quase preta do banco');
ok(c6.borda !== itau.borda && btg.borda === c6.borda, 'C6 e BTG: borda mais clara que a dos outros');
function luminancia(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
ok(contraste(c6.destaque, '#052229') >= 3 && contraste(btg.destaque, '#052229') >= 3, 'C6 e BTG: destaque com contraste de 3:1 ou mais sobre #052229');

/* 4. Escolha de cor e troca de banco */
ok(cor.escolhaDaCor('#820ad1') === 'banco', 'cor de banco abre como "Cor do banco"');
ok(cor.escolhaDaCor(vinho.cor) === 'vinho', 'tom da paleta abre selecionado');
ok(cor.escolhaDaCor('#abcdef') === 'banco', 'cor desconhecida abre como "Cor do banco"');
ok(cor.escolhaDaCor(undefined) === 'banco', 'sem cor abre como "Cor do banco"');
ok(cor.corParaSalvar('banco', 'itau') === '#ec7000', '"Cor do banco" grava a cor do banco');
ok(cor.corParaSalvar('banco', 'nubank') === '#820ad1', 'trocou de banco com "Cor do banco": acompanha o banco novo');
ok(cor.corParaSalvar('vinho', 'itau') === vinho.cor && cor.corParaSalvar('vinho', 'nubank') === vinho.cor, 'tom da paleta continua ao trocar de banco');
ok(cor.corParaSalvar('nao-existe', 'caixa') === '#0066b3', 'escolha inválida grava a cor do banco');
/* Regra 9: a build antiga grava sempre a cor do banco ao editar; aqui isso abre como "Cor do banco". */
ok(cor.escolhaDaCor(cor.corParaSalvar('banco', 'btg')) === 'banco', 'ida e volta: banco continua banco');
for (const t of paleta) ok(cor.escolhaDaCor(cor.corParaSalvar(t.id, 'inter')) === t.id, `ida e volta: ${t.id}`);

/* 5. A tela respeita a escolha: nada de sobrescrever com bankObj.color */
const credito = fs.readFileSync(path.join(raiz, 'app/(app)/credito.tsx'), 'utf8');
ok(!/color:\s*bankObj\.color/.test(credito), 'credito.tsx não sobrescreve a cor com a do banco ao salvar');
ok((credito.match(/color:\s*corParaSalvar\(corCartao, cardBank\)/g) || []).length === 3, 'os três caminhos de salvar (editar, demo, novo) usam corParaSalvar');

console.log(`cartao-cor-e-espacamento: ${passou} verificações OK`);
