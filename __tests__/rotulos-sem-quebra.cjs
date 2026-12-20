// Guarda de fonte para a regra permanente de 20/12/2026: rótulo de botão, chip,
// aba ou seletor não quebra linha, palavra nunca é cortada no meio e "de R$X" /
// "/ R$X" não se separam do valor.
//
// Esta parte roda sem tela (CI). A conferência na tela renderizada (web e
// Android) fica em scripts/checar-quebras.mjs.
//
// O que reprova:
//   1. "de R$" ou "/ R$" com espaço comum em código que vira texto (fora de
//      comentário). Use o espaço inseparável: 'de\u00A0R$'.
//   2. Quebra de palavra no meio: wordBreak 'break-all', overflowWrap
//      'anywhere' ou hyphens 'auto'.
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const PASTAS = ['app', 'components', 'lib'];
// Landing e admin estão suspensos (ordem do Gabriel); o mock da landing fica de fora.
const FORA = [/^app[\\/]index\.tsx$/, /^app[\\/]admin/, /^components[\\/]admin/, /^lib[\\/]admin/, /^components[\\/]MiniMockBeneficio\.tsx$/];

function arquivos(dir) {
  const saida = [];
  for (const e of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) saida.push(...arquivos(rel));
    else if (/\.(tsx?|jsx?)$/.test(e.name) && !FORA.some((r) => r.test(rel))) saida.push(rel);
  }
  return saida;
}

/** Troca comentários por espaços, mantendo linhas e colunas. */
function semComentarios(fonte) {
  let out = '';
  let i = 0;
  const pilha = []; // contextos: 'tpl' (template) ou '{' (expressão dentro de template)
  while (i < fonte.length) {
    const c = fonte[i];
    const d = fonte[i + 1];
    const topo = pilha[pilha.length - 1];
    if (topo === 'tpl') {
      if (c === '\\') { out += c + (d ?? ''); i += 2; continue; }
      if (c === '`') { pilha.pop(); out += c; i++; continue; }
      if (c === '$' && d === '{') { pilha.push('{'); out += '${'; i += 2; continue; }
      out += c; i++; continue;
    }
    if (c === '/' && d === '/') {
      while (i < fonte.length && fonte[i] !== '\n') { out += ' '; i++; }
      continue;
    }
    if (c === '/' && d === '*') {
      while (i < fonte.length && !(fonte[i] === '*' && fonte[i + 1] === '/')) { out += fonte[i] === '\n' ? '\n' : ' '; i++; }
      out += '  '; i += 2; continue;
    }
    if (c === "'" || c === '"') {
      out += c; i++;
      while (i < fonte.length && fonte[i] !== c && fonte[i] !== '\n') {
        if (fonte[i] === '\\') { out += fonte[i] + (fonte[i + 1] ?? ''); i += 2; continue; }
        out += fonte[i]; i++;
      }
      out += fonte[i] ?? ''; i++; continue;
    }
    if (c === '`') { pilha.push('tpl'); out += c; i++; continue; }
    if (topo === '{' && c === '{') { pilha.push('{'); out += c; i++; continue; }
    if (topo === '{' && c === '}') { pilha.pop(); out += c; i++; continue; }
    out += c; i++;
  }
  return out;
}

const REGRAS = [
  { nome: '"de R$" com espaço comum (use de\\u00A0R$)', re: /\bde R\$/g },
  { nome: '"/ R$" com espaço comum (use /\\u00A0R$)', re: /\/ R\$/g },
  { nome: 'wordBreak break-all corta palavra no meio', re: /break-all/g },
  { nome: "overflowWrap 'anywhere' corta palavra no meio", re: /overflowWrap\s*:\s*['"]anywhere['"]/g },
  { nome: "hyphens 'auto' hifeniza palavra", re: /hyphens\s*:\s*['"]auto['"]/g },
];

// Exceções com motivo: texto que imita a notificação do banco (vai para a área
// de transferência e para o leitor de avisos, não é rótulo da tela).
const PERMITIDOS = [{ arquivo: 'components/TesteInterativo.tsx', trecho: 'PIX_DE_TESTE =' }];

const falhas = [];
for (const rel of PASTAS.flatMap(arquivos)) {
  const linhas = semComentarios(fs.readFileSync(path.join(RAIZ, rel), 'utf8')).split('\n');
  const relPosix = rel.replace(/\\/g, '/');
  linhas.forEach((linha, n) => {
    if (PERMITIDOS.some((p) => p.arquivo === relPosix && linha.includes(p.trecho))) return;
    for (const r of REGRAS) {
      r.re.lastIndex = 0;
      if (r.re.test(linha)) falhas.push(`${rel.replace(/\\/g, '/')}:${n + 1}  ${r.nome}`);
    }
  });
}

// Autoteste do removedor de comentários: comentário some, texto fica.
const amostra = semComentarios("/* fatura de R$ 300 */ const a = `x ${b /* de R$ */} de R$`; // de R$\n");
if (/\/\*|\/\//.test(amostra) || (amostra.match(/de R\$/g) || []).length !== 1) {
  console.error('rotulos-sem-quebra: removedor de comentários falhou no autoteste');
  process.exit(1);
}

if (falhas.length) {
  console.error(`rotulos-sem-quebra: ${falhas.length} ocorrência(s)\n` + falhas.map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
console.log('rotulos-sem-quebra: ok (nenhum "de R$" / "/ R$" separável nem corte de palavra no código)');
