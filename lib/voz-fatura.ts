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

/**
 * Rota de fatura de CARTÃO. "Fatura" sozinha não basta: "fatura da internet",
 * "da escola" ou "da luz" é conta de serviço e segue o fluxo normal de despesa,
 * como antes do patch (P2 do Auditor, 06/12/2026).
 *
 * O DONO da fatura decide antes de qualquer banco no resto da fala (P1 da
 * re-auditoria, 06/12/2026): em "fatura da internet no pix do Nubank" ou "fatura da
 * luz na carteira Nubank", o banco é o meio de pagamento, não o dono. Fica na rota
 * de cartão a fatura cujo dono é cartão, crédito, um cartão cadastrado (nome ou
 * banco) ou um emissor ("fatura do Nubank", "do cartão C6"), a que nomeia só o
 * período ("fatura de novembro", "fatura 11/2026") e a que não diz de quem é
 * ("paguei a fatura no pix").
 */
export function ehPagamentoDeFaturaDeCartao(fala: string, cartoes: Pick<CreditCard, 'name' | 'bank'>[]): boolean {
  if (!mencionaPagamentoDeFatura(fala)) return false;
  const texto = semAcento(fala);
  const depoisDaFatura = texto.match(
    /\bfaturas?\s+(?:(?:atual|passada|anterior|vencida|aberta|fechada)\s+)?d[aoe]s?\s+(?:(?:meu|minha|seu|sua|nosso|nossa)\s+)?(?:mes\s+de\s+)?(.*)$/u);
  if (!depoisDaFatura) return true;
  // A tarefa escreve "cartão" como "no cartão" antes daqui: "fatura do no cartão C6".
  const dono = depoisDaFatura[1].replace(/^n[oa]\s+(?=cart(?:ao|oes)(?![\p{L}\d]))/u, '');
  const primeira = dono.match(/^[\p{L}\d]+/u)?.[0] ?? '';
  const periodo = new Set([...meses.map(semAcento), 'mes', 'semana', 'ano', 'hoje', 'ontem', 'dia']);
  if (!primeira || /^\d/u.test(primeira) || periodo.has(primeira)) return true;
  const comecaCom = (nome?: string | null) => {
    const limpo = semAcento(nome ?? '').trim();
    return !!limpo && new RegExp(`^${limpo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'u').test(dono);
  };
  if (/^(?:cartao|cartoes|credito)(?![\p{L}\d])/u.test(dono) || new RegExp(`^(?:${emissores.source})`, 'u').test(dono)) return true;
  return cartoes.some(({ name, bank }) => comecaCom(name) || comecaCom(bank));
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
  const cartao = matchCardByText(semPeriodo, cartoes);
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
