/*
 * Filtros do PostgREST com a semântica real, para os dublês do Granabô.
 *
 * Desde a v63 (carteira.ts) o handler pagina com `.range()` e isola a memória
 * com `.or('chave.like.v3:<escopo>:*,chave.not.like.v3:*')`. Um dublê que
 * ignore esses filtros devolve linhas que o banco não devolveria e esconde
 * vazamento entre carteiras; por isso eles filtram de verdade aqui.
 *
 * LIKE: `*` e `%` casam qualquer sequência, `_` casa um caractere (como no
 * Postgres). `or` aceita a lista separada por vírgula, com `not.` opcional,
 * nos operadores eq, neq, like, ilike, in e is.null.
 */
'use strict';

function regexLike(padrao, semCaixa = false) {
  let fonte = '';
  for (const ch of String(padrao)) {
    if (ch === '*' || ch === '%') fonte += '[\\s\\S]*';
    else if (ch === '_') fonte += '[\\s\\S]';
    else fonte += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${fonte}$`, semCaixa ? 'i' : '');
}

function casaLike(valor, padrao, semCaixa = false) {
  return typeof valor === 'string' && regexLike(padrao, semCaixa).test(valor);
}

/* Separa por vírgula fora de parênteses (o `in.(a,b)` tem vírgulas dentro). */
function partes(expr) {
  const lista = [];
  let nivel = 0;
  let atual = '';
  for (const ch of String(expr)) {
    if (ch === '(') nivel++;
    if (ch === ')') nivel--;
    if (ch === ',' && nivel === 0) { lista.push(atual); atual = ''; continue; }
    atual += ch;
  }
  if (atual) lista.push(atual);
  return lista;
}

function predicadoCondicao(cond) {
  const m = String(cond).match(/^([^.]+)\.(not\.)?(eq|neq|like|ilike|in|is)\.([\s\S]*)$/);
  if (!m) throw new Error(`filtro or nao suportado pelo duble: ${cond}`);
  const [, coluna, nao, op, valor] = m;
  let p;
  if (op === 'eq') p = (r) => String(r[coluna]) === valor;
  else if (op === 'neq') p = (r) => String(r[coluna]) !== valor;
  else if (op === 'like') p = (r) => casaLike(r[coluna], valor);
  else if (op === 'ilike') p = (r) => casaLike(r[coluna], valor, true);
  else if (op === 'in') {
    const itens = valor.replace(/^\(|\)$/g, '').split(',');
    p = (r) => itens.includes(String(r[coluna]));
  } else p = (r) => (valor === 'null' ? r[coluna] == null : String(r[coluna]) === valor);
  return nao ? (r) => !p(r) : p;
}

/* `.or('a.like.x*,a.not.like.y*')` -> predicado de linha. */
function predicadoOr(expr) {
  const preds = partes(expr).map(predicadoCondicao);
  return (r) => preds.some((p) => p(r));
}

module.exports = { casaLike, predicadoOr };
