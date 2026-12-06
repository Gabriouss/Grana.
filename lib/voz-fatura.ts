import { dataDaFala, type ReferenciaDaFala } from './data-da-fala';
import { normalizarTexto } from './heuristics';
import { separarDigitosDoNomeDoCartao } from './voz-cartao';
import { precisaRevisarValorVoz, temMaisDeUmaQuantiaExplicitaVoz, valorDaFalaVoz } from './voz-confiabilidade';
import type { CreditCard } from './types';
import type { FaturaPagaPorVoz, PayloadOperacaoVoz } from './voice-operations';

const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const periodoNumerico = /(?<![\d/])(?:0?[1-9]|1[0-2])\/(20\d{2})(?![\d/])/gu;
/* O complemento do ano faz parte do período: "de novembro do ano passado" não
   pode virar o novembro mais recente (P1 do Auditor, 06/12/2026). */
const periodoDito = new RegExp(`(?<![\\p{L}\\d])(?:de|do mês de)\\s+(${meses.join('|')})` +
  `(?:\\s+(?:de\\s+)?(20\\d{2})|\\s+(?:d[oe]\\s+)?(ano\\s+passado|ano\\s+retrasado|ano\\s+atual|(?:d?est|d?ess)[ea]\\s+ano))?(?![\\p{L}\\d])`, 'giu');
const deslocamentoDoAno: Record<string, number> = { passado: 1, retrasado: 2 };
/* Quantia de saldo que ainda falta não é valor pago (P1 do Auditor, 06/12/2026). */
const saldoRestante = /\b(?:falt(?:a|am|ou|aram|ando)|rest(?:a|am|ou|aram|ando)|sobr(?:a|am|ou|aram|ando)|devendo|ainda\s+devo)\b/u;
/* Emissores comuns: "fatura do Nubank" sem o cartão cadastrado continua sendo de cartão (conferir). */
const emissores = /\b(?:nubank|nu|itau|bradesco|santander|inter|c6|caixa|bb|banco|btg|xp|picpay|neon|next|pan|original|sicredi|sicoob|porto|mercado\s+pago|will|visa|master(?:card)?|elo|amex|hipercard)\b/u;
const pagamentoDeFatura = /\b(?:pag(?:uei|amento|ando|ar|o|a)|quit(?:ei|acao|ar|ada|ado)|abati)\b/u;

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** A fala diz "fatura" e um verbo de pagamento. Decide só se vale buscar os cartões. */
export function mencionaPagamentoDeFatura(fala: string): boolean {
  const texto = semAcento(fala);
  return /\bfaturas?\b/u.test(texto) && pagamentoDeFatura.test(texto);
}

/*
 * DONO DA FATURA E CARTÃO (4ª reprovação na mesma área, 06/12/2026).
 *
 * Estratégia: errar para o lado da conferência. A baixa automática só acontece
 * quando não há dúvida nenhuma (`cartaoInequivocoDaFatura`):
 *   1. o dono aponta para EXATAMENTE UM cartão cadastrado, pelo nome normalizado
 *      exato (acento e caixa ignorados, hífen preservado), lido no começo do dono;
 *      nomes que colidem depois da normalização são ambíguos;
 *   2. nenhum outro banco, emissor ou cartão aparece no resto da fala, salvo
 *      marcado como meio de pagamento ("no pix do Nubank", "pelo C6", "na carteira
 *      Inter");
 *   3. cartão com nome de período ou adjetivo ("Novembro", "Atrasada") citado na
 *      fala bloqueia a baixa;
 *   4. o dono é lido no texto já sem o período (`separarPeriodos`, a mesma função
 *      que dá o ciclo), e lido na fala ORIGINAL, antes de a tarefa reescrever
 *      "cartão" como "no cartão".
 * Qualquer outro caso vai para conferência sem gravar.
 */
