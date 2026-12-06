import {
  CATEGORIES,
  CATEGORY_KEYWORDS,
  NUMERO_POR_EXTENSO,
  descricaoDoLancamento,
  guessAmountFromText,
  guessCategoryFromText,
  guessTypeFromText,
  mencionaCategoria,
  normalizarTexto,
  semNomeDaCategoria,
} from './heuristics';

/**
 * Recusa transcrições típicas de silêncio antes que qualquer heurística
 * financeira possa transformá-las em lançamento. Provedores de fala às vezes
 * devolvem legenda, chamada de site ou encerramento de vídeo quando só houve
 * ruído; sem esta barreira, um ano ou outro número incidental virava valor.
 */
export function transcricaoPareceLancamentoVoz(texto: string): boolean {
  return transcricaoServeParaRevisaoVoz(texto) && valorDaFalaVoz(texto) > 0;
}

export function transcricaoServeParaRevisaoVoz(texto: string): boolean {
  const original = texto.trim();
  if (!original) return false;
  // O reconhecedor do aparelho também pode devolver o prompt do servidor.
  const chave = semAcento(original).replace(/[^a-z0-9]+/g, ' ').trim();
  const prompt = 'comando de voz em portugues do brasil sobre um lancamento financeiro pessoal gasto receita boleto ou compra';
  if (chave.length >= 25 && prompt.includes(chave)) return false;
  const t = normalizarTexto(original);
  if (/\b(?:https?:\/\/|www\.|\w+\.(?:com|com\.br|net|org|io))\b/i.test(original)) return false;
  if (/\b(?:obrigad[oa]\s+por\s+assistir|inscreva-se|legendas?\s+(?:pela|por)|acesse\s+o\s+site|todos\s+os\s+direitos\s+reservados)\b/i.test(t)) return false;
  const palavras = t.match(/[\p{L}\p{N}]+/gu) ?? [];
  /* Fora de contexto em qualquer tamanho ("Obrigado.", "Tchau."): alucinação de silêncio, como em 9efd55f1. */
  return palavras.length > 0 && !transcricaoForaDeContexto(original);
}

/**
 * A value and payment method alone do not identify a transaction name. The
 * local recognizer may keep `R$ 53,54` but lose the purchase's first word;
 * `descricaoDoLancamento` then fills the gap with "Pagamento" or leaves only
 * a card identifier such as "C6". Ask the server while still in the local
 * stage, and require review if no better transcript arrives. This protects
 * incomplete transcripts without claiming a specific ASR lost a word.
 *
 * This does not reject "credito" in valid names such as "Recarga de credito"
 * and "Credito do celular", or "Pagamento de internet". It only rejects an
 * empty/generic name or a name made solely of payment/card metadata.
 */
const NUMERAL_DE_PARCELAS = String.raw`(?:\d+|duas|dois|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)`;
/* Parcelamento é forma de pagamento, nunca descrição: "parcelado em 3 vezes", "em 4x", "em três vezes"
   (achado D do Lynx e P3-1 do T7, 27/11). */
const PARCELAMENTO_NA_FALA = new RegExp(
  String.raw`(?<![\p{L}\d])(?:(?:parcelad[oa]s?|parcelei|parcelar)(?:\s+(?:em|de))?(?:\s+${NUMERAL_DE_PARCELAS}\s*(?:x|vezes|parcelas?))?` +
  String.raw`|(?:(?:em|de)\s+)?${NUMERAL_DE_PARCELAS}\s*(?:x|vezes|parcelas?))(?![\p{L}\d])`,
  'giu',
);

export function textoVozSemDicaDeCategoria(texto: string): string {
  return texto.replace(/(?:,\s*|\s+)\bcategoria\b.*$/iu, '').replace(PARCELAMENTO_NA_FALA, ' ')
    .replace(/\s{2,}/g, ' ').trim();
}

