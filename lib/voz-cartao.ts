import type { CreditCard } from './types';

const EMISSORES_DE_CARTAO = [
  'itau', 'caixa', 'bradesco', 'santander', 'banco do brasil', 'bb', 'nubank', 'nu', 'inter', 'c6', 'mercado pago',
  'picpay', 'neon', 'next', 'original', 'pan', 'will', 'will bank', 'xp', 'btg', 'sicredi', 'sicoob', 'carrefour',
  'renner', 'riachuelo', 'porto', 'porto seguro', 'credicard', 'ourocard', 'digio', 'agibank', 'bmg', 'banrisul',
  'safra', 'pagbank', 'pagseguro', 'havan', 'trigg', 'bv', 'brb', 'unicred', 'cresol', 'c&a', 'cea',
  'elo', 'visa', 'master', 'mastercard', 'amex', 'american express', 'hipercard',
  'pernambucanas', 'atacadao', 'assai', 'magalu', 'magazine luiza', 'americanas', 'marisa',
];
const MARCADOR_CARTAO_DITO = /(?<![\p{L}\d])(cart[aã]o(?:\s+de\s+cr[eé]dito)?|cr[eé]dito|via|(?:em|no)\s+nome\s+(?:do|da|de))(?![\p{L}\d])/giu;
const LIGACOES = new Set('o a os as um uma no na nos nas do da dos das de em pelo pela pelos pelas com banco bancos'.split(' '));
const BANCOS = new Set(['banco', 'bancos']);
/* Decisão M (28/11): "e", "ou" e "," ligam o cartão dito a outro, inclusive por uma
   palavra só do nome dele ("C6 ou ABC"). A decisão N cobre o resto, sem lista. */
const CONECTORES = new Set(['e', 'ou', ',']);
const METADADOS = [
  'pix', 'debito', 'credito', 'cartao', 'dinheiro', 'especie', 'a vista', 'pago a vista', 'r', 'boleto',
  'parcelado', 'parcelada', 'parcelar', 'parcelei', 'parcela', 'parcelas', 'vezes', 'categoria', 'carteira', 'conta',
  'recorrente', 'todo', 'toda', 'todos', 'todas', 'mensalmente', 'hoje', 'ontem', 'anteontem', 'amanha', 'dia',
];

type Titulo = 'Qual cartão?' | 'Cartão e carteira não combinam' | 'Nenhum cartão cadastrado';
type Decisao = { cartao: CreditCard; titulo: null } | { cartao: CreditCard | null; titulo: Titulo };
type Token = { palavra: string; inicio: number };

