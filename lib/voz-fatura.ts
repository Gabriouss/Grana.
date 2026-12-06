import { dataDaFala, type ReferenciaDaFala } from './data-da-fala';
import { matchCardByText } from './heuristics';
import { separarDigitosDoNomeDoCartao } from './voz-cartao';
import { precisaRevisarValorVoz, temMaisDeUmaQuantiaExplicitaVoz, valorDaFalaVoz } from './voz-confiabilidade';
import type { CreditCard } from './types';
import type { FaturaPagaPorVoz, PayloadOperacaoVoz } from './voice-operations';

const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const periodoNumerico = /(?<![\d/])(?:0?[1-9]|1[0-2])\/(20\d{2})(?![\d/])/gu;
const periodoDito = new RegExp(`(?<![\\p{L}\\d])(?:de|do mês de)\\s+(${meses.join('|')})(?:\\s+(?:de\\s+)?(20\\d{2}))?(?![\\p{L}\\d])`, 'giu');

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
      // Um mês sem ano aponta para o fechamento mais recente com esse nome.
      year = periodo[2] ? Number(periodo[2]) : anoDaCaptura - (month >= mesDaCaptura ? 1 : 0);
    }
  } else if (/\b(?:mês|mes|passada|próxima|proxima|anterior|atual|vencida)\b/iu.test(texto)) {
    return null;
  }

  const semPeriodo = periodo ? texto.replace(periodo[0], ' ') : texto;
  const cartao = matchCardByText(semPeriodo, cartoes);
  if (!cartao) return null;
  const data = dataDaFala(semPeriodo, referencia);
  if (data.revisao || data.data > referencia.referencia) return null;

  // O nome digitado de um cartão pode conter números. Exige uma marca de moeda
  // independente do cartão antes de mandar uma quantia financeira.
  const comMarcador = data.textoSemData.replace(/\bfaturas?\s+(?:do|da|de)\s+/iu, 'cartão ');
  const semCartao = separarDigitosDoNomeDoCartao(comMarcador, cartoes)?.texto ?? comMarcador;
  if (!/r\$\s*\d|\b(?:reais?|pila|contos?)\b/iu.test(semCartao) ||
      precisaRevisarValorVoz(semCartao) || temMaisDeUmaQuantiaExplicitaVoz(semCartao)) return null;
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