/** Palavras da fala que não descrevem o lançamento: com nome gerado genérico, só sobra valor e metadado. */
const PALAVRAS_SEM_DESCRICAO = [
  'reais', 'real', 'r', 'rs', 'centavos', 'centavo', 'pila', 'pilas', 'conto', 'contos',
  'o', 'a', 'e', 'os', 'as', 'um', 'uma', 'pelo', 'pela', 'pra', 'para', 'por', 'ao', 'aos',
  'paguei', 'pagar', 'pago', 'paga', 'gastei', 'gasto', 'gastos', 'comprei', 'compra', 'compras',
  'recebi', 'recebido', 'recebida', 'ganhei', 'entrada', 'saida', 'transferi', 'mandei', 'fiz',
  'outros', 'outro', 'outras', 'outra', 'coisa', 'coisas', 'boleto', 'conta', 'carteira',
  'hoje', 'ontem', 'anteontem', 'amanha', 'dia', 'vence', 'vencendo', 'vencimento',
  /* Numeral por extenso é valor, não descrição. */
  'zero', 'um', 'dois', 'duas', 'tres', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze',
  'treze', 'catorze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove', 'vinte', 'trinta',
  'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa', 'cem', 'cento', 'duzentos', 'trezentos',
  'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos', 'mil', 'meio', 'meia',
];

