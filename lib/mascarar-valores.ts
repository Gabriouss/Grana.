/**
 * "Ocultar valores" dentro de texto corrido (a conversa fixa do Granachat).
 *
 * Mesma regra do `PrivacyValue`: o número real não é renderizado, entra uma
 * máscara de largura fixa. Aqui o valor vem no meio da frase, então a troca é
 * no texto. Na dúvida, esconde: o que fica à mostra é só o que comprovadamente
 * não é dinheiro (data, hora, ano, parcela e contagem de itens).
 */
export const MASCARA_VALOR = 'R$0.000,00';

const MESES = 'janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez';
const CONTAVEIS = 'lançamentos?|compras?|boletos?|contas?|parcelas?|cart(?:ão|ões)|cofrinhos?|dias?|semanas?|mes(?:es)?|mês|anos?|vezes|vez|itens|item|faturas?|categorias?|horas?|minutos?';
const EXTENSO = 'uma?|dois|duas|três|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|mil';
const NUMERO = '\\d+(?:[.,]\\d+)*';
const ESCALA = '(?:\\s*(?:mil|milh(?:ão|ões)|bilh(?:ão|ões))(?![a-zà-ú]))?';

const TROCAS = new RegExp(
  [
    /* 1: fica como está. */
    '(' + [
      '\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?x?(?!\\d)',
      '\\d{1,2}(?::\\d{2}|h(?:\\d{2})?)(?![\\da-z])',
      '\\d{1,2}x(?![a-z])',
      `\\d{1,2}º?\\s+(?:de\\s+)?(?:${MESES})(?![a-zà-ú])`,
      `(?:${MESES})(?:\\s+de)?\\s+(?:19|20)\\d{2}(?!\\d|[.,]\\d)`,
      '(?:^|[^a-zà-ú])dia\\s+\\d{1,2}(?!\\d|[.,]\\d)',
      `\\d{1,3}\\s+(?:${CONTAVEIS})(?![a-zà-ú])`,
    ].join('|') + ')',
    /* 2: percentual. */
    `([-−+]?${NUMERO}\\s*%)`,
    /* 3: dinheiro, com ou sem R$, e o que mais tiver algarismo. */
    `[-−+]?\\s?R\\$\\s*[-−+]?${NUMERO}${ESCALA}`,
    `[-−+]?${NUMERO}${ESCALA}(?:\\s*(?:reais|real|contos?|pilas?|centavos?)(?![a-zà-ú]))?`,
    `(?<![a-zà-ú])(?:(?:${EXTENSO})(?:\\s+e)?\\s+)+(?:reais|real|contos?|pilas?|centavos?)(?![a-zà-ú])`,
  ].join('|'),
  'gi'
);

export function mascararValores(texto: string): string {
  return texto.replace(TROCAS, (achado: string, livre?: string, percentual?: string) => {
    if (livre) return achado;
    if (percentual) return '00%';
    /* O espaço antes do R$ é da frase, não do valor. */
    return (/^\s/.test(achado) ? ' ' : '') + MASCARA_VALOR;
  });
}