/* Palavras que encerram a procura do dono: daqui em diante a fala diz COMO pagou.
   A lista só encerra a procura; ela nunca escolhe cartão. Uma palavra fora dela é
   pulada como qualificador, e o dono ainda precisa casar um cartão pelo nome exato. */
const MEIO_DE_PAGAMENTO = new Set(['no', 'na', 'nos', 'nas', 'pelo', 'pela', 'pelos', 'pelas', 'via', 'com', 'pra', 'pro',
  'para', 'usando', 'em', 'por', 'atraves', 'transferindo', 'pagando', 'pago', 'paga']);
/* Dono que na verdade é o meio ("fatura através do pix do Nubank"): sem dono. */
const NOMES_DE_MEIO = new Set(['pix', 'app', 'aplicativo', 'conta', 'carteira', 'transferencia', 'ted', 'doc', 'boleto', 'dinheiro', 'debito', 'saldo']);
const POSSESSIVOS = new Set(['meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'seus', 'suas', 'nosso', 'nossa', 'nossos', 'nossas']);
const PERIODOS = new Set([...meses.map(semAcento), 'mes', 'meses', 'semana', 'ano', 'anos', 'dia', 'dias', 'hoje', 'ontem']);
const ADJETIVOS_DA_FATURA = new Set(['atrasada', 'atrasado', 'vencida', 'vencido', 'aberta', 'aberto', 'fechada', 'fechado',
  'atual', 'passada', 'passado', 'anterior', 'proxima', 'proximo', 'ultima', 'ultimo', 'retrasada', 'parcial']);
const PROPRIOS_DO_CARTAO = /^(?:cartao|cartoes|credito)$/u;
const PALAVRA = /[\p{L}\d]+(?:[-/][\p{L}\d]+)*|[,.;:!?]/gu;
const emissoresNaFala = new RegExp(emissores.source, 'gu');
/* O que vem logo antes de um banco para marcá-lo como meio de pagamento. */
const MARCA_DE_MEIO = /(?:\b(?:pix|app|aplicativo|conta|carteira|transferencia|ted|debito)(?:\s+(?:d[oa]s?|de))?|\b(?:pelo|pela|via)(?:\s+(?:o|a))?)\s+$/u;

function nomeNormalizado(nome?: string | null): string {
  return semAcento(nome ?? '').replace(/\s+/gu, ' ').trim();
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Todos os períodos da fala e o texto sem eles. Única fonte do ciclo E do dono. */
export function separarPeriodos(fala: string): { periodos: RegExpMatchArray[]; semPeriodo: string } {
  const texto = fala.normalize('NFC');
  const periodos = [...texto.matchAll(periodoNumerico), ...texto.matchAll(periodoDito)]
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  let semPeriodo = texto;
  for (const periodo of periodos) semPeriodo = semPeriodo.replace(periodo[0], ' '.repeat(periodo[0].length));
  return { periodos, semPeriodo };
}

export type DonoDaFatura =
  /** Conta de serviço (internet, luz, escola): fluxo normal de despesa. */
  | { tipo: 'servico' }
  /** Fatura de cartão. `cartao` só com nome exato e único no começo do dono; senão, conferência. */
  | { tipo: 'cartao'; cartao: CreditCard | null; inicio?: number; fim?: number; texto: string };

/** Cartão cujo nome normalizado começa exatamente em `posicao`; 'ambiguo' se dois casam. */
function cartaoNaPosicao(texto: string, posicao: number, cartoes: CreditCard[]): { cartao: CreditCard; fim: number } | 'ambiguo' | null {
  const casam = cartoes
    .map((cartao) => ({ cartao, nome: nomeNormalizado(cartao.name) }))
    .filter(({ nome }) => !!nome && texto.startsWith(nome, posicao) && !/[\p{L}\d-]/u.test(texto[posicao + nome.length] ?? ''));
  if (!casam.length) return null;
  const maior = Math.max(...casam.map(({ nome }) => nome.length));
  const melhores = casam.filter(({ nome }) => nome.length === maior);
  return melhores.length === 1 ? { cartao: melhores[0].cartao, fim: posicao + maior } : 'ambiguo';
}

/**
 * Quem é o dono da fatura. Percorre as palavras depois de "fatura" no texto sem
 * período, pulando pontuação e qualificadores ("atrasada", "em aberto"). O dono é
 * o primeiro "do/da/de X" que não é período, ou um cartão dito sem preposição
 * ("fatura Nubank", "fatura cartão C6"). A procura termina no meio de pagamento.
 */
export function lerDonoDaFatura(fala: string, cartoes: CreditCard[]): DonoDaFatura {
  const texto = semAcento(separarPeriodos(fala).semPeriodo);
  const semDono: DonoDaFatura = { tipo: 'cartao', cartao: null, texto };
  const inicio = /\bfaturas?\b/u.exec(texto);
  if (!inicio) return semDono;
  const palavras = [...texto.slice(inicio.index + inicio[0].length).matchAll(PALAVRA)]
    .map((m) => ({ p: m[0], i: inicio.index + inicio[0].length + (m.index ?? 0) }));
  const pontuacao = (p: string) => /^[,.;:!?]$/u.test(p);

  const classificar = (k: number): DonoDaFatura => {
    while (k < palavras.length && (POSSESSIVOS.has(palavras[k].p) || pontuacao(palavras[k].p))) k++;
    let marcouCartao = false;
    if (k < palavras.length && PROPRIOS_DO_CARTAO.test(palavras[k].p)) {
      marcouCartao = true;
      k++;
      if (palavras[k]?.p === 'de' && palavras[k + 1]?.p === 'credito') k += 2;
    }
    if (k >= palavras.length) return semDono;
    const { p, i } = palavras[k];
    const achado = cartaoNaPosicao(texto, i, cartoes);
    if (achado === 'ambiguo') return semDono;
    if (achado) return { tipo: 'cartao', cartao: achado.cartao, inicio: i, fim: achado.fim, texto };
    if (marcouCartao || NOMES_DE_MEIO.has(p) || MEIO_DE_PAGAMENTO.has(p)) return semDono;
    if (new RegExp(`^(?:${emissores.source})`, 'u').test(texto.slice(i))) return semDono;
    return { tipo: 'servico' };
  };

  for (let k = 0; k < palavras.length; k++) {
    const { p, i } = palavras[k];
    if (pontuacao(p)) continue;
    // "em atraso" e "em aberto" qualificam a fatura; não são meio de pagamento.
    if (p === 'em' && /^(?:atraso|aberto)$/u.test(palavras[k + 1]?.p ?? '')) { k++; continue; }
    if (MEIO_DE_PAGAMENTO.has(p)) return semDono;
    // Cartão dito sem preposição: "fatura Nubank", "fatura cartão C6".
    if (PROPRIOS_DO_CARTAO.test(p) || cartaoNaPosicao(texto, i, cartoes)) return classificar(k);
    if (!/^d[aoe]s?$/u.test(p)) continue; // qualificador ou número: pula
    let j = k + 1;
    while (j < palavras.length && (POSSESSIVOS.has(palavras[j].p) || pontuacao(palavras[j].p))) j++;
    if (j >= palavras.length) return semDono;
    // "do mês passado", "de 5": período que sobrou fora da regex; segue lendo.
    if (PERIODOS.has(palavras[j].p) || /^\d/u.test(palavras[j].p)) { k = j; continue; }
    return classificar(j);
  }
  return semDono;
}

/**
 * O cartão a baixar, só quando não há dúvida (regras 1 a 3 acima). `null` manda
 * a fala para conferência sem gravar.
 */
export function cartaoInequivocoDaFatura(fala: string, cartoes: CreditCard[]): CreditCard | null {
  const dono = lerDonoDaFatura(fala, cartoes);
  if (dono.tipo !== 'cartao' || !dono.cartao || dono.inicio === undefined || dono.fim === undefined) return null;
  const escolhido = dono.cartao;
  const nomeDoDono = nomeNormalizado(escolhido.name);
  // 1. Nome que colide com outro cartão depois da normalização é ambíguo.
  if (cartoes.filter((c) => nomeNormalizado(c.name) === nomeDoDono).length !== 1) return null;
  // 3. Cartão com nome de período ou adjetivo citado em qualquer parte da fala.
  const falaInteira = semAcento(fala.normalize('NFC'));
  for (const cartao of cartoes) {
    const nome = nomeNormalizado(cartao.name);
    if ((PERIODOS.has(nome) || ADJETIVOS_DA_FATURA.has(nome)) &&
        new RegExp(`(?<![\\p{L}\\d-])${escapar(nome)}(?![\\p{L}\\d-])`, 'u').test(falaInteira)) return null;
  }
  // 2. Outro banco, emissor ou cartão fora do dono precisa estar marcado como meio de pagamento.
  const { texto } = dono;
  const resto = texto.slice(0, dono.inicio) + ' '.repeat(dono.fim - dono.inicio) + texto.slice(dono.fim);
  const proprios = new Set([nomeDoDono, nomeNormalizado(escolhido.bank)].filter(Boolean));
  const outros = new Set<string>();
  for (const cartao of cartoes) for (const nome of [cartao.name, cartao.bank]) {
    const limpo = nomeNormalizado(nome);
    if (limpo && !proprios.has(limpo)) outros.add(limpo);
  }
  const mencoes: { inicio: number }[] = [];
  for (const nome of outros) {
    for (const m of resto.matchAll(new RegExp(`(?<![\\p{L}\\d-])${escapar(nome)}(?![\\p{L}\\d-])`, 'gu'))) mencoes.push({ inicio: m.index ?? 0 });
  }
  for (const m of resto.matchAll(emissoresNaFala)) {
    if (!proprios.has(m[0]) && !nomeDoDono.split(/[\s-]+/u).includes(m[0])) mencoes.push({ inicio: m.index ?? 0 });
  }
  if (mencoes.some(({ inicio }) => !MARCA_DE_MEIO.test(resto.slice(0, inicio)))) return null;
  return escolhido;
}

/**
 * Rota de fatura de CARTÃO. "Fatura" sozinha não basta: "fatura da internet",
 * "da escola" ou "da luz" é conta de serviço e segue o fluxo normal de despesa
 * (P2 do Auditor). Quem decide é o dono, lido por `lerDonoDaFatura`.
 */
export function ehPagamentoDeFaturaDeCartao(fala: string, cartoes: CreditCard[]): boolean {
  return mencionaPagamentoDeFatura(fala) && lerDonoDaFatura(fala, cartoes).tipo === 'cartao';
}

/** Quantias soltas que sobraram depois de tirar data, período e dígitos do nome do cartão. */
function quantiasNaFala(texto: string): number {
  return normalizarTexto(texto).match(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)*(?![\p{L}\d])/gu)?.length ?? 0;
}

export function interpretarPagamentoDaFatura(
  fala: string,
  cartoes: CreditCard[],
  carteiraId: string,
  referencia: ReferenciaDaFala,
  /** A fala como foi transcrita, antes de a tarefa reescrever "cartão" e limpar a carteira. */
  falaOriginal: string = fala,
): Extract<PayloadOperacaoVoz, { kind: 'invoice_payment' }> | null {
  const texto = fala.normalize('NFC');
  if (!/^(?:já\s+|eu\s+|eu já\s+)?(?:paguei|quitei|abati)\b/iu.test(texto.trim()) ||
      /\?|\b(?:não|nao|ou|talvez|acho|corrigindo|quer dizer|digo)\b/iu.test(texto)) return null;

  // Ciclo e dono saem da mesma separação de período (`separarPeriodos`, regra 4).
  const { periodos } = separarPeriodos(texto);
  if (periodos.length > 1 || separarPeriodos(falaOriginal).periodos.length !== periodos.length) return null;
  const periodo = periodos[0];
  let year: number | undefined;
  let month: number | undefined;
  if (periodo) {
    // "dia 5 de dezembro" é ambíguo aqui: pode ser o dia do pagamento.
    if (/(?:\bdia\s+)?\d{1,2}\s*$/iu.test(texto.slice(0, periodo.index))) return null;
    const numerico = /^\d/.test(periodo[0]);
    if (numerico) {
      year = Number(periodo[1]);
      month = Number(periodo[0].split('/')[0]) - 1;
    } else {
      const [anoDaCaptura, mesDaCaptura] = referencia.referencia.split('-').map(Number);
      month = meses.indexOf(periodo[1].toLowerCase());
      if (periodo[2]) year = Number(periodo[2]);
      else if (periodo[3]) {
        // "do ano passado" / "retrasado" recuam; "deste ano" / "ano atual" ficam no ano da captura.
        const relativo = semAcento(periodo[3]).replace(/^ano\s+/u, '');
        year = anoDaCaptura - (deslocamentoDoAno[relativo] ?? 0);
      } else {
        // Um mês sem ano aponta para o fechamento mais recente com esse nome.
        year = anoDaCaptura - (month >= mesDaCaptura ? 1 : 0);
      }
    }
  } else if (/\b(?:mês|mes|passada|próxima|proxima|anterior|atual|vencida)\b/iu.test(texto)) {
    return null;
  }

  const semPeriodo = periodo ? texto.replace(periodo[0], ' ') : texto;
  // Ano dito fora do período ("ano passado paguei...") não tem ciclo seguro: revisão.
  if (/\banos?\b/iu.test(semPeriodo)) return null;
  if (saldoRestante.test(semAcento(semPeriodo))) return null;
  // Baixa automática só com um cartão inequívoco no dono; senão, conferência (regras 1 a 4).
  const cartao = cartaoInequivocoDaFatura(falaOriginal, cartoes);
  if (!cartao) return null;
  const data = dataDaFala(semPeriodo, referencia);
  if (data.revisao || data.data > referencia.referencia) return null;

  // O nome digitado de um cartão pode conter números. Exige uma marca de moeda
  // independente do cartão antes de mandar uma quantia financeira.
  const comMarcador = data.textoSemData.replace(/\bfaturas?\s+(?:do|da|de)\s+/iu, 'cartão ');
  const semCartao = separarDigitosDoNomeDoCartao(comMarcador, cartoes)?.texto ?? comMarcador;
  if (!/r\$\s*\d|\b(?:reais?|pila|contos?)\b/iu.test(semCartao) ||
      precisaRevisarValorVoz(semCartao) || temMaisDeUmaQuantiaExplicitaVoz(semCartao) ||
      quantiasNaFala(semCartao) > 1) return null;
  const amount = valorDaFalaVoz(semCartao);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  return {
    kind: 'invoice_payment',
    description: `Pagamento da fatura ${cartao.name}`,
    category: 'Cartão de crédito',
    color: cartoes.find((item) => item.id === cartao.id)?.color ?? '#555555',
    card_id: cartao.id,
    wallet_id: carteiraId,
    amount,
    occurred_on: data.data,
    ...(year === undefined ? {} : { year, month }),
  };
}

export function textoDoPagamentoDaFatura(fatura?: FaturaPagaPorVoz): string {
  if (!fatura) return 'Registro de pagamento no cartão.';
  const ciclo = `${String(fatura.month + 1).padStart(2, '0')}/${fatura.year}`;
  const saldo = fatura.balance.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return fatura.balance > 0 ? `Fatura ${ciclo} · restam R$ ${saldo}` : `Fatura ${ciclo} quitada`;
}