export function transcricaoTemNomeInformativo(
  texto: string,
  descricao?: string,
  categoria?: string,
): boolean {
  // Antes de consultar as referências, uma categoria padrão dita já pode nomear a fala.
  const acaoDita = /\b(?:comprei|paguei|gastei|recebi|ganhei|vendi|entrou|lan[cç]a|anota|registra|boleto)\b/iu.test(texto);
  if (descricao === undefined && categoria === undefined && acaoDita) {
    if (CATEGORIES.some((c) => c.name !== 'Outros' && mencionaCategoria(texto, c.name))) return true;
  }
  const categoriaDaFala = categoria ?? guessCategoryFromText(texto).name;
  const textoSemDica = textoVozSemDicaDeCategoria(texto);
  const descricaoDaFala = (descricao ? textoVozSemDicaDeCategoria(descricao) : null) ?? semNomeDaCategoria(
    descricaoDoLancamento(textoSemDica, guessTypeFromText(textoSemDica)),
    categoriaDaFala,
  );
  const nome = normalizarTexto(semNomeDaCategoria(descricaoDaFala, categoriaDaFala))
    .replace(/\b,?\s*categoria\b.*$/iu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  if (!nome) return false;
  /* Nome gerado genérico ("Pagamento"...) só vale se a própria fala disser algo além de valor, forma de
     pagamento, cartão e a dica de categoria: "paguei o boleto da internet 18,99 no pix" grava como em
     9efd55f1; "145 reais categoria Outros" vai à revisão (cb6dcf38). */
  const nomeGenerico = /^(?:pagamento|pix recebido|lan[çc]amento por voz)$/iu.test(nome);

  const genericos = new Set(['pix', 'credito', 'debito', 'cartao', 'categoria', 'dinheiro', 'compra']);
  if (genericos.has(nome)) return false;

  /* The local stage has no card catalog. A reference immediately following a
     payment marker cannot become the name when it is all that remains. */
  const referencias = new Set<string>();
  const t = normalizarTexto(texto);
  const padraoCartao = /\b(?:(no|na|em|via)\s+)?(cart[aã]o(?:\s+de\s+cr[eé]dito)?|cr[eé]dito|d[eé]bito)\s+(?:(do|da|de)\s+)?([\p{L}\d][\p{L}\d.-]{0,20})/giu;
  for (const correspondencia of t.matchAll(padraoCartao)) {
    const referencia = correspondencia[4].replace(/[.,]+$/g, '');
    const chave = normalizarTexto(referencia);
    if (!chave || /^(?:r|rs|real|reais|do|da|de|celular|categoria)$/u.test(chave)) continue;
    if (/\d/u.test(chave) && !/[\p{L}]/u.test(chave)) continue;
    if (guessCategoryFromText(chave).name !== 'Outros') continue;
    const marcador = correspondencia[2];
    const ligacaoExplicita = !!correspondencia[1] || !!correspondencia[3] || /^cart[aã]o/iu.test(marcador);
    if (!ligacaoExplicita && !/\d/u.test(chave)) continue;
    referencias.add(chave);
  }
  const tokens = nome.split(/\s+/);
  const metadados = new Set([
    'pagamento', 'pix', 'recebido', 'credito', 'debito', 'cartao', 'dinheiro',
    'no', 'na', 'em', 'via', 'do', 'da', 'de', 'dos', 'das', 'com',
    ...referencias,
  ]);
  /* Verbo de lançamento, "outros", "coisa", "boleto", data, carteira e gíria de valor não dizem o que foi:
     "paguei R$ 959,01 no pix outros" (nome "Outros") e "boleto de coisa 572 outros" pedem a descrição
     (ordem A de 24/11). */
  const vazias = new Set([...metadados, ...PALAVRAS_SEM_DESCRICAO].map((p) => p.toLowerCase()));
  const soMetadado = nome.replace(/\bcarteira\s+[\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).every((token) => /^\d/u.test(token) || vazias.has(semAcento(token)));
  if (nomeGenerico || soMetadado) {
    const soDescricao = semNomeDaCategoria(textoSemDica, categoriaDaFala);
    return normalizarTexto(soDescricao).replace(/\bcarteira\s+[\p{L}\p{N}]+/gu, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/)
      .some((palavra) => palavra && !/^\d/u.test(palavra) && !vazias.has(semAcento(palavra)));
  }
  return tokens.some((token) => !metadados.has(token));
}

/**
 * O texto não tem relação com dinheiro: nenhum valor, nenhuma categoria que não
 * seja a de reserva ("Outros") e nenhuma palavra de lançamento. Frase assim já
 * apareceu no widget ("Acompanhe o processo de produção de um produto de
 * qualidade", 02/10/2026; origem não provada). Texto assim não pode
 * aparecer num recibo como "Ouvi: ...": a pessoa leria uma frase que ela nunca
 * disse. "mercado" (sem valor) NÃO entra aqui: tem categoria, e mostrar o que
 * foi ouvido ajuda a completar o lançamento à mão.
 */
const semAcento = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let palavrasDeOutros: string[] | undefined;
function falaCitaPalavraDeOutros(texto: string): boolean {
  palavrasDeOutros ??= CATEGORY_KEYWORDS['Outros'].map(semAcento);
  const palavras = ` ${semAcento(texto).replace(/[^\p{L}\p{N}&]+/gu, ' ').trim()} `;
  return palavrasDeOutros.some((chave) => palavras.includes(` ${chave} `));
}

export function transcricaoForaDeContexto(texto: string): boolean {
  const original = texto.trim();
  if (!original) return true;
  const t = normalizarTexto(original);
  const valor = valorDaFalaVoz(original);
  if (Number.isFinite(valor) && valor > 0) return false;
  if (guessCategoryFromText(t).name !== 'Outros') return false;
  /* "roupa", "tênis": palavra-chave da própria categoria Outros também é fala com sentido financeiro. */
  if (falaCitaPalavraDeOutros(t)) return false;
  return !/\b(?:gast|pag(?:u|ar|o|a)|compr|receb|ganh|transfer|pix|debito|credito|cartao|boleto|conta|parcel|fatura|salario|dinheiro|reais|real|lanc|despesa|renda|vendi|caiu)/i
    .test(t.normalize('NFD').replace(/[̀-ͯ]/g, ''));
}

/**
 * Reais e centavos colados pelo reconhecedor: "vinte e nove e noventa e sete"
 * chega como "Mercado 2997" (print do autor, build 1.10.7, 17/10/2026), e a
 * revisão abria com R$ 0,00. Decisão do autor na mesma data: número "nu" de 3
 * ou 4 dígitos, sem "reais", "R$", "mil" nem separador, é reais e centavos e
 * grava direto (2997 -> 29,97; 590 -> 5,90). "21 com 64" é a mesma fala com
 * outra ligação.
 * Em 27/11, quatro dígitos nus terminados em 00 passaram a ser valor cheio
 * (1500 -> R$ 1.500,00). Decisão H (28/11): três dígitos terminados em 00 também
 * (100 -> R$ 100,00); o resto continua centavos (590 -> 5,90, 250 -> 2,50).
 * Decisão O (28/11): só para dígitos que vieram assim na transcrição; o extenso
 * sem "reais" grava o valor cheio ("cento e cinquenta" -> R$ 150,00).
 *
 * Três dígitos entraram depois, também por decisão explícita do autor em
 * 17/10, sabendo do risco: "590" em dígitos também pode ser "quinhentos e
 * noventa". Quem quiser valor cheio diz "reais". (Até a decisão O, "Uber cento
 * e cinquenta" sem "reais" gravava R$ 1,50.)
 *
 * Só reescreve o número que já seria o valor da fala: "IPVA 2026 1500 reais"
 * fica como está. Com "reais", "R$" ou "mil" vale a regra de sempre, inclusive
 * a revisão de "1899 reais" (14/09 e 26/09/2026).
 */
export function lerCentavosColadosVoz(texto: string): string {
  // O ponto no fim de frase fica fora do número. Um ponto entre dígitos permanece.
  texto = texto.replace(/(?<=\d)\.+(?=\s|$)/g, ' ');
  if (/\b(?:mil|milh(?:ão|ao|ões|oes))\b/i.test(texto)) return texto;
  // Normalizado antes: "100 e 0" já é 100,0, e não um número nu.
  const saida = normalizarTexto(texto.replace(/(?<![\p{L}\d.,])(\d{1,3})\s+com\s+(\d{2})(?![\p{L}\d]|[.,]\d)/giu, '$1,$2'));
  // Outro número solto na fala ("Cinema 1254 00") deixa a leitura ambígua.
  if ((saida.match(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)*(?![\p{L}\d])/gu) ?? []).length !== 1) return saida;
  const valor = guessAmountFromText(saida);
  const nus = [...saida.matchAll(/(?<![\p{L}\d.,$]|final\s{1,3}|R\$\s{0,3})([1-9]\d{2,3})(?![\p{L}\d]|[.,]\d|\s*(?:reais|real|mil|contos?|pila)\b)/giu)]
    .filter((m) => Number(m[1]) === valor);
  if (nus.length !== 1) return saida;
  const n = nus[0][1];
  /* Decisão O (28/11): só vale para um número solto em dígitos na transcrição.
     Uma marca combinante faz parte do identificador, como em Ç250 decomposto. */
  if (!new RegExp(`(?<![\\p{L}\\p{M}\\d.,])${n}(?![\\p{L}\\p{M}\\d]|[.,]\\d)`, 'u').test(texto)) return saida;
  const indice = nus[0].index ?? 0;
  const lido = n.endsWith('00') ? `${n},00` : `${n.slice(0, -2)},${n.slice(-2)}`;
  return `${saida.slice(0, indice)}${lido}${saida.slice(indice + n.length)}`;
}

/** Valor da fala, com a leitura de centavos colados. Mesma conta no widget e no app. */
export function valorDaFalaVoz(texto: string): number {
  return guessAmountFromText(lerCentavosColadosVoz(texto));
}

const numeroComSeparadorMonetario = (numero: string) =>
  /^\d+[.,]\d{1,2}$/.test(numero) || /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(numero);
const QUANTIA_NA_FALA = /(?<![\p{L}\d.,])(r\$\s*)?(\d+(?:[.,]\d+)*)(?:\s*(reais?|pila|contos?)\b)?(?![\p{L}\d])/giu;

/** Localiza a quantia já lida, com as mesmas normalizações da voz. */
export function localizarValorVoz(texto: string, valor: number): { texto: string; inicio: number; fim: number } | null {
  if (!(valor > 0)) return null;
  const normalizado = normalizarTexto(lerCentavosColadosVoz(texto));
  const candidatos = [...normalizado.matchAll(QUANTIA_NA_FALA)]
    .filter(([, , numero]) => guessAmountFromText('R$ ' + numero) === valor);
  // Se a quantia também for dita como número de parcela ou parte de um nome, a marca de moeda prevalece.
  const quantia = candidatos.find(([, simbolo]) => simbolo)
    ?? candidatos.find(([, , , unidade]) => unidade)
    ?? candidatos.find(([, , numero]) => numeroComSeparadorMonetario(numero))
    ?? candidatos[0];
  return quantia ? { texto: normalizado, inicio: quantia.index, fim: quantia.index + quantia[0].length } : null;
}

/** Duas quantias com unidade, símbolo ou separador monetário exigem escolha. */
export function temMaisDeUmaQuantiaExplicitaVoz(texto: string): boolean {
  const temDuas = (entrada: string) => {
    const numeros = entrada.matchAll(QUANTIA_NA_FALA);
    let quantias = 0;
    for (const [, simbolo, numero, unidade] of numeros) {
      if (simbolo || unidade || numeroComSeparadorMonetario(numero)) quantias += 1;
      if (quantias === 2) return true;
    }
    return false;
  };
  // A forma original preserva as duas marcas em "R$ 40 e 30 reais".
  return temDuas(texto) || temDuas(normalizarTexto(texto));
}

/** Único valor que as telas de revisão podem sugerir a partir de uma fala. */
export function valorSeguroParaRevisaoVoz(texto: string): number | null {
  return precisaRevisarValorVoz(texto) ? null : valorDaFalaVoz(texto);
}

/** Palavras que podem vir logo depois de "mil" numa quantia: ligação, forma de pagamento e lugar. */
const LIGACAO_DEPOIS_DO_MIL = new Set([
  'no', 'na', 'nos', 'nas', 'em', 'de', 'do', 'da', 'dos', 'das', 'pro', 'pra', 'para', 'pelo', 'pela', 'via', 'com',
  'por', 'ao', 'a', 'o', 'pix', 'debito', 'credito', 'cartao', 'dinheiro', 'boleto', 'hoje', 'ontem', 'categoria', 'carteira',
]);

function temMilharPorExtenso(texto: string): boolean {
  const partes = texto.toLowerCase().split(/\bmil\b/u);
  if (partes.length !== 2) return false;
  const antes = partes[0].trimEnd();
  const depois = partes[1].trimStart().replace(/^e\s+/u, '');
  if (/\d$/.test(antes) || /^\d/.test(depois)) return false;
  if (/^(?:reais?|pila|contos?)\b/u.test(depois)) return true;
  const ehNumeral = (palavra: string | undefined, minimo = 1) => {
    if (!palavra) return false;
    const m = normalizarTexto(palavra + ' reais').match(/^(\d+)\s+reais$/u);
    return !!m && Number(m[1]) >= minimo;
  };
  /* Decisão do autor (achado C, 27/11/2026): "N mil <palavra>" sem reais, real, conto ou pila não comprova
     valor ("dois mil grau", "duas mil caixas", "três mil folhas"), por regra e não por lista de nomes. */
  // Para detectar um substantivo, a pausa após “mil” não muda a leitura.
  const depoisDaPausa = depois.replace(/^[\p{P}\s]+/u, '').replace(/^e\s+/u, '');
  const proxima = depoisDaPausa.match(/^\p{L}+/u)?.[0];
  if (proxima && !/^(?:reais?|pila|contos?)$/u.test(proxima) &&
    !ehNumeral(proxima, 1) && !LIGACAO_DEPOIS_DO_MIL.has(semAcento(proxima))) return false;
  return ehNumeral(antes.match(/\p{L}+$/u)?.[0], 2) || ehNumeral(depois.match(/^\p{L}+/u)?.[0], 1);
}

const numeraisPorExtenso = new Set(Object.keys(NUMERO_POR_EXTENSO).map(semAcento));

const DIGITOS_NA_CONJUNCAO = String.raw`\d+(?:[.,]\d+)*`;
const PAUSA_NA_CONJUNCAO = String.raw`(?:\s*,\s*|\s+)`;
const NUMERAIS_LIGADOS_POR_E = new RegExp(
  String.raw`(?<![\p{L}\d.]|\d,)(?:${DIGITOS_NA_CONJUNCAO}\s+mil|(${DIGITOS_NA_CONJUNCAO})|(\p{L}+))` +
  `${PAUSA_NA_CONJUNCAO}e${PAUSA_NA_CONJUNCAO}` +
  String.raw`(?=(?:(?:r\$\s*)?(${DIGITOS_NA_CONJUNCAO})|(\p{L}+))(?![\p{L}\d]|[.,]\d))`,
  'giu',
);

function temNumeralMisto(texto: string): boolean {
  // "2 mil" tem escala explícita. O lookahead preserva o lado direito para o
  // próximo "e", inclusive depois de uma vírgula de pausa em "18 e,99 e cinquenta".
  for (const [, digitosAntes, extensoAntes, digitosDepois, extensoDepois] of texto.matchAll(NUMERAIS_LIGADOS_POR_E)) {
    if (digitosAntes && extensoDepois && numeraisPorExtenso.has(semAcento(extensoDepois))) return true;
    if (digitosDepois && extensoAntes && numeraisPorExtenso.has(semAcento(extensoAntes))) return true;
  }
  return false;
}

function ehPedacoDeNumeral(palavra: string): boolean {
  const pedaco = semAcento(palavra);
  return pedaco.length >= 2 && !numeraisPorExtenso.has(pedaco) &&
    [...numeraisPorExtenso].some((numeral) => numeral.endsWith(pedaco));
}

function comecaComNumeralPartido(texto: string): boolean {
  /* V2b (28/11): o pedaço seguido de "reais"/"real" também é corte ("tecentos
     reais e noventa e três centavos" gravava R$ 0,93). */
  const fala = texto.normalize('NFC');
  const comMoeda = fala.match(new RegExp(String.raw`^\s*(\p{L}+)${PAUSA_NA_CONJUNCAO}(?:reais|real)(?![\p{L}\d])`, 'iu'));
  if (comMoeda && ehPedacoDeNumeral(comMoeda[1])) return true;
  const inicio = fala.match(new RegExp(String.raw`^\s*(?:(e)|(\p{L}+)${PAUSA_NA_CONJUNCAO}e)${PAUSA_NA_CONJUNCAO}([\p{L}\d]+)(?![\p{L}\d])`, 'iu'));
  if (!inicio || !(/^\d+$/u.test(inicio[3]) || numeraisPorExtenso.has(semAcento(inicio[3])))) return false;
  if (inicio[1]) return true;
  return ehPedacoDeNumeral(inicio[2]);
}

/** Não repara dígitos por palpite: separador perdido exige confirmação. */
export function precisaRevisarValorVoz(texto: string): boolean {
  if (comecaComNumeralPartido(texto)) return true;
  if (/\bn[ãa]o\s+(?:(?:quero|deve|[ée]|para|pra|que|seja)\s+)*(?:lan[cç](?:ar|a|e)|registr(?:ar|a|e)|salv(?:ar|a|e))\b/i.test(texto)) return true;
  const transcrito = texto;
  // Decisão O (28/11): confira a mistura antes de a normalização apagar a sua origem.
  if (temNumeralMisto(transcrito)) return true;
  texto = lerCentavosColadosVoz(texto);
  const t = normalizarTexto(texto);
  const valor = guessAmountFromText(t);
  if (!Number.isFinite(valor) || valor <= 0) return true;
  // Inteiro SOLTO escrito em dígitos não prova se o reconhecedor colou reais e
  // centavos ("18 e 99" -> "1899"). Vale para QUALQUER magnitude.
  // Um decimal explícito mantém a informação dos centavos na transcrição.
  const numeros = t.match(/(?<![\p{L}\d])\d+(?:[.,]\d+)*/gu) ?? [];
  // Segunda compra com valor inteiro também é outro lançamento, não metadado.
  if (/(?:\d+[.,]\d{1,2}|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?)\s+e\s+[\p{L}][\p{L}\s]*?\s+\d+(?:[.,]\d+)?(?:\s|$)/iu.test(t)) return true;
  // Dois separadores decimais nunca provam um preço: 18,99,05 não é 1899,05.
  if (numeros.some((n) => !/^\d+$/.test(n) && !numeroComSeparadorMonetario(n))) return true;
  const valores = numeros.filter(n => guessAmountFromText(`R$ ${n}`) === valor);
  /* Inteiro seguido da palavra "reais"/"real" é valor cheio, e a palavra é a
     prova que faltava: ela só sobra quando NÃO há centavos ditos. Quem diz
     "dezoito e noventa e nove reais" chega aqui como "18,99 reais", porque
     `normalizarTexto` reconstrói o separador antes desta função rodar — e é
     por isso que a colagem perigosa aparece como inteiro SOLTO ("mercado
     1899"), que continua indo para revisão.
     O extenso entra pela mesma porta, sem regra própria: "cento e vinte reais"
     também vira "120 reais" na normalização.
     Sem esta saída, TODO valor redondo caía em revisão. Medido em 14/09/2026,
     em vinte e uma frases reais, quinze eram barradas — "almoço 20 reais",
     "gasolina 100 reais", "café 7 reais" — enquanto "18 e 99", que é o caso
     que a trava nasceu para pegar, passava direto. A trava estava barrando o
     comum e deixando passar o raro.
     Risco residual aceito pelo autor em 14/09/2026: o reconhecedor entregar
     literalmente "1899 reais", já colado e com a palavra intacta.
     O símbolo ANTES do número vale a mesma prova (achado B1, 26/09/2026): o
     Whisper escreve "cento e vinte reais" como "R$ 120" e a palavra some, então
     todo valor redondo voltava à revisão. Medido no emulador na mesma noite,
     com oito falas sintetizadas: "dezoito reais e noventa e nove" chega como
     "R$ 18,99", e um valor que de fato passa de mil chega com ponto de milhar
     ("R$ 1.899,00"). Por isso quatro dígitos ou mais sem ponto ("1899") não
     contam como valor cheio em NENHUMA das duas formas: é a forma que a
     colagem de reais e centavos teria, e fecha o risco de 14/09 junto. */
  /* Um milhar inteiramente por extenso tem escala explícita. Na forma mista
     "45 mil", a revisão já existia e é mantida. A palavra mil solta em um
     nome ("mil folhas", "dois mil grau") não comprova valor. */
  const temMultiplicador = /\b(?:mil|milh(?:ão|ao|ões|oes))\b/i.test(texto);
  const milharPorExtenso = temMultiplicador && numeros.length === 1 && temMilharPorExtenso(texto);
  const inteiroEmReaisCheios = (n: string) => {
    if (!/^\d+$/.test(n)) return false;
    if (temMultiplicador) return milharPorExtenso && n.length >= 4;
    if (new RegExp(`(?<![\\p{L}\\d.,])${n}\\s*(?:contos?|pila)\\b`, 'iu').test(t)) return true;
    /* Decisão O (28/11): até três dígitos que não vieram em dígitos na transcrição
       foram ditos por extenso ("gasolina cento e cinquenta") e são valor cheio.
       Só a fala toda por extenso com um número só, que é o valor: a forma mista
       ("duzentos e 50"), "vinte e um com sessenta e quatro" e "em vinte e três
       parcelas" continuam na revisão de antes. */
    if (n.length <= 3 && numeros.length === 1 &&
      !/(?<![\p{L}\p{M}\d])\d+(?:[.,]\d+)*(?![\p{L}\p{M}\d])/u.test(transcrito) &&
      guessAmountFromText(`R$ ${n}`) === valor &&
      !new RegExp(`(?<![\\p{L}\\d.,])${n}\\s*(?:x|vezes|parcelas?)(?![\\p{L}\\d])`, 'iu').test(t)) return true;
    return n.length <= 3 &&
      (new RegExp(`(?<![\\p{L}\\d.,])${n}\\s*(?:reais|real)\\b`, 'iu').test(t) ||
        new RegExp(`R\\$\\s*${n}(?![\\p{L}\\d]|[.,]\\d)`, 'iu').test(t));
  };
  if (!valores.some(n => numeroComSeparadorMonetario(n) || inteiroEmReaisCheios(n))) return true;
  /* Duas quantias na mesma fala continuam ambíguas depois da saída acima:
     "carteira Reserva 2,50 mercado 18 reais" tem um decimal E um inteiro cheio,
     e escolher entre eles pelo "primeiro número" é palpite. Antes desta linha a
     contagem final só olhava decimais, então o par decimal+inteiro passava. */
  const quantias = numeros.filter(n => numeroComSeparadorMonetario(n) || inteiroEmReaisCheios(n));
  if (quantias.length > 1) return true;
  // Separador inválido, numeral partido ou dois valores na mesma fala não
  // podem cair no "primeiro número" e se tornar um lançamento confirmado.
  if (/\d+[.,]\d{3,}(?!\d)/.test(t.replace(/(?<![\p{L}\d.,])\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?(?![\d]|[.,]\d)/gu, ''))) return true;
  return /\d+\p{L}{3,}|\p{L}{3,}\d+/u.test(t);
}
