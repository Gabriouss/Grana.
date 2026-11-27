/*
 * Copy do catálogo único de recibos de voz (`lib/voz-recibos.ts`, regra 13).
 *
 *   node __tests__/voz-recibos-copy.cjs
 *
 * Roda o módulo REAL (`ts.transpileModule` + `vm.runInNewContext` com dublês
 * explícitos nos imports, regra 9) e confere todos os objetos fixos, todas as
 * fábricas (com e sem fala, `guardada` true/false e valores com `R$`),
 * `reciboDaFalaGuardada` e `ACAO_DA_NOTIFICACAO`:
 *  1. nenhum texto vazio (ou só espaços);
 *  2. nenhum travessão (U+2014 ou U+2013);
 *  3. nenhuma fórmula de contraste negativo seguida de afirmação;
 *  4. `R$` sempre seguido de um único espaço (U+0020 ou U+00A0) e dígito
 *     (`formatarBRL` em `lib/widget-voz-task.ts` e `formatBRL` em `lib/format.ts`).
 */
require('./helpers/falha-com-duble-incompleto.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const root = path.join(__dirname, '..');

function carregar(arquivo, dependencias = {}, globais = {}) {
  const caminho = path.isAbsolute(arquivo) ? arquivo : path.join(root, arquivo);
  const fonte = fs.readFileSync(caminho, 'utf8');
  const js = ts.transpileModule(fonte, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const exports = {};
  const modulo = { exports };
  vm.runInNewContext(
    js,
    {
      exports,
      module: modulo,
      console,
      Object,
      Array,
      String,
      Number,
      Boolean,
      RegExp,
      Error,
      require(id) {
        if (id in dependencias) return dependencias[id];
        throw new Error(`Import não simulado em ${arquivo}: ${id}`);
      },
      ...globais,
    },
    { filename: arquivo }
  );
  return modulo.exports;
}

const CONTRASTE_NEGATIVO = /(?<![\p{L}\p{N}_])não\s+(?:é|são|foi|foram|era|eram|está|estão)\s+[^.!?\n]{1,120}?(?:[,;]\s*(?:mas\s+|e\s+sim\s+)?|\.\s+)(?:é|são|foi|foram|era|eram|está|estão)(?![\p{L}\p{N}_])/iu;

function inspecionarMoeda(texto) {
  const problemas = [];

  if (/\d[ \u00A0]*R\$/u.test(texto)) {
    problemas.push('número antes de "R$" (esperado "R$ 10")');
  }

  const regexRS = /R\$/gu;
  let match;
  while ((match = regexRS.exec(texto)) !== null) {
    const pos = match.index;
    const resto = texto.slice(pos + 2);
    if (/^[ \u00A0]\d/u.test(resto)) continue;

    if (/^\d/u.test(resto)) {
      problemas.push(`"R$" sem espaço antes do número em "${texto.slice(pos, pos + 12)}" (padrão do repositório: "R$ 10")`);
    } else if (/^[ \u00A0]{2,}\d/u.test(resto) || /^\s+\d/u.test(resto)) {
      problemas.push(`"R$" separado do número por múltiplos espaços ou quebra em ${JSON.stringify(texto.slice(pos, pos + 14))}`);
    } else {
      problemas.push(`"R$" descolado de número em ${JSON.stringify(texto.slice(pos, pos + 18))} (esperado "R$ <dígito>")`);
    }
  }

  return problemas;
}

function validarCampo(origem, campo, valor, violacoes) {
  if (typeof valor !== 'string' || valor.trim().length === 0) {
    violacoes.push(`[texto vazio] ${origem}.${campo}: vazio ou só espaços (${JSON.stringify(valor)})`);
    return;
  }

  const travessao = valor.match(/[—–]/u);
  if (travessao) {
    const codigo = 'U+' + travessao[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    violacoes.push(`[travessão] ${origem}.${campo}: contém "${travessao[0]}" (${codigo}) em ${JSON.stringify(valor)}`);
  }

  const contraste = valor.match(CONTRASTE_NEGATIVO);
  if (contraste) {
    violacoes.push(`[contraste negativo] ${origem}.${campo}: trecho "${contraste[0]}" em ${JSON.stringify(valor)}`);
  }

  for (const detalhe of inspecionarMoeda(valor)) {
    violacoes.push(`[moeda R$] ${origem}.${campo}: ${detalhe} | ${JSON.stringify(valor)}`);
  }
}

const alvo = process.argv[2] || process.env.VOZ_RECIBOS_FONTE || 'lib/voz-recibos.ts';
const catalogo = carregar(alvo);

assert.ok(catalogo && typeof catalogo.RECIBOS_VOZ === 'object', 'RECIBOS_VOZ ausente');
assert.equal(typeof catalogo.reciboDaFalaGuardada, 'function', 'reciboDaFalaGuardada ausente');
assert.ok(catalogo.ACAO_DA_NOTIFICACAO && typeof catalogo.ACAO_DA_NOTIFICACAO === 'object', 'ACAO_DA_NOTIFICACAO ausente');

const amostrasFabricas = {
  sucesso: [
    ['sucesso(caixa com R$)', ['Almoço · R$ 38,50', 'Alimentação · Pix · hoje']],
    ['sucesso(conta com NBSP)', ['Conta de luz · R$\u00A0180,00', 'Conta a pagar · vence 10/11']],
  ],
  revisao: [
    ['revisao(com fala e R$)', ['Confirme o valor que ouvi', 'Mercado R$ 120,00 no débito.']],
    ['revisao(sem fala)', ['Qual cartão?', '']],
    ['revisao(só pontuação)', ['Qual carteira?', ' .!? ']],
  ],
  falaGuardadaSemEntender: [
    ['falaGuardadaSemEntender(com fala e R$)', ['Roupa R$ 145,00.']],
    ['falaGuardadaSemEntender(sem fala)', ['']],
  ],
  noSino: [
    ['noSino(com fala e R$)', ['Qual cartão?', 'Mercado R$ 120,00 no crédito.']],
    ['noSino(sem fala)', ['Confirme o valor que ouvi', '']],
    ['noSino(só pontuação)', ['Qual categoria?', ' .!? ']],
  ],
  prazoDaTarefa: [
    ['prazoDaTarefa(guardada=true)', [true]],
    ['prazoDaTarefa(guardada=false)', [false]],
  ],
  repetir: [
    ['repetir(com fala e R$)', ['Confirme o valor que ouvi', 'Farmácia R$ 32,90!']],
    ['repetir(sem fala)', ['Repita a fala completa', '']],
  ],
  problemaServico: [
    ['problemaServico(serviço em atualização)', ['Nada foi perdido, mas o serviço está em atualização. Avise o suporte se continuar assim.']],
  ],
};

const itens = [];
const violacoes = [];

for (const [chave, entrada] of Object.entries(catalogo.RECIBOS_VOZ)) {
  if (typeof entrada === 'object' && entrada !== null) {
    itens.push([`RECIBOS_VOZ.${chave}`, entrada]);
  } else if (typeof entrada === 'function') {
    const casos = amostrasFabricas[chave];
    if (!casos) {
      violacoes.push(`[cobertura] RECIBOS_VOZ.${chave}: fábrica sem casos de teste em voz-recibos-copy.cjs`);
      continue;
    }
    for (const [rotulo, args] of casos) {
      itens.push([`RECIBOS_VOZ.${rotulo}`, entrada(...args)]);
    }
  } else {
    violacoes.push(`[formato] RECIBOS_VOZ.${chave}: tipo inesperado (${typeof entrada})`);
  }
}

itens.push(['reciboDaFalaGuardada(com fala útil e R$)', catalogo.reciboDaFalaGuardada('Roupa R$ 145,00')]);
itens.push(['reciboDaFalaGuardada(vazia)', catalogo.reciboDaFalaGuardada('')]);
itens.push(['reciboDaFalaGuardada(só ruído)', catalogo.reciboDaFalaGuardada('...')]);

let campos = 0;
for (const [origem, recibo] of itens) {
  if (!recibo || typeof recibo !== 'object') {
    violacoes.push(`[formato] ${origem}: retorno inválido (${JSON.stringify(recibo)})`);
    continue;
  }
  validarCampo(origem, 'titulo', recibo.titulo, violacoes);
  validarCampo(origem, 'texto', recibo.texto, violacoes);
  campos += 2;
}

for (const [chave, textoAcao] of Object.entries(catalogo.ACAO_DA_NOTIFICACAO)) {
  validarCampo('ACAO_DA_NOTIFICACAO', chave, textoAcao, violacoes);
  campos += 1;
}

if (violacoes.length > 0) {
  console.error(`FALHOU: ${violacoes.length} violação(ões) em ${campos} campos conferidos:`);
  for (const v of violacoes) {
    console.error('  - ' + v);
  }
  process.exitCode = 1;
} else {
  console.log(`voz-recibos-copy: ${itens.length} variantes e ${Object.keys(catalogo.ACAO_DA_NOTIFICACAO).length} ação(ões) (${campos} campos) OK`);
}