function semAcento(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function palavras(s: string): string[] {
  return semAcento(s).match(/[\p{L}\d&]+/gu) ?? [];
}

function tamanhoDoPrefixo(nome: string[], trecho: Token[], inicio: number): number {
  let tamanho = 0;
  while (tamanho < nome.length && nome[tamanho] === trecho[inicio + tamanho]?.palavra) tamanho++;
  return tamanho;
}

function comecaCom(nomes: string[][], trecho: Token[], inicio: number): boolean {
  return nomes.some((nome) => nome.length > 0 && tamanhoDoPrefixo(nome, trecho, inicio) === nome.length);
}

/** Testa também a ligação como parte do nome, como nos cartões "Banco ABC" e "Banco do Brasil". */
function iniciosDaReferencia(trecho: Token[], inicio = 0): number[] {
  const inicios = [inicio];
  while (LIGACOES.has(trecho[inicio]?.palavra)) {
    inicio++;
    inicios.push(inicio);
  }
  return inicios;
}

/** Oculta números que fazem parte do nome completo logo após um marcador de cartão. */
export function separarDigitosDoNomeDoCartao(texto: string, cartoes: CreditCard[]) {
  const nomes = cartoes.map(({ name }) => semAcento(name).trim().replace(/\s+/g, ' '))
    .map((nome) => ({
      nome,
      tokens: palavras(nome),
      temDigitosSoltos: /\p{L}/u.test(nome) && /(?:^| )\d+(?: |$)/u.test(nome),
    }))
    .sort((a, b) => a.tokens.length - b.tokens.length);
  if (!nomes.some((cartao) => cartao.temDigitosSoltos)) return null;

  const tokens = [...texto.matchAll(/[\p{L}\p{M}\d&]+|,/gu)]
    .map((m) => ({ palavra: semAcento(m[0]), inicio: m.index, fim: m.index + m[0].length }));
  const digitosDoNome = new Set<number>();
  for (const marcador of texto.matchAll(MARCADOR_CARTAO_DITO)) {
    const fimDoMarcador = marcador.index + marcador[0].length;
    const primeiro = tokens.findIndex((t) => t.inicio >= fimDoMarcador && t.palavra !== ',');
    if (primeiro < 0) continue;
    for (const inicio of iniciosDaReferencia(tokens, primeiro)) {
      for (const { nome, tokens: nomeEmTokens, temDigitosSoltos } of nomes) {
        if (nomeEmTokens.length === 0) continue;
        if (tamanhoDoPrefixo(nomeEmTokens, tokens, inicio) !== nomeEmTokens.length) continue;
        const fimDoNome = inicio + nomeEmTokens.length;
        const fim = tokens[fimDoNome - 1].fim;
        const citado = semAcento(texto.slice(tokens[inicio].inicio, fim)).replace(/\s+/g, ' ');
        const depoisDoNome = texto.slice(fim);
        // "C 250,50" não comprova que os dígitos pertencem ao cartão "C 250".
        if (citado !== nome || /^[.,]\d/u.test(depoisDoNome)) continue;
        if (temDigitosSoltos) {
          for (const t of tokens.slice(inicio, fimDoNome)) {
            if (/^\d+$/u.test(t.palavra)) digitosDoNome.add(t.inicio);
          }
        }
        // A quantia explícita depois de um nome completo delimita a referência.
        if (/^\s+\d+(?:[.,]\d+)*\s*(?:reais?|contos?|pila|paus?|mangos?|centavos?)(?![\p{L}\p{M}\d])/iu.test(depoisDoNome)) break;
      }
    }
  }
  if (digitosDoNome.size === 0) return null;

  // O parser preserva "%". A troca mantém os índices da quantia no texto do cartão.
  const caracteres: string[] = [];
  const paraValor = texto.replace(/%|\d+/g, (trecho, indice: number) => {
    if (trecho !== '%' && !digitosDoNome.has(indice)) return trecho;
    caracteres.push(...trecho);
    return '%'.repeat(trecho.length);
  });
  return {
    texto: paraValor,
    restaurar(normalizado: string): string {
      let indice = 0;
      return normalizado.replace(/%/g, () => caracteres[indice++] ?? '%');
    },
  };
}

type CartaoNormalizado = { cartao: CreditCard; nome: string[]; banco: string[] };

/* Decisão L (28/11): "da", "do" ou "de" no meio, seguido do resto do nome, conta
   como o nome ("C6 da empresa" = "C6 Empresa"). Devolve as palavras do nome
   casadas e os tokens da fala que elas ocupam. */
const LIGACOES_DO_NOME = new Set(['da', 'do', 'de']);
function casarNome(nome: string[], trecho: Token[], inicio: number): { palavras: number; tokens: number } {
  let palavras = 0;
  let tokens = 0;
  while (palavras < nome.length) {
    const palavra = trecho[inicio + tokens]?.palavra;
    if (palavra === nome[palavras]) { palavras++; tokens++; continue; }
    if (palavras > 0 && LIGACOES_DO_NOME.has(palavra) && trecho[inicio + tokens + 1]?.palavra === nome[palavras]) {
      tokens++;
      continue;
    }
    break;
  }
  return { palavras, tokens };
}

/**
 * Casamento mais longo vence; empate pergunta. Decisão F (28/11): no empate, vale o único
 * cartão cujo nome completo é exatamente o que foi dito ("C6" com "C6" e "C6 Empresa").
 */
function casarCartao(trecho: Token[], inicios: number[], cartoes: CartaoNormalizado[]) {
  const fimDaLigacao = inicios[inicios.length - 1];
  let melhor = 0;
  let candidatos = new Map<string, { cartao: CreditCard; fim: number; exato: boolean }>();
  for (const inicio of inicios) {
    for (const { cartao, nome, banco } of cartoes) {
      const casado = casarNome(nome, trecho, inicio);
      const cobreNome = casado.tokens;
      const cobreBanco = tamanhoDoPrefixo(banco, trecho, inicio) === banco.length ? banco.length : 0;
      const tamanho = Math.max(cobreNome, cobreBanco);
      if (inicio + tamanho <= fimDaLigacao || tamanho < melhor) continue;
      if (tamanho > melhor) candidatos = new Map();
      melhor = tamanho;
      const exato = casado.palavras === nome.length && tamanho === cobreNome;
      const anterior = candidatos.get(cartao.id);
      candidatos.set(cartao.id, {
        cartao, fim: Math.max(anterior?.fim ?? 0, inicio + tamanho), exato: exato || !!anterior?.exato,
      });
    }
  }
  const exatos = [...candidatos.values()].filter((c) => c.exato);
  if (candidatos.size > 1 && exatos.length === 1) candidatos = new Map([[exatos[0].cartao.id, exatos[0]]]);
  const fimDoNome = Math.max(0, ...[...candidatos.values()].map((c) => c.fim));
  return { candidatos: new Map([...candidatos].map(([id, c]) => [id, c.cartao])), fimDoNome };
}

const perguntar = { cartao: null, titulo: 'Qual cartão?' } as const;

export function decidirCartaoDaFala({
  texto, valor, cartoesDaCarteira, cartoesDisponiveis, metadados, carteiraDita = false,
}: {
  texto: string;
  valor: { inicio: number; fim: number } | null;
  cartoesDaCarteira: CreditCard[];
  cartoesDisponiveis: CreditCard[];
  metadados: string[];
  /** A fala disse a carteira (e não é só a padrão). */
  carteiraDita?: boolean;
}): Decisao {
  // P3-2 (28/11): sem cartão nenhum cadastrado, R8 vem antes de R4/R5 (não há o que escolher).
  if (cartoesDisponiveis.length === 0) return { cartao: null, titulo: 'Nenhum cartão cadastrado' };
  const cartoes = cartoesDisponiveis.map((cartao) => ({
    cartao, nome: palavras(cartao.name), banco: palavras(cartao.bank ?? ''),
  }));
  const emissores = [...EMISSORES_DE_CARTAO.map(palavras), ...cartoes.flatMap(({ nome, banco }) => [nome, banco])];
  const termosDeMetadados = [...METADADOS, ...metadados].map(palavras);
  const tokens = [...texto.matchAll(/[\p{L}\d&]+|,/gu)]
    .map((m) => ({ palavra: semAcento(m[0]), inicio: m.index }));
  const marcadores = [...texto.matchAll(MARCADOR_CARTAO_DITO)];
  const cobertos = new Set<number>();
  let escolhido: CreditCard | null = null;
  // Decisão E (28/11): "via X" / "no nome de X" com X comum só contradiz se nenhum cartão foi dito.
  let referenciaSemCartao = false;

  for (const [i, marcador] of marcadores.entries()) {
    const fimDoMarcador = marcador.index + marcador[0].length;
    const proximoMarcador = marcadores[i + 1]?.index ?? texto.length;
    const fimDoTrecho = valor && valor.inicio >= fimDoMarcador ? Math.min(proximoMarcador, valor.inicio) : proximoMarcador;
    const trecho = tokens.filter((t) => t.inicio >= fimDoMarcador && t.inicio < fimDoTrecho);
    const primeiro = trecho.findIndex((t) => t.palavra !== ',');
    if (primeiro < 0) continue;

    const inicios = iniciosDaReferencia(trecho, primeiro);
    const { candidatos, fimDoNome } = casarCartao(trecho, inicios, cartoes);
    /* Decisão J (28/11): cartões de mesmo nome em carteiras diferentes; a carteira
       DITA desempata. Sem carteira dita, continua perguntando. */
    if (candidatos.size > 1 && carteiraDita) {
      const nomes = new Set([...candidatos.values()].map((cartao) => palavras(cartao.name).join(' ')));
      const daCarteira = [...candidatos.values()].filter((cartao) => cartoesDaCarteira.some((c) => c.id === cartao.id));
      if (nomes.size === 1 && daCarteira.length === 1) {
        candidatos.clear();
        candidatos.set(daCarteira[0].id, daCarteira[0]);
      }
    }
    if (candidatos.size > 1) return perguntar;
    const candidato = candidatos.values().next().value;
    if (candidato) {
      if (escolhido && escolhido.id !== candidato.id) return perguntar;
      /* Decisão N (28/11, substitui a lista da decisão I): depois do marcador e antes
         do valor, outro cartão cadastrado ou outro emissor dito pergunta, seja qual for
         a palavra no meio ("crédito C6 digo Nubank 50 reais"). Depois do valor vale R5. */
      const proprios = [palavras(candidato.name), palavras(candidato.bank ?? '')].filter((p) => p.length > 0);
      const deOutro = emissores.filter((e) => !proprios.some((p) => e.every((w, k) => p[k] === w)));
      for (let j = fimDoNome; j < trecho.length; j++) {
        const outro = [...casarCartao(trecho, [j], cartoes).candidatos.keys()].some((id) => id !== candidato.id);
        if (outro || comecaCom(deOutro, trecho, j)) return perguntar;
      }
      if (CONECTORES.has(trecho[fimDoNome]?.palavra)) {
        let segundo = fimDoNome;
        while (CONECTORES.has(trecho[segundo]?.palavra)) segundo++;
        const iniciosAlternativa = iniciosDaReferencia(trecho, segundo);
        const alternativa = casarCartao(trecho, iniciosAlternativa, cartoes).candidatos;
        const outroCadastrado = [...alternativa.keys()].some((id) => id !== candidato.id);
        const outroEmissor = alternativa.size === 0 && iniciosAlternativa.some((inicio) =>
          BANCOS.has(trecho[inicio]?.palavra) || comecaCom(emissores, trecho, inicio));
        // Decisão M (28/11): qualquer palavra do nome de outro cartão, não só o começo ("C6 ou ABC").
        const palavraAlternativa = trecho[iniciosAlternativa[iniciosAlternativa.length - 1]]?.palavra;
        const outroPorPalavra = !!palavraAlternativa && !LIGACOES.has(palavraAlternativa) && cartoes.some(
          ({ cartao, nome, banco }) => cartao.id !== candidato.id && [...nome, ...banco].includes(palavraAlternativa));
        if (outroCadastrado || outroEmissor || outroPorPalavra) return perguntar;
      }
      for (const t of trecho.slice(0, fimDoNome)) cobertos.add(t.inicio);
      escolhido = candidato;
      continue;
    }

    const temMetadado = inicios.some((inicio) => /^\d/u.test(trecho[inicio]?.palavra ?? '') ||
      comecaCom(termosDeMetadados, trecho, inicio));
    if (temMetadado) continue;
    if (inicios.some((inicio) => BANCOS.has(trecho[inicio]?.palavra) || comecaCom(emissores, trecho, inicio))) {
      return perguntar;
    }
    const palavra = trecho[inicios[inicios.length - 1]]?.palavra;
    const tipo = semAcento(marcador[1]);
    if (!palavra || tipo === 'credito') continue;
    if (tipo === 'via' || tipo.includes('nome')) referenciaSemCartao = true;
    else return perguntar;
  }
  if (referenciaSemCartao && !escolhido) return perguntar;

  if (valor && tokens.some((token, i) => token.inicio >= valor.fim && !cobertos.has(token.inicio) &&
    comecaCom(emissores, tokens, i))) return perguntar;

  if (escolhido) {
    if (!cartoesDaCarteira.some((cartao) => cartao.id === escolhido.id)) {
      return { cartao: escolhido, titulo: 'Cartão e carteira não combinam' };
    }
    return { cartao: escolhido, titulo: null };
  }
  if (cartoesDaCarteira.length === 0) return { cartao: null, titulo: 'Nenhum cartão cadastrado' };
  if (cartoesDaCarteira.length === 1) return { cartao: cartoesDaCarteira[0], titulo: null };
  return perguntar;
}
