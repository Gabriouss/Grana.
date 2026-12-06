import { dataDaFala, type ReferenciaDaFala } from './data-da-fala';
import { matchCardByText, normalizarTexto } from './heuristics';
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

/* Palavras que encerram a procura do dono: daqui em diante a fala diz COMO pagou
   ("no pix do Nubank", "pelo Nubank", "na carteira Inter", "via C6"), nunca de quem
   é a fatura. Pontuação também encerra. */
const MEIO_DE_PAGAMENTO = new Set(['no', 'na', 'nos', 'nas', 'pelo', 'pela', 'pelos', 'pelas', 'via', 'com', 'pra', 'pro', 'para', 'usando', 'em']);
const POSSESSIVOS = new Set(['meu', 'minha', 'meus', 'minhas', 'seu', 'sua', 'seus', 'suas', 'nosso', 'nossa', 'nossos', 'nossas']);
const PERIODOS = new Set([...meses.map(semAcento), 'mes', 'meses', 'semana', 'ano', 'anos', 'dia', 'dias', 'hoje', 'ontem']);
const PROPRIOS_DO_CARTAO = /^(?:cartao|cartoes|credito)$/u;
const emissorNoInicio = new RegExp(`^(?:${emissores.source})`, 'u');

export type DonoDaFatura =
  /** Conta de serviço (internet, luz, escola): fluxo normal de despesa. */
  | { tipo: 'servico'; trecho: string }
  /** Fatura de cartão. `cartao` só sai do trecho do dono; sem ele, conferência. */
  | { tipo: 'cartao'; trecho: string | null; cartao: CreditCard | null };

/**
 * Quem é o dono da fatura, lido só no trecho logo depois de "fatura" (P1 da
 * re-auditoria de 8534a094, 06/12/2026: terceira reprovação na mesma área, então
 * a regra é única e sem lista fechada).
 *
 * Percorre as palavras depois de "fatura" e pula o que não é dono (adjetivo,
 * número, período), qualquer que seja: "atrasada", "vencida", "de novembro",
 * "do mês passado", "dia 5 de dezembro", "11/2026". O primeiro "do/da/de X" que não
 * é período dá o dono. A procura termina no meio de pagamento ("no", "pelo", "na
 * carteira", "via"...) ou na pontuação. Nada depois disso escolhe o cartão: em
 * "fatura do Inter no pix do Nubank" o Nubank é como pagou, não de quem é.
 *
 * - Dono cartão/crédito, emissor ou cartão cadastrado: fatura de cartão. O cartão
 *   sai só do trecho do dono; emissor sem cartão cadastrado, "do cartão" sem nome
 *   ou dois cartões no trecho dão `cartao: null` (conferência, nada gravado).
 * - Qualquer outro dono (internet, luz, escola, Porto... só se não for emissor):
 *   serviço, fluxo normal de despesa, como na base 9e6b7af9.
 * - Sem dono dito ("paguei a fatura no pix"): fatura de cartão sem cartão
 *   (conferência).
 */
export function lerDonoDaFatura(fala: string, cartoes: CreditCard[]): DonoDaFatura {
  const texto = semAcento(fala)
    // A tarefa escreve "cartão" como "no cartão" antes daqui ("fatura do no cartão C6").
    .replace(/(^|[^\p{L}\d])n[oa]\s+(?=cart(?:ao|oes)(?![\p{L}\d]))/gu, '$1');
  const inicio = /\bfaturas?\b/u.exec(texto);
  const semDono: DonoDaFatura = { tipo: 'cartao', trecho: null, cartao: null };
  if (!inicio) return semDono;
  const palavras = texto.slice(inicio.index + inicio[0].length).match(/[\p{L}\d]+(?:\/[\p{L}\d]+)*|[,.;:!?]/gu) ?? [];
  const parada = (palavra: string) => /^[,.;:!?]$/u.test(palavra) || MEIO_DE_PAGAMENTO.has(palavra);
  const ehPeriodo = (palavra: string) => PERIODOS.has(palavra) || /^\d/u.test(palavra);

  const classificar = (de: number): DonoDaFatura => {
    let fim = de;
    while (fim < palavras.length && !parada(palavras[fim])) fim++;
    const trecho = palavras.slice(de, fim).join(' ');
    const primeira = palavras[de];
    const comecaCom = (nome?: string | null) => {
      const limpo = semAcento(nome ?? '').trim();
      return !!limpo && new RegExp(`^${limpo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'u').test(trecho);
    };
    const deCartao = PROPRIOS_DO_CARTAO.test(primeira) || emissorNoInicio.test(trecho) ||
      cartoes.some(({ name, bank }) => comecaCom(name) || comecaCom(bank));
    if (!deCartao) return { tipo: 'servico', trecho };
    return { tipo: 'cartao', trecho, cartao: (matchCardByText(trecho, cartoes) as CreditCard | null) ?? null };
  };

  for (let i = 0; i < palavras.length; i++) {
    const palavra = palavras[i];
    // "em atraso" e "em aberto" qualificam a fatura; não são meio de pagamento.
    if (palavra === 'em' && /^(?:atraso|aberto)$/u.test(palavras[i + 1] ?? '')) { i++; continue; }
    if (parada(palavra)) return semDono;
    // "fatura cartão C6" sem preposição também nomeia o dono.
    if (PROPRIOS_DO_CARTAO.test(palavra)) return classificar(i);
    if (!/^d[aoe]s?$/u.test(palavra)) continue; // adjetivo, número ou parte de período: pula
    let j = i + 1;
    while (j < palavras.length && POSSESSIVOS.has(palavras[j])) j++;
    if (j >= palavras.length || parada(palavras[j])) return semDono;
    if (ehPeriodo(palavras[j])) { i = j; continue; } // "de novembro", "do mês", "de 11/2026": segue lendo
    return classificar(j);
  }
  return semDono;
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
): Extract<PayloadOperacaoVoz, { kind: 'invoice_payment' }> | null {
  const texto = fala.normalize('NFC');
  if (!/^(?:já\s+|eu\s+|eu já\s+)?(?:paguei|quitei|abati)\b/iu.test(texto.trim()) ||
      /\?|\b(?:não|nao|ou|talvez|acho|corrigindo|quer dizer|digo)\b/iu.test(texto)) return null;

  const periodos = [...texto.matchAll(periodoNumerico), ...texto.matchAll(periodoDito)];
  if (periodos.length > 1) return null;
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
  // O cartão sai só do trecho do dono, nunca do meio de pagamento (P1 da re-auditoria).
  const dono = lerDonoDaFatura(texto, cartoes);
  const cartao = dono.tipo === 'cartao' ? dono.cartao : null;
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
