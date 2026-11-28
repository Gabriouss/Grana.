import { CATEGORIES, type TxType } from './types';
// A voz confere a categoria dita contra a mesma lista (lib/voz-confiabilidade.ts).
export { CATEGORIES };
import { parseAmount, todayISO } from './format';
import { LIMITS } from './limits';

/* ── Números falados por extenso ───────────────────────────────────────────
 *
 * Vale tanto para o lançamento por voz dentro do app quanto para o áudio
 * recebido no WhatsApp: nos dois casos a transcrição devolve "cento e vinte
 * reais" com a mesma frequência que "120 reais", e todo o resto da heurística
 * só entende dígitos. Sem esta etapa, metade das falas caía em "não
 * identifiquei o valor".
 */

export const NUMERO_POR_EXTENSO: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, três: 3, quatro: 4, cinco: 5,
  seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18,
  dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, cinqüenta: 50,
  sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100,
  duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600,
  setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000,
  milhão: 1000000, milhao: 1000000, milhões: 1000000, milhoes: 1000000,
};

function somarExtenso(palavras: string[]): number {
  let total = 0;
  let atual = 0;
  for (const p of palavras) {
    const v = NUMERO_POR_EXTENSO[p];
    if (v === undefined) continue; // "e"
    if (v === 1000000) {
      total = (total + atual || 1) * v;
      atual = 0;
    } else if (v === 1000) {
      atual = (atual === 0 ? 1 : atual) * 1000;
      total += atual;
      atual = 0;
    } else {
      atual += v;
    }
  }
  return total + atual;
}

/**
 * Quebra uma sequência de números falados nos pontos onde ela deixa de ser UM
 * numeral e passa a ser DOIS — que em fala é quase sempre reais e centavos.
 *
 * Numeral composto em português só decresce: "cento e vinte e cinco" (100 >
 * 20 > 5) é um número; "onze e setenta e nove" não existe como numeral único,
 * porque 70 não pode vir depois de 11. Quando alguém fala assim, está dizendo
 * um preço: onze reais e setenta e nove centavos.
 *
 * Sem esta quebra, `somarExtenso` somava tudo — "onze e setenta e nove" virava
 * 11+70+9 = R$ 90,00 no lugar de R$ 11,79, e "café cinco e cinquenta" virava
 * R$ 55,00 no lugar de R$ 5,50. Era o jeito mais comum de falar preço em voz
 * alta, e todo lançamento por voz saía com valor errado.
 *
 * Devolve os segmentos separados; quem chama junta com " e " de volta, para as
 * regras de decimal mais abaixo ("11 e 79" -> "11,79") reconhecerem o par.
 *
 * "mil" nunca quebra: é multiplicador do que veio antes ("dois mil"), não um
 * termo que precise ser menor que o anterior.
 */
/**
 * O "e" que vem depois de `anterior` ainda pertence ao MESMO numeral?
 *
 * Português compõe numeral encaixando ordem grande + ordem menor, e cada
 * ordem tem um teto para o que pode vir depois dela:
 *
 *   mil     + até 999   "mil e quinhentos"
 *   centena + até 99    "cento e vinte e cinco"
 *   dezena  + até 9     "vinte e cinco"
 *   1 a 19  + NADA
 *
 * A última linha é a que importa aqui, e a regra anterior não a tinha: ela só
 * perguntava se o número seguinte era menor que o anterior, então "dez e
 * cinco" passava como numeral e virava 15. Mas 15 se diz "quinze" — de 1 a 19
 * cada número tem palavra própria e nenhum deles aceita "e" depois. Quem fala
 * "dez e cinco" está dizendo dez reais e cinco centavos, sempre.
 *
 * Eram 1.021 pares de reais-e-centavos lidos como um número só, todos com a
 * parte inteira abaixo de 20 — a faixa de preço mais comum que existe.
 */
function podeContinuarNumeral(anterior: number, proximo: number): boolean {
  if (anterior >= 1000) return proximo < 1000;
  if (anterior >= 100) return proximo < 100;
  if (anterior >= 20) return proximo < 10;
  return false;
}

function segmentarExtenso(palavras: string[]): number[] {
  const segmentos: number[] = [];
  let atual: string[] = [];
  let anterior = Infinity;

  for (const p of palavras) {
    const v = NUMERO_POR_EXTENSO[p];
    if (v === undefined) continue; // "e"
    if (v < 1000 && !podeContinuarNumeral(anterior, v)) {
      if (atual.length) segmentos.push(somarExtenso(atual));
      atual = [];
      anterior = Infinity;
    }
    atual.push(p);
    /* Depois de "mil" a referência passa a ser 1000, não o multiplicador que
       veio antes: em "dois mil e quinhentos" o que segue precisa ser menor
       que MIL (500 é), não menor que DOIS. Mantendo `anterior = 2` a regra
       quebrava ali e o valor virava R$ 2.000 — quinhentos ia embora. */
    anterior = v;
  }
  if (atual.length) segmentos.push(somarExtenso(atual));
  return segmentos;
}

/** Converte trechos numéricos por extenso em dígitos e junta "X reais e Y centavos". */
/* Fonte única das palavras que a pessoa usa no lugar de "reais". Toda regex
   que precisa reconhecer moeda monta a partir daqui — a lista estava copiada
   literalmente em sete pontos deste arquivo, o que só espera divergir. */
const MOEDA = 'reais|real|contos?|pila|paus?|mangos?';

/* Palavra que, logo depois de um bloco numérico fechado, confirma que aquilo
   era mesmo um valor em dinheiro (não um artigo indefinido).
   "centavo" entra junto porque é a única moeda que aparece depois do "um" na
   parte decimal: sem ela, "um real e um centavo" perdia o centavo — o bloco
   ["um"] caía na exceção do artigo, saía como a palavra "um" em vez de "1", e
   a regra de reais-e-centavos logo abaixo não tinha dois números pra juntar.
   R$ 1,01 virava R$ 1,00, calado. */
const PALAVRA_MOEDA = new RegExp(`^(?:${MOEDA}|centavos?)$`, 'i');

export function normalizarTexto(texto: string): string {
  // Zero à esquerda depois de vírgula é uma casa decimal, não outro numeral.
  texto = texto.replace(/v[íi]rgula\s+zero\s+(um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove)\b/gi,
    (_m, unidade: string) => `vírgula 0${NUMERO_POR_EXTENSO[unidade.toLowerCase()]}`);
  /* "45 mil" antes de qualquer outra coisa.
   *
   * O bloco de número por extenso mais abaixo resolve "quarenta e cinco mil"
   * (45000), porque ali tudo é palavra e entra no mesmo bloco. Não resolvia a
   * forma MISTA, que é justamente a que um reconhecedor de fala escreve: ele
   * transcreve "quarenta e cinco" como dígito e deixa "mil" por extenso.
   *
   * O estrago era de mil vezes, e calado. Medido no parser real em
   * 10/09/2026: "carro 45 mil reais" devolvia R$ 1.000,00 (o "mil" virava um
   * 1000 solto, e a regra de moeda casava com ele), "casa 250 mil reais"
   * também R$ 1.000,00, e "entrada 50 mil" devolvia R$ 50,00. Todos com valor
   * > 0 e categoria plausível, ou seja, todos salvos automaticamente pelo
   * widget sem ninguém perguntar nada.
   *
   * Aceita decimal ("1,5 mil" -> 1500) porque é como se fala valor quebrado
   * em milhar, e milhão pela mesma razão. */
  const MULTIPLICADOR: Record<string, number> = { mil: 1000, milhao: 1e6, milhoes: 1e6 };
  // Preserve a escala explícita antes que "mil" desapareça: 2 mil e 50
  // são 2050 reais, enquanto "2000 e 50" continua sendo reais e centavos.
  const restoEscala = `(?:\\d+(?:[.,]\\d{1,2})?|(?:${Object.keys(NUMERO_POR_EXTENSO).join('|')})(?:\\s+e\\s+(?:${Object.keys(NUMERO_POR_EXTENSO).join('|')}))*)`;
  texto = texto.replace(new RegExp(`(?<![\\d.,])(\\d+)\\s+mil\\s+e\\s+(${restoEscala})(?![\\p{L}\\d.,])`, 'giu'),
    (m, base: string, resto: string, indice: number, original: string) => {
      if (/^\s*centavos?\b/i.test(original.slice(indice + m.length))) return m;
      const segmentos = /^\d/.test(resto) ? [Number(resto.replace(',', '.'))] : segmentarExtenso(resto.toLowerCase().split(/\s+/));
      const n = segmentos[0];
      if (!(n > 0 && n < 1000)) return m;
      const soma = Number(base) * 1000 + n;
      if (segmentos.length > 1) return `${soma} reais e ${segmentos.slice(1).join(' e ')}`;
      // Não introduza ,00 antes de centavos ainda por normalizar.
      if (/^\s+(?:reais?\s+)?e\s+/i.test(original.slice(indice + m.length))) return String(soma);
      return soma.toFixed(2).replace('.', ',');
    });
  texto = texto.replace(
    /(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.](\d{1,2}))?\s+(mil|milh[ãa]o|milh[õo]es)\b/gi,
    (_m: string, inteiro: string, decimal: string | undefined, palavra: string) => {
      const chave = palavra.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
      const fator = MULTIPLICADOR[chave];
      if (!fator) return _m;
      const base = Number(inteiro.replace(/\./g, '')) + (decimal ? Number(decimal) / 10 ** decimal.length : 0);
      return String(Math.round(base * fator));
    }
  );

  const tokens = texto.split(/(\s+)/);
  const saida: string[] = [];
  let bloco: string[] = [];

  /* "um"/"uma" sozinhos são o artigo indefinido na esmagadora maioria das
     frases ("um pix", "uma compra", "um boleto") — só valem como número
     quando vêm seguidos de palavra de moeda ("um real") ou fazem parte de
     um bloco maior já em andamento ("vinte e um reais"). Sem essa distinção,
     "fiz um pix de 50 pra Maria" virava "fiz 1 pix de 50 pra Maria", e a
     regra de "número solto" (último recurso de guessAmountFromText) pegava
     o "1" em vez do valor real 50 — um lançamento de R$1 registrado em
     silêncio no lugar de R$50. `proximaPalavraRelevante` olha adiante no
     texto ORIGINAL (não nos tokens já processados) para decidir. */
  const proximaPalavraRelevante = (aPartirDe: number): string | null => {
    for (let j = aPartirDe; j < tokens.length; j++) {
      if (/^\s+$/.test(tokens[j])) continue;
      return tokens[j].toLowerCase().replace(/[.,!?;:]+$/, '');
    }
    return null;
  };

  const fecharBloco = (indiceAtual: number) => {
    if (bloco.length === 0) return;
    // Um "e" solto no fim do bloco pertence à frase, não ao número.
    while (bloco.length > 0 && NUMERO_POR_EXTENSO[bloco[bloco.length - 1]] === undefined) bloco.pop();

    if (bloco.length === 1 && (bloco[0] === 'um' || bloco[0] === 'uma')) {
      const proxima = proximaPalavraRelevante(indiceAtual);
      if (!proxima || !PALAVRA_MOEDA.test(proxima)) {
        saida.push(bloco[0]);
        bloco = [];
        return;
      }
    }

    /* Junta com " e " de volta: quando o bloco era um numeral só, sai um
       número apenas ("125"); quando eram reais e centavos falados, sai
       "11 e 79", que as regras de decimal abaixo transformam em "11,79". */
    if (bloco.length > 0) saida.push(segmentarExtenso(bloco).join(' e '));
    bloco = [];
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (/^\s+$/.test(token)) {
      if (bloco.length === 0) saida.push(token);
      continue;
    }
    const limpo = token.toLowerCase().replace(/[.,!?;:]+$/, '');
    const pontuacao = token.slice(limpo.length);
    const ehNumero = NUMERO_POR_EXTENSO[limpo] !== undefined;
    // "e" só continua um bloco já começado (evita capturar o "e" de ligação).
    const ehLigacao = limpo === 'e' && bloco.length > 0;

    if (ehNumero || ehLigacao) {
      bloco.push(limpo);
      if (pontuacao) {
        fecharBloco(i + 1);
        saida.push(pontuacao, ' ');
      }
      continue;
    }
    fecharBloco(i);
    if (saida.length > 0 && !/\s$/.test(saida[saida.length - 1])) saida.push(' ');
    saida.push(token);
  }
  fecharBloco(tokens.length);

  return saida
    .join('')
    // Partes mistas de escala: 2 mil e 500; 1 milhão e 200 mil.
    .replace(/(?<![\d.,])(\d+)\s+e\s+(\d+)\b/g, (m, a, b) =>
      Number(a) >= 1000 && Number(a) % 1000 === 0 && Number(b) >= 100 && Number(b) < Number(a)
        ? String(Number(a) + Number(b)) : m)
    // Separador ditado explicitamente: "dezoito vírgula noventa e nove".
    .replace(/(\d+)\s+v[íi]rgula\s+(\d{1,2})(?!\d)/gi, (_m, r, c) => `${r},${c}`)
    /* Cópia sincronizada do mesmo fix em supabase/functions/whatsapp-webhook
       — ver o comentário completo lá. Resumo: ruído de alucinação do
       Whisper em áudio curto (termina a frase em outro alfabeto em vez de
       admitir silêncio) — remove qualquer caractere fora de Latin-1/Latin
       Extended, o único conjunto que português de verdade usa. */
    .replace(/[^a-zA-Z0-9À-ÿ\s.,!?;:'"()$%&\-+/]/g, '')
    /* "5h90" — mesmo fix, mesma razão: "h" seguido de minuto impossível
       (60+) só pode ser a vírgula decimal que o Whisper confundiu com
       marcador de hora. "5h30" (hora real) fica intocado. */
    /* Hora NUNCA sobrevive num comando de lançamento. Decisão do autor em
       10/09/2026, depois de "merenda cinco e cinquenta e sete" chegar como
       "Mereda 5h57" e virar R$ 0,00: "preciso que você proiba a interpretação
       de números se transformando em formato de hora. É PROIBIDO."

       A condição que estava aqui (`mm.length > 2 || Number(mm) > 59`)
       convertia só o que NÃO era hora válida, para preservar "almoço 12h30"
       como horário. O reconhecedor do próprio aparelho, que passou a atender o
       lançamento offline na 1.9.0, formata todo valor falado como hora: "cinco
       e cinquenta e sete" sai "5h57", e como 57 <= 59 a regra o preservava
       como horário — o valor sumia calado, que é o pior desfecho possível.

       Num aplicativo cujo único assunto é dinheiro, `5h57` é sempre R$ 5,57.
       Quem quiser registrar horário escreve na descrição. */
    .replace(/(?<![\d.,])(\d+)\s*h\s*(\d{2})(?!\d)/gi, (_m: string, h: string, mm: string) => `${h},${mm}`)
    /* Mesma proibição na grafia com dois pontos, que é como outros
       reconhecedores escrevem a mesma coisa. */
    .replace(/(?<![\d.,])(\d+):(\d{2})(?!\d|[.,]\d)/g, (_m: string, h: string, mm: string) => `${h},${mm}`)
    .replace(/\s{2,}/g, ' ')
    .replace(/(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:[,.]00)?\s*(?:reais|real)\s*e\s*(\d{1,2})\s*centavos?\b/gi,
      (_m, r, c) => `${r},${String(c).padStart(2, '0')} reais`)
    .replace(/(?<![\d.,])(\d+)\s+(?:reais|real)\s+e?\s*meio\b/gi, (_m, r) => `${r},50 reais`)
    /* Fala real quase nunca diz "centavos" ("trinta reais e cinquenta") — só
       entra quando o número depois do "e" tem 1-2 dígitos e não é seguido de
       outra palavra de moeda, pra não confundir com "50 reais e 30 mil" ou
       frases com dois valores diferentes na mesma mensagem. */
    .replace(
      new RegExp(`(\\d+)\\s*(?:reais|real)\\s*e\\s*(\\d{1,2})\\b(?!\\s*(?:mil|${MOEDA}))`, 'gi'),
      (_m: string, r: string, c: string) => `${r},${String(c).padStart(2, '0')} reais`
    )
    /* A forma mais comum de todas não diz "reais" em lugar nenhum: "Monster
       10 e 79" é como se lê um preço em voz alta, e antes disto o "79"
       simplesmente desaparecia — nenhuma regra de moeda ligava os dois
       números, e o extrator de valor pegava só o primeiro (ou só o
       segundo, se "reais" viesse solto no fim da frase). Sem exigir a
       palavra de moeda perto, "10 e 79" vira "10,79" direto — os regexes de
       moeda mais abaixo (`comCentavos`) reconhecem o decimal normalmente,
       com ou sem "reais" sobrando por perto.
       As exclusões existem pra não confundir com hora falada ("são 10 e
       30", "às 8 e 15") e com contagem que nada tem a ver com dinheiro
       ("2 e 3 pessoas", "10 e 20 km").

       Dois lookbehinds, não um: `(?<!\d)` impede o motor de recuar pro MEIO
       de um número quando a checagem de hora barra o início — mesmo recuo
       que já mordeu "99pop" antes de virar "9pop" num bug anterior, aqui
       reencarnado em cima de "10" (barrado por "são ") virando só "0". E a
       checagem de hora usa `(?:^|\s)` em vez de `\b`: `\b` no JS só enxerga
       [A-Za-z0-9_] como letra — diante de "à" (não-ASCII) ele nunca fecha
       fronteira nenhuma, então "às 10 e 30" escapava do bloqueio inteiro. */
    /* A vírgula opcional antes do "e" é o Whisper pontuando a pausa da fala:
       "trinta e quatro, e sessenta e cinco" chega assim com frequência, e sem
       essa folga o valor parava no 34 — os centavos sumiam calados. */
    .replace(
      /(?<!\d)(?<!(?:^|\s)(?:s[aã]o|era|eram|[àa]s?)\s)(\d+)\s*,?\s+e\s+(\d{1,2})\b(?!\s*(?:mil|horas?|km|quil[oô]metros?|anos?|meses?|dias?|semanas?|vezes|pessoas?|unidades?|itens?))/gi,
      (_m: string, r: string, c: string) => `${r},${String(c).padStart(2, '0')}`
    )
    /* "noventa e nove centavos", sem parte inteira nenhuma.
     *
     * A regra acima só resolve "X reais e Y centavos". Sozinho, o "centavos"
     * não dizia nada e o número ia inteiro para o valor: "doce noventa e nove
     * centavos" virava R$ 99,00 e "pão 50 centavos" virava R$ 50,00 — erro de
     * CEM vezes, com valor plausível e categoria reconhecida, ou seja, salvo
     * automaticamente pelo widget sem perguntar nada.
     *
     * Vem no FIM da cadeia de propósito. Colocada antes da regra que junta
     * "X e Y", ela quebrava "dez e cinquenta centavos": disparava no "50",
     * produzia "10 e 0,50" e o valor virava R$ 10,00.
     *
     * O lookbehind recusa dígito, vírgula E ponto antes do número, os três
     * juntos. Com uma versão mais frouxa o motor casava um SUFIXO dos
     * dígitos: em "2,99 centavos" ele barrava o "99" e então casava só o "9"
     * final, devolvendo "2,90,09" e um valor de R$ 2,90. */
    .replace(/(?<![\d,.])(\d{1,4})\s*centavos?\b/gi, (_m: string, c: string) => {
      const valor = Number(c) / 100;
      return valor.toFixed(2).replace('.', ',');
    })
    /* "dois e meio" e "meio real". O bloco de extenso não conhece "meio",
     * então ele sobrevive como palavra: "café dois e meio" chegava aqui como
     * "café 2 meio" e valia R$ 2,00, com os cinquenta centavos sumindo
     * calados. "meio real" não valia nada. */
    .replace(/(\d+)\s+e?\s*meio\b/gi, (_m: string, r: string) => `${r},50`)
    .replace(/(?<![\d,])mei[oa]\s+(?=(?:reais|real)\b)/gi, '0,50 ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  'Alimentação': ['alimentacao', 'alimentação', 'ifood', 'rappi', 'ze delivery', 'zé delivery', 'restaurante', 'mercado', 'supermercado', 'mercadinho', 'hortifruti', 'sacolao', 'sacolão', 'padaria', 'padoca', 'lanchonete', 'pizza', 'pizzaria', 'burguer', 'hamburguer', 'hambúrguer', 'açai', 'acai', 'sorvete', 'sorveteria', 'mcdonalds', 'burger king', 'subway', 'bobs', 'habibs', 'outback', 'giraffas', 'china in box', 'spoleto', 'pao de acucar', 'pão de açúcar', 'carrefour', 'assai', 'assaí', 'atacadao', 'atacadão', 'guanabara', 'feira', 'merenda', 'lanche', 'lanchinho', 'almoço', 'almoco', 'janta', 'jantar', 'café', 'cafe', 'cafeteria', 'cafe da manha', 'café da manhã', 'starbucks', 'marmita', 'quentinha', 'comida', 'delivery', 'churrasco', 'espetinho', 'salgado', 'doceria', 'confeitaria', 'buffet', 'self service', 'a quilo', 'petisco', 'petiscos', 'rango', 'sushi', 'japones', 'japonês', 'agua de coco', 'água de coco'],
  'Transporte': ['transporte', 'uber', '99', '99pop', 'indriver', 'cabify', 'moto taxi', 'mototaxi', 'taxi', 'táxi', 'posto', 'combustível', 'combustivel', 'estacionamento', 'zona azul', 'pedágio', 'pedagio', 'gasolina', 'etanol', 'alcool', 'álcool', 'diesel', 'ipiranga', 'shell', 'petrobras', 'br mania', 'onibus', 'ônibus', 'passagem de onibus', 'metro', 'metrô', 'passagem', 'passagem aerea', 'passagem aérea', 'aviao', 'avião', 'voo', 'latam', 'gol linhas aereas', 'azul linhas aereas', 'bilhete unico', 'bilhete único', 'mecanico', 'mecânico', 'oficina', 'pneu', 'lavagem', 'lava jato', 'ipva', 'licenciamento', 'multa', 'detran', 'seguro do carro', 'seguro veicular', 'revisao', 'revisão', 'troca de oleo', 'troca de óleo', 'bike', 'patinete'],
  'Moradia': ['moradia', 'aluguel', 'condominio', 'condomínio', 'energia', 'enel', 'cemig', 'light', 'coelba', 'celpe', 'equatorial', 'luz', 'conta de luz', 'agua', 'água', 'agua e esgoto', 'sabesp', 'cagece', 'embasa', 'saneamento', 'esgoto', 'internet', 'fibra', 'wifi', 'vivo', 'claro', 'tim', 'oi', 'net', 'telefone', 'celular', 'gas', 'gás', 'gas de cozinha', 'gás de cozinha', 'botijao', 'botijão', 'iptu', 'faxina', 'diarista', 'reforma', 'material de construcao', 'material de construção', 'material de limpeza', 'produtos de limpeza', 'movel', 'móvel', 'moveis', 'móveis', 'eletrodomestico', 'eletrodoméstico', 'seguro residencial', 'financiamento imobiliario', 'financiamento imobiliário', 'prestacao da casa', 'prestação da casa', 'tv a cabo', 'sky', 'directv'],
  'Lazer': ['lazer', 'cinema', 'cinemark', 'ingresso', 'show', 'festa', 'bar', 'boteco', 'cerveja', 'balada', 'role', 'rolê', 'happy hour', 'viagem', 'passeio', 'hotel', 'pousada', 'airbnb', 'teatro', 'parque', 'parque de diversao', 'parque de diversão', 'shopping', 'jogo', 'game', 'steam', 'playstation', 'xbox', 'nintendo', 'livro', 'livraria', 'presente', 'praia', 'clube', 'futebol', 'estadio', 'estádio', 'aposta', 'apostas', 'bet', 'betano', 'sportingbet'],
  'Saúde': ['saude', 'saúde', 'farmacia', 'farmácia', 'drogaria', 'drogasil', 'droga raia', 'raia', 'pacheco', 'pague menos', 'remedio', 'remédio', 'clinica', 'clínica', 'consulta', 'consulta medica', 'consulta médica', 'exame', 'exame de sangue', 'medico', 'médico', 'dentista', 'implante dentario', 'implante dentário', 'psicologo', 'psicólogo', 'terapia', 'fisioterapia', 'fisio', 'nutricionista', 'oftalmologista', 'dermatologista', 'ortopedista', 'ginecologista', 'pediatra', 'cardiologista', 'academia', 'smart fit', 'smartfit', 'gympass', 'laboratorio', 'laboratório', 'hospital', 'plano de saude', 'plano de saúde', 'plano odontologico', 'plano odontológico', 'convenio', 'convênio', 'unimed', 'hapvida', 'amil', 'vacina', 'oculos', 'óculos', 'suplemento', 'whey', 'vitamina'],
  'Assinaturas': ['assinaturas', 'netflix', 'spotify', 'deezer', 'apple music', 'tidal', 'amazon prime', 'prime video', 'hbo', 'hbo max', 'globoplay', 'paramount', 'disney', 'disney+', 'star+', 'star plus', 'crunchyroll', 'youtube premium', 'telecine', 'looke', 'mubi', 'assinatura', 'mensalidade', 'icloud', 'google one', 'dropbox', 'kindle unlimited', 'audible', 'twitch', 'discord nitro', 'linkedin premium', 'xbox game pass', 'game pass', 'playstation plus', 'ps plus', 'notion', 'figma', 'github copilot', 'copilot', 'perplexity', 'openai', 'chatgpt', 'claude', 'canva', 'adobe', 'office 365', 'microsoft 365'],
  'Investimentos': ['investimentos', 'investimento', 'investi', 'aporte', 'tesouro direto', 'tesouro selic', 'renda fixa', 'renda variavel', 'renda variável', 'cdb', 'lci', 'lca', 'debenture', 'debênture', 'acoes', 'ações', 'fii', 'fundo imobiliario', 'fundo imobiliário', 'day trade', 'swing trade', 'ibovespa', 'b3', 'bitcoin', 'ethereum', 'cripto', 'criptomoeda', 'binance', 'nubank rendimento', 'poupanca', 'poupança', 'previdencia', 'previdência', 'corretora', 'clear', 'rico', 'toro investimentos', 'warren', 'xp investimentos'],
  'Salário': ['salario', 'salário', 'folha', 'pagamento de salario', 'pro-labore', 'holerite', 'contracheque', 'décimo terceiro', 'decimo terceiro', 'férias', 'ferias', 'freela', 'freelance', 'bico', 'comissao', 'comissão', 'bonificacao', 'bonificação', 'bonus', 'bônus', 'rendimento', 'dividendo', 'dividendos', 'auxilio', 'auxílio', 'beneficio', 'benefício', 'inss', 'aposentadoria', 'pensao', 'pensão', 'restituicao de imposto', 'restituição de imposto', 'fgts'],
  'Outros': ['shein', 'renner', 'c&a', 'cea', 'zara', 'riachuelo', 'marisa', 'hering', 'centauro', 'netshoes', 'nike', 'adidas', 'roupa', 'roupas', 'calca', 'calça', 'camisa', 'camiseta', 'vestido', 'sapato', 'tenis', 'tênis', 'bolsa', 'mochila', 'shopee', 'aliexpress', 'mercado livre', 'americanas', 'magazine luiza', 'magalu', 'casas bahia', 'ponto frio', 'submarino', 'compras online', 'papelaria', 'pet shop', 'petshop', 'veterinario', 'veterinário', 'racao', 'ração', 'salao de beleza', 'salão de beleza', 'cabeleireiro', 'manicure', 'barbearia', 'estetica', 'estética'],
};

/* O VALOR não é pista de categoria. "Energético 18,99" caía em Transporte
   porque '99' é palavra-chave do aplicativo de corrida e a normalização
   quebra "18,99" em "18 99", entregando os centavos como se fossem uma
   palavra. Preço em real quase sempre termina em ,99, então isso não era um
   caso raro: atingia todo lançamento sem palavra-chave forte no texto.

   Some com o número do VALOR, não com todo número — "chamei um 99" ainda
   precisa cair em Transporte, e 'office 365'/'b3' seguem intactos porque
   nenhum deles tem separador decimal. */
function semValorMonetario(texto: string): string {
  return texto
    .replace(/r\$\s*[\d.,]*\d/gi, ' ')
    .replace(/\d[\d.,]*\s*(?:reais|real|contos?|pila|paus?|mangos?)\b/gi, ' ')
    .replace(/(?<![\d.,])\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?(?!\d)/g, ' ')
    .replace(/(?<![\d.,])\d+[.,]\d{1,2}(?!\d)/g, ' ');
}

/* Normaliza para comparar: minúsculas, pontuação vira espaço, e o texto fica
   cercado por espaços. A comparação passa a ser por palavra inteira em vez de
   `includes` cru — antes a keyword 'max' (de HBO Max) casava dentro de
   "máxima", 'oi' dentro de "coisa" e '99' dentro de "1990", jogando o
   lançamento na categoria errada. Espaço nas pontas faz a keyword de uma
   palavra só casar no começo e no fim da frase. */
/* Dobra o acento antes de comparar. A lista fixa contornava isso repetindo
   variante a variante ('taxi' e 'táxi', 'metro' e 'metrô'), mas o nome de
   uma categoria que a PESSOA criou não tem como ser duplicado — e a
   transcrição por voz nem sempre devolve o acento, então "energetico" não
   encontrava a categoria "Energético" que existia no app.

   A remoção dos sinais vem ANTES da troca por espaço: o `[^0-9a-zà-ÿ]` não
   inclui a faixa de combinantes do NFD, e deixá-los para depois partiria
   "energético" em "energe tico". */
function normalizarParaBusca(texto: string): string {
  const semAcento = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return ' ' + semAcento.toLowerCase().replace(/[^0-9a-zà-ÿ]+/gi, ' ').trim() + ' ';
}

function contemPalavra(textoNormalizado: string, keyword: string): boolean {
  return textoNormalizado.includes(normalizarParaBusca(keyword));
}

/* ---- crédito: reconhecer intenção e casar o cartão certo ----
   Cópia da mesma extensão em supabase/functions/whatsapp-webhook (o bot já
   acerta isso bem); vigiada por __tests__/sync-parser.js pra não divergir. */

export function parseParcelas(text: string): number | null {
  /* Falado, o número da parcela vem por extenso — "parcelei em oito", "em
     três vezes" — e o resto desta função só enxerga dígito. Sem esta troca,
     o parcelamento sumia calado em todo lançamento por áudio: virava uma
     compra única pelo valor cheio, e a fatura do mês levava o tombo inteiro.
     A tabela é local, e não uma constante de módulo, porque os testes
     extraem esta função inteira do arquivo — uma constante de fora ficaria
     para trás e o teste passaria medindo outra coisa. */
  const EXTENSO: Record<string, number> = {
    dois: 2, duas: 2, tres: 3, três: 3, quatro: 4, cinco: 5, seis: 6, sete: 7,
    oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14,
    quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18,
    dezenove: 19, vinte: 20, 'vinte e quatro': 24, trinta: 30, 'trinta e seis': 36,
  };
  for (const [dezena, base] of [['vinte', 20], ['trinta', 30]] as const) {
    for (const [unidade, valor] of Object.entries({ um: 1, uma: 1, dois: 2, duas: 2, tres: 3, três: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 })) {
      EXTENSO[`${dezena} e ${unidade}`] = base + valor;
    }
  }
  /* Do mais longo pro mais curto: senão "vinte" casa antes e "vinte e quatro"
     nunca chega a ser reconhecido. */
  const palavras = Object.keys(EXTENSO)
    .sort((a, b) => b.length - a.length)
    .map((p) => p.replace(/ /g, '\\s+'))
    .join('|');
  const alvo = text.replace(new RegExp(`\\b(?:${palavras})\\b`, 'gi'), (m) =>
    String(EXTENSO[m.toLowerCase().replace(/\s+/g, ' ')])
  );

  const padroes = [
    /\bem\s+(\d{1,2})\s*x\b/i,
    /\b(\d{1,2})\s*x\b/i,
    /\bem\s+(\d{1,2})\s+vezes\b/i,
    /\b(\d{1,2})\s+vezes\b/i,
    /\bem\s+(\d{1,2})\s+parcelas?\b/i,
    /\b(\d{1,2})\s+parcelas?\b/i,
    /\bparcel(?:ei|ado|ada|ar|a)\s+em\s+(\d{1,2})\b/i,
  ];
  for (const re of padroes) {
    const m = alvo.match(re);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 2 && n <= 36) return n;
    }
  }
  return null;
}

/** "no crédito", "cartão de crédito", "parcelei", "3x", "5 vezes" — sinais de que a compra foi no cartão, não em débito/pix. */
export function ehIntencaoCredito(text: string): boolean {
  if (/\b(?:recebi|recebido|entrou|creditado|dep[oó]sito|reembolso)\b/i.test(text)
    && !/\b(?:paguei|comprei|gastei|parcelei)\b/i.test(text)) return false;
  /* Débito dito com todas as letras encerra a conversa antes de qualquer
     outra regra: "no cartão de débito" casava com a regra de "no cartão" e
     ia parar na fatura do crédito. */
  if (/\bd[eé]bito\b/i.test(text)) return false;

  /* A palavra "crédito" sozinha basta. A regra antiga exigia a preposição
     "no" grudada nela, e por isso mandava pro débito as formas mais curtas,
     que são justamente as que a pessoa usa quando manda áudio ou escreve com
     pressa: "Almoço crédito C6", "Chip de 22 reais, Crédito, C6",
     "Crédito Almoço 20 reais". Todas foram lançadas errado. */
  if (/\bcr[eé]dito\b/i.test(text)) return true;

  if (/\bno\s+(?:cr[eé]dito|cart[aã]o)\b/i.test(text)) return true;
  if (/\bcart[aã]o\s+de\s+cr[eé]dito\b/i.test(text)) return true;
  if (/\bparcel(?:ei|ado|ada|ar|a)\b/i.test(text)) return true;
  if (/\b\d+\s*x\b/i.test(text)) return true;
  if (/\b\d+\s*vezes\b/i.test(text)) return true;
  /* Parcelamento só existe no crédito, então achar parcela JÁ é dizer que é
     crédito. As regras acima cobriam "3x" e "em 3 vezes" mas não "em 12
     parcelas" nem parcela falada por extenso — e como registrarLancamento só
     procura parcelas DENTRO do ramo de crédito, o parcelamento era descartado
     em silêncio: "TV 2500 em 12 parcelas" virava uma saída única de R$ 2.500
     fora da fatura. Delegar pro parseParcelas mantém as duas decisões
     concordando sempre, em vez de duas listas de padrões pra divergir. */
  if (parseParcelas(text) !== null) return true;
  return false;
}

type CartaoBusca = { id: string; name: string; bank: string; wallet_id?: string | null };

/** Acha o cartão citado no texto pelo nome que o usuário deu a ele ou pelo banco ("Nubank", "Itaú Click", "no Inter"). */
export function matchCardByText(text: string, cards: CartaoBusca[]): CartaoBusca | null {
  const norm = (s?: string | null) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const alvo = norm(text);
  const contem = (s?: string | null) => !!s?.trim() && new RegExp(`(?<![\\p{L}\\d])${norm(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'u').test(alvo);
  const nomes = cards.filter(c => contem(c.name));
  // Nomes completos mais específicos prevalecem sobre o nome-base do banco.
  const especificos = nomes.filter(c => !nomes.some(outro => outro !== c && norm(outro.name).includes(norm(c.name)) && outro.name.length > c.name.length));
  if (especificos.length > 1) return null;
  if (especificos.length === 1) {
    const escolhido = especificos[0];
    // Um nome completo não pode ocultar a menção a outro banco.
    if (cards.some(c => norm(c.bank) !== norm(escolhido.bank) && contem(c.bank))) return null;
    if (norm(escolhido.name) === norm(escolhido.bank) && cards.filter(c => norm(c.bank) === norm(escolhido.bank)).length > 1) return null;
    return escolhido;
  }
  const bancos = cards.filter(c => contem(c.bank));
  if (bancos.length) return bancos.length === 1 ? bancos[0] : null;
  const partes = cards.filter(c => c.name.split(/\s+/).filter(p => p.length >= 4).some(contem));
  return partes.length === 1 ? partes[0] : null;
}

type CarteiraBusca = { id: string; name: string };

/** Remove só a referência ancorada ao cartão, nunca o nome da loja solto. */
export function limparReferenciaCartao(text: string, card: CartaoBusca): string {
  const original = text.normalize('NFC');
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  /* Decisão L (28/11): "da/do/de" entre as palavras do nome ("C6 da empresa") é o mesmo cartão. */
  const nomes = [card.name, card.bank].filter(Boolean).sort((a, b) => b.length - a.length)
    .map(n => norm(n).trim().split(/\s+/).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s+(?:(?:da|do|de)\\s+)?')).join('|');
  const re = new RegExp(`\\b(?:credito|cartao)(?:\\s+(?:de|do|da|no|na))?\\s+(?:${nomes})(?![\\p{L}\\d])`, 'gu');
  let resultado = original;
  for (const m of [...norm(original).matchAll(re)].reverse()) {
    resultado = resultado.slice(0, m.index) + 'crédito' + resultado.slice(m.index! + m[0].length);
  }
  return resultado;
}

/**
 * Fala de dinheiro ENTRANDO com intenção de crédito ("X de 40 no crédito",
 * "devolução de 80 no cartão C6"). Entrada no cartão não existe no Grana.
 * (autor, 26/09/2026): nenhuma entrada grava essa fala, ela vai para a
 * revisão. O tipo é lido SEM o nome do cartão citado: um cartão chamado
 * "Salário" não faz de uma compra uma entrada. "Recebi um crédito de 500" não
 * é intenção de crédito e continua entrada. Uma regra só para a voz (app e widget) e o destino da fala na tela; cópia em `supabase/functions/_shared/interpretar-lancamento.ts` (Granabô), travada pelo `sync-parser`.
 */
export function entradaComIntencaoDeCredito(text: string, cards: CartaoBusca[]): boolean {
  /* "Reembolso" tira a frase de `ehIntencaoCredito`, que serve para decidir
     COMPRA no cartão. Aqui a pergunta é outra: a fala põe dinheiro entrando
     no cartão? "reembolso de 40 da farmácia no crédito" põe, e era gravada
     como entrada pelo Granabô e pelo widget (autor, 15/10/2026: "Os dois
     fazem o mesmo: mandar para revisão."). "Recebi um crédito de 500" não
     cita cartão e continua entrada. */
  const citaCartao = !/\bd[eé]bito\b/i.test(text) &&
    /\b(?:no|na|pelo|pela)\s+(?:cr[eé]dito|cart[aã]o)\b|\bcart[aã]o\s+de\s+cr[eé]dito\b/i.test(text);
  if (!ehIntencaoCredito(text) && !citaCartao) return false;
  const cartao = matchCardByText(text, cards);
  return guessTypeFromText(cartao ? limparReferenciaCartao(text, cartao) : text) === 'in';
}

export function citaCartaoComoForma(texto: string, cartoes: CartaoBusca[]): boolean {
  const alvo = normalizarParaBusca(texto);
  if (cartoes.some(({ name, bank }) => [name, bank].some((nome) => nome?.trim() &&
    ['no', 'na', 'pelo', 'pela', 'via', 'em'].some((preposicao) => contemPalavra(alvo, preposicao + ' ' + nome))))) {
    return true;
  }
  const cartao = matchCardByText(texto, cartoes);
  if (!cartao) return false;
  return [cartao.name, cartao.bank].some((nome) => {
    const limpo = (nome ?? '').trim();
    return !!limpo && contemPalavra(alvo, limpo) && guessCategoryFromText(limpo).name === 'Outros';
  });
}

function normalizarNomeCarteira(texto: string): string {
  return normalizarParaBusca(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Onde a fala cita uma carteira: o índice logo depois de "carteira " ou
 * "conta ", já pulando "corrente", "poupança" ou "digital". "Conta" só é
 * carteira quando não é conta a pagar: "conta de luz", "conta do cartão" e
 * "conta a pagar" ficam de fora, a menos que venham depois de "na", "pela",
 * "numa" ("na conta do Nubank" continua sendo carteira). Achado B2 de
 * 26/09/2026: "conta de luz 180 vence dia 10" perguntava "Qual carteira?".
 * Mesma regra na voz (app e widget) e no Granabô.
 */
export function mencoesDeCarteira(text: string): number[] {
  const inicios: number[] = [];
  for (const m of text.matchAll(/\b(carteira|conta)\s+(?=[\p{L}\d])/giu)) {
    let inicio = m.index! + m[0].length;
    if (m[1].toLowerCase() === 'conta') {
      const depois = text.slice(inicio);
      const comPreposicao = /(?:^|\s)(?:na|pela|numa|nessa|nesta|minha)\s+$/iu.test(text.slice(0, m.index));
      if (!comPreposicao && /^(?:de|do|da|dos|das|a\s+pagar|a\s+receber|pra\s+pagar|para\s+pagar)(?![\p{L}\d])/iu.test(depois)) continue;
      const tipo = /^(?:corrente|poupan[cç]a|digital)\s+(?=[\p{L}\d])/iu.exec(depois);
      if (tipo) inicio += tipo[0].length;
    }
    inicios.push(inicio);
  }
  return inicios;
}

/** A fala cita alguma carteira? Ver `mencoesDeCarteira`. */
export function citaCarteira(text: string): boolean {
  return mencoesDeCarteira(text).length > 0;
}

/** Encontra nomes personalizados somente quando a fala os ancora em "carteira" ou "conta". */
export function matchWalletByText(text: string, wallets: CarteiraBusca[]): CarteiraBusca | null {
  const alvo = normalizarNomeCarteira(text);
  const ordenadas = [...wallets].sort((a, b) => b.name.length - a.name.length);
  const encontradas = new Map<string, CarteiraBusca>();
  // A preferência pelo nome longo vale por menção, não pela frase inteira.
  for (const inicio of mencoesDeCarteira(alvo)) {
    const trecho = alvo.slice(inicio);
    const candidatas = ordenadas.filter(wallet => {
      const nome = normalizarNomeCarteira(wallet.name);
      return !!nome && new RegExp(`^${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'u').test(trecho);
    });
    if (!candidatas.length) return null;
    const melhor = candidatas[0];
    if (candidatas.filter(w => normalizarNomeCarteira(w.name) === normalizarNomeCarteira(melhor.name)).length > 1) return null;
    encontradas.set(melhor.id, melhor);
  }
  return encontradas.size === 1 ? [...encontradas.values()][0] : null;
}

export function limparReferenciaCarteira(text: string, walletName: string): string {
  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const escaped = norm(walletName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* T2 (28/11): a preposição que apresenta a carteira sai junto ("na carteira
     Casa"), para não sobrar "Na" no nome do lançamento. */
  const re = new RegExp(`(?:(?:na|no|da|do|de|em|pela|pelo|para|pra|pro)\\s+)?\\b(?:carteira|conta)\\s+(?:(?:corrente|poupanca|digital)\\s+)?${escaped}(?![\\p{L}\\d])`, 'gu');
  // Busca sem acento, preservando a grafia do restante da descrição.
  const chars = Array.from(text.normalize('NFC'));
  const original = chars.join('');
  return original.replace(/(?:(?<![\p{L}\d])(?:na|no|da|do|de|em|pela|pelo|para|pra|pro)\s+)?\b(?:carteira|conta)\s+[^\n]+/giu, trecho => {
    const match = re.exec(norm(trecho));
    re.lastIndex = 0;
    return match ? trecho.slice(0, match.index) + ' ' + trecho.slice(match.index + match[0].length) : trecho;
  }).replace(/\s{2,}/g, ' ').trim();
}

/* ---- boleto: reconhecer intenção e a data de vencimento ----
   Cópia da mesma extensão em supabase/functions/whatsapp-webhook; vigiada
   por __tests__/sync-parser.js pra não divergir. */

/** Só vira boleto se a pessoa disser explicitamente — "paguei a luz" sozinho continua sendo um lançamento normal, não uma conta a programar. */
export function ehIntencaoBoleto(text: string): boolean {
  // Pagamento concluído é saída, não uma nova dívida com data inventada.
  if (/\b(?:paguei|quitei|liquidei)\b|\bboleto\s+(?:j[áa]\s+)?pago\b/i.test(text) && !/\bn[ãa]o\s+(?:paguei|quitei|liquidei)\b/i.test(text)) return false;
  return (
    /\bboletos?\b/i.test(text) ||
    /\bvencimento\b/i.test(text) ||
    /\bvence\s+(?:dia|em|no|dessa|hoje|amanh[ãa])(?![\p{L}\d])/iu.test(text) ||
    /\bconta\s+a\s+pagar\b/i.test(text)
  );
}

export function parseDiaVencimento(
  text: string,
  sugerirSeAusente = true,
  semVencimento?: (texto: string) => void,
): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const valida = (y: number, m: number, d: number) => {
    const data = new Date(y, m - 1, d);
    return data.getFullYear() === y && data.getMonth() === m - 1 && data.getDate() === d ? iso(data) : '';
  };
  const hoje = new Date();
  const palavras: Record<string, number> = {
    um: 1, uma: 1, dois: 2, duas: 2, tres: 3, três: 3, quatro: 4, cinco: 5,
    seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
    treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16,
    dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30,
  };
  const numero = (s: string) => /^\d+$/.test(s) ? Number(s) :
    s.split(/\s+e\s+/).reduce((n, p) => n + (palavras[p] ?? NaN), 0);
  const t = text.toLowerCase();
  const lido = (trecho: RegExpMatchArray, data: string) => {
    const inicio = trecho.index!;
    semVencimento?.(text.slice(0, inicio) + ' ' + text.slice(inicio + trecho[0].length));
    return data;
  };
  const dataCompleta = t.match(/(?<!\d)(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?(?!\d)/);
  if (dataCompleta) {
    let y = dataCompleta[3] ? Number(dataCompleta[3]) : hoje.getFullYear();
    if (y < 100) y += 2000;
    return lido(dataCompleta, valida(y, Number(dataCompleta[2]), Number(dataCompleta[1])));
  }
  const relativa = t.match(/\bvence\s+(hoje|amanh[ãa]|em\s+(.+?)\s+dias?)(?![\p{L}\d])/iu);
  if (relativa) {
    const dias = relativa[1] === 'hoje' ? 0 : /^amanh/.test(relativa[1]) ? 1 : numero(relativa[2]);
    if (!Number.isFinite(dias) || dias < 0 || dias > 365) return lido(relativa, '');
    hoje.setDate(hoje.getDate() + dias);
    return lido(relativa, iso(hoje));
  }
  const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const nomeMes = t.match(/\b(\d{1,2})\s+de\s+([a-zç]+)(?:\s+de\s+(\d{4}))?/);
  if (nomeMes) {
    const m = meses.indexOf(nomeMes[2]) + 1;
    if (!m) return '';
    return lido(nomeMes, valida(nomeMes[3] ? Number(nomeMes[3]) : hoje.getFullYear(), m, Number(nomeMes[1])));
  }
  const numerais = Object.keys(palavras).join('|');
  const diaSolto = t.match(new RegExp(`\\bdia\\s+(\\d{1,2}|(?:${numerais})(?:\\s+e\\s+(?:${numerais}))?)(?![\\p{L}\\d])`, 'u'));
  if (diaSolto) {
    const dia = numero(diaSolto[1]);
    if (semVencimento && /^[.,]\d/.test(t.slice(diaSolto.index! + diaSolto[0].length))) return '';
    if (dia < 1 || dia > 31 || !Number.isFinite(dia)) return lido(diaSolto, '');
    const mesAlvo = dia < hoje.getDate() ? hoje.getMonth() + 1 : hoje.getMonth();
    const primeiro = new Date(hoje.getFullYear(), mesAlvo, 1);
    return lido(diaSolto, valida(primeiro.getFullYear(), primeiro.getMonth() + 1, dia));
  }
  // Uma data explicitamente mencionada, mas ilegível, exige revisão.
  if (!sugerirSeAusente || /\b(?:vence|vencimento|dia)\b/.test(t)) return '';
  hoje.setDate(hoje.getDate() + 5);
  return iso(hoje);
}

/**
 * Forma de pagamento dita na frase.
 *
 * `transactions.payment_method` aceita 'debit' | 'credit' | 'pix' | 'cash'
 * desde sempre, mas o lançamento por voz do app não gravava nada: dizer "no
 * pix" era ouvido, entrava na descrição e sumia. Quem lança pelo WhatsApp já
 * tinha isto; quem lançava por voz no app, não.
 *
 * Crédito NÃO sai daqui: quem decide é `ehIntencaoCredito`, que já sabe
 * recusar "cartão de débito" e "recebi um crédito de 500". Misturar as duas
 * decisões faria uma desfazer a outra.
 *
 * Cópia da mesma função em supabase/functions/whatsapp-webhook, vigiada por
 * __tests__/sync-parser.js.
 */
export function parseFormaPagamento(text: string): string | null {
  const t = text.toLowerCase();
  /* Débito antes de pix: "paguei no débito e o resto no pix" é raro, mas
     quando aparecem os dois vale o primeiro dito. */
  const iDebito = t.search(/\bd[ée]bito\b/);
  const iPix = t.search(/\bpix\b/);
  const iDinheiro = t.search(/\b(?:dinheiro|esp[ée]cie)\b/);

  const achados = [
    { forma: 'debit', i: iDebito },
    { forma: 'pix', i: iPix },
    { forma: 'cash', i: iDinheiro },
  ].filter((a) => a.i >= 0);

  if (achados.length === 0) return null;
  achados.sort((a, b) => a.i - b.i);
  return achados[0].forma;
}

/**
 * "Todo mês" — a série que se repete sozinha (ver lib/recorrencia.ts).
 *
 * O app gravava `recurring: false` fixo no lançamento por voz de crédito e de
 * boleto, então "aluguel 1500 todo mês" virava um lançamento avulso e a pessoa
 * redigitava todo mês uma coisa que ela já tinha dito que repetia.
 *
 * A lista é curta de propósito, e o motivo é assimetria de dano: marcar
 * recorrência à toa cria dinheiro que não existe nos meses seguintes — o
 * mesmo tipo de erro de um valor errado. Não marcar só custa redigitar. Por
 * isso "mensalidade" e "assinatura" ficaram de fora: são substantivos que
 * descrevem o gasto ("academia mensalidade 89,90"), não um pedido de repetir.
 * Só entra quem disse com todas as letras que repete.
 *
 * Semana e dia também ficam de fora, e não por esquecimento: o modelo de
 * recorrência do app é mensal. Marcar "toda semana" como mensal seria dar uma
 * resposta errada em vez de nenhuma.
 */
export function recorrenciaNegada(text: string): boolean {
  return /\b(?:n[ãa]o|sem)\s+(?:(?:ser|[ée]|vai|deve|quero|precisa|que|se)\s+)*(?:recorrente|repita|repete|repetir|recorr[êe]ncia)\b/i.test(text);
}

export function parseRecorrencia(text: string): boolean {
  const t = text.toLowerCase();
  /* "Parcelado em 3x" é uma série FECHADA de três linhas, criada de uma vez —
     o oposto de uma série aberta. Dizer as duas coisas é contradição, e o
     parcelamento é o mais específico dos dois. */
  if (parseParcelas(text) !== null) return false;
  if (recorrenciaNegada(t)) return false;
  return /\btod[oa]s?\s+(?:o\s+|os\s+)?m[êe]s(?:es)?\b|\bcada\s+m[êe]s\b|\bmensalmente\b|\brecorrente\b|\bse\s+repete\b|\bque\s+repete\b|\brepete\s+tod[oa]\s+m[êe]s\b/.test(t);
}

/* `extras` são as categorias que o usuário criou no gerenciador do app
   (fetchCategories(), filtradas por `!is_default`). Ordem única de precedência
   (lote 8, 27/11/2026): nome completo da categoria dito (padrão ou criada pela
   pessoa, maior nome vence) -> palavra-chave nativa (maior comprimento) ->
   categoria criada por palavra -> Outros. */
export function guessCategoryFromText(
  text: string,
  extras: { name: string; color: string }[] = []
): { name: string; color: string } {
  const semValor = semValorMonetario(text);
  const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ').trim();
  const alvoNome = ` ${chave(semValor)} `;
  let dita: { name: string; color: string } | null = null;
  for (const c of [...extras, ...CATEGORIES]) {
    const nome = chave(c.name);
    if (nome && alvoNome.includes(` ${nome} `) && (!dita || nome.length > chave(dita.name).length)) {
      dita = { name: c.name, color: c.color };
    }
  }
  if (dita) return dita;

  const alvo = normalizarParaBusca(semValor);
  let bestName: string | null = null;
  /* Não para na primeira categoria com QUALQUER palavra batendo: uma
     palavra-chave curta e genérica ("mercado", em Alimentação) vencia uma
     mais específica que também batia ("mercado livre", em Outros) só porque
     a categoria dela vem antes na declaração — "compra Mercado Livre 120
     reais" virava Alimentação (achado do Codex, 19/09/2026, revisando o
     código). Agora fica com o match de palavra-chave MAIS LONGA, seja qual
     for a ordem das categorias. */
  let bestKeywordLen = -1;

  for (const [catName, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const kw of keywords) {
      const kwNormalizada = normalizarParaBusca(kw);
      if (kwNormalizada.length > bestKeywordLen && alvo.includes(kwNormalizada)) {
        bestName = catName;
        bestKeywordLen = kwNormalizada.length;
      }
    }
  }

  if (!bestName) {
    const extra = extras.find((c) => contemPalavra(alvo, c.name));
    if (extra) return extra;
  }

  return (
    CATEGORIES.find((c) => c.name === bestName) ||
    CATEGORIES.find((c) => c.name === 'Outros') ||
    CATEGORIES[0]
  );
}

/**
 * A categoria do texto, com `Outros` aceito quando foi dito ou aprendido.
 * `guessCategoryFromText` devolve "Outros" nesse caso, e nenhum lançamento é
 * gravado em "Outros" ou em categoria padrão sem a pessoa escolher (decisão
 * do autor de 26/09/2026): toda entrada pergunta "Qual categoria?". É a mesma
 * regra da voz (`lib/widget-voz-task.ts`), do colar, do QR, da foto da nota e
 * da importação de extrato. Fica fora das cópias do servidor de propósito
 * (`__tests__/sync-parser.js` compara só `guessCategoryFromText`).
 */
export function categoriaReconhecida(
  text: string,
  extras: { name: string; color: string }[] = [],
  apelidos: { chave: string; valor: string }[] | null = [],
): { name: string; color: string } | null {
  const { categoria, doApelido } = decidirCategoria(text, apelidos, extras);
  if (categoria?.name === 'Outros' && !doApelido && !mencionaCategoria(text, 'Outros')) return null;
  return categoria;
}

/** Na voz, a palavra inteira confirma o palpite em "Outros". */
export function mencionaCategoriaOutros(text: string): boolean {
  return contemPalavra(normalizarParaBusca(text), 'Outros');
}

/** Confirma se o nome completo da categoria aparece na fala (sem valor monetário). */
export function mencionaCategoria(text: string, nomeCategoria: string): boolean {
  const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ').trim();
  const nome = chave(nomeCategoria);
  return !!nome && ` ${chave(semValorMonetario(text))} `.includes(` ${nome} `);
}

/** A categoria que a pessoa deixou marcada na tela, pelo nome exato, ou
    `null` se nenhuma. "Outros" escolhido de propósito vale. */
export function categoriaEscolhida(
  nome: string,
  extras: { name: string; color: string }[] = []
): { name: string; color: string } | null {
  const alvo = nome.trim();
  if (!alvo) return null;
  return CATEGORIES.find((c) => c.name === alvo) ?? extras.find((c) => c.name === alvo) ?? null;
}

/** O pedido, com o mesmo título que a voz usa ("Qual categoria?"). */
export const PERGUNTA_CATEGORIA = {
  titulo: 'Qual categoria?',
  texto: 'Escolha a categoria antes de salvar.',
};

/* Marcadores de saída, conferidos ANTES dos de entrada. A ordem importa:
   "paguei o salário do estagiário" tem 'salário' (entrada) e 'paguei'
   (saída) na mesma frase, e o verbo que a pessoa escolheu diz mais sobre a
   direção do dinheiro do que o substantivo. */
const MARCADORES_SAIDA = [
  'gastei', 'gastando', 'gasta', 'gasto', 'paguei', 'pagamento de', 'pagando',
  'comprei', 'compra', 'comprando', 'torrei', 'queimei', 'desembolsei', 'desembolso',
  'debitado', 'débito', 'debito', 'debitaram', 'saiu', 'saída', 'saida', 'saiu da conta',
  'enviei', 'enviado', 'transferi', 'pix enviado', 'fiz um pix', 'dei um pix',
  'mandei', 'assinei', 'investi', 'apliquei', 'financiei', 'financiamento',
  'parcelei', 'quitei', 'quitação', 'boleto pago', 'paguei boleto', 'cobraram',
  'cobrança', 'cobranca', 'rachei a conta', 'dividi a conta',
];

const MARCADORES_ENTRADA = [
  'recebi', 'recebeu', 'recebido', 'recebida', 'você recebeu', 'voce recebeu',
  'entrou', 'entrada', 'caiu', 'caiu na conta', 'pingou', 'creditado', 'crédito de', 'credito de',
  'depósito', 'deposito', 'depositado', 'depositaram', 'transferência recebida', 'transferencia recebida',
  'pix recebido', 'estorno', 'reembolso', 'reembolsaram', 'devolução', 'devolucao',
  'devolveram', 'me devolveram', 'me pagaram', 'cashback', 'ganhei', 'ganhei na loteria',
  'prêmio', 'premio', 'vendi', 'venda', 'salário', 'salario', 'freela', 'comissão', 'comissao',
  'bonificação', 'bonificacao', 'bônus', 'bonus', 'rendimento', 'dividendo', 'restituição',
  'restituicao', 'resgatei',
];

export function tipoMencionadoNaFala(text: string): TxType | undefined {
  const alvo = normalizarParaBusca(text);
  if (MARCADORES_SAIDA.some((h) => contemPalavra(alvo, h))) return 'out';
  if (MARCADORES_ENTRADA.some((h) => contemPalavra(alvo, h))) return 'in';
}

export function guessTypeFromText(text: string): TxType {
  const alvo = normalizarParaBusca(text);
  if (MARCADORES_SAIDA.some((h) => contemPalavra(alvo, h))) return 'out';
  if (MARCADORES_ENTRADA.some((h) => contemPalavra(alvo, h))) return 'in';
  return 'out';
}

export function guessAmountFromText(text: string): number {
  const normalizado = normalizarTexto(text);

  /* Os grupos de captura terminam em `\d` de propósito (`[\d.,]*\d`, não
     `[\d.,]+`). Com `+` a captura era gulosa e engolia a vírgula da FRASE
     que vinha logo depois do valor: em "mercado R$ 5,50, alimentação" ela
     capturava "5,50," e o parseAmount lia a ÚLTIMA vírgula como separador
     decimal — R$ 5,50 virava R$ 550,00, cem vezes o valor certo. */

  // "R$ 1.250,90" — quando o cifrão está lá, é o sinal mais confiável.
  const comCifrao = normalizado.match(/r\$\s*([\d.,]*\d)/i);
  if (comCifrao) return parseAmount(comCifrao[1]);

  // "350 reais", "120 conto", "50 pila" — em fala e em mensagem informal o
  // cifrão quase nunca aparece; a moeda vem por extenso depois do número.
  const comMoeda = normalizado.match(new RegExp(`([\\d.,]*\\d)\\s*(?:${MOEDA})\\b`, 'i'));
  if (comMoeda) return parseAmount(comMoeda[1]);

  // "150,00" / "1.250,50" — número com centavos explícitos.
  const comCentavos = normalizado.match(/(?<![\d.,])(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+,\d{1,2})(?!\d)/);
  if (comCentavos) return parseAmount(comCentavos[1]);

  // "mercado 50" / "50 no mercado" — último recurso: qualquer número solto.
  // Fica por último de propósito, para não roubar a vez de "99" em "99 Pop"
  // ou de um número que faça parte do nome do estabelecimento.
  /* O fim do número é reconhecido por lookahead, e pontuação também fecha.
     Antes exigia espaço ou fim de frase (`(?:\s|$)`), então um número colado
     numa vírgula não era valor nenhum: "mercado 30, alimentação" — que é
     exatamente o formato que o app ensina no lançamento por voz — devolvia
     R$ 0 e o lançamento morria pedindo o valor de novo. Continua sendo
     lookahead (não consumo) pra não atrapalhar outra regra que venha depois.
     O grupo termina em `\d` pela mesma razão das capturas acima. */
  /* O `-?` fica FORA do grupo capturado: um hífen solto antes do número é
     ruído a pular, não sinal a preservar — o tipo (entrada/saída) já vem de
     verbo/palavra-chave em `guessTypeFromText`, nunca do sinal do texto.
     Sem isto, "mercado -100" e "recebi -100" não achavam número nenhum e
     caíam em "não encontrei o valor" à toa (achado do Codex, 19/09/2026,
     P2) — o dígito depois do hífen simplesmente não era o começo de nada
     que a regra reconhecesse. */
  const solto = normalizado.match(/(?:^|\s)-?(\d[\d.]*\d|\d)(?=[\s,;:!?]|$)/);
  if (solto) return parseAmount(solto[1]);

  return 0;
}

/* Verbos e locuções que abrem a frase sem descrever nada ("gastei 50 no bar",
   "caiu 1500 do cliente"). Só valem no início — "vendi" no meio de uma frase
   pode ser parte do nome. */
/* Duas famílias aqui:
   1. Verbos que descrevem o gasto sem nomeá-lo ("gastei 50 no bar").
   2. Aberturas IMPERATIVAS, que é como se dita pro app em voz alta
      ("anota aí, mercado 30", "registra 50 de gasolina"). Sem elas o
      lançamento saía chamado "Anota aí mercado" — apareceu em 50 mil casos
      do corpus gerado, um quinto de tudo que foi testado.

   As ambíguas exigem o "aí" pra serem removidas: "bota" e "marca" também são
   substantivos ("bota 200 reais" pode ser o calçado que custou 200), então
   só somem quando vêm no formato inequívoco de comando.

   Termina em `(?![a-zà-ÿ0-9])` e não em `\b`: no JavaScript o `\b` só enxerga
   [A-Za-z0-9_] como letra, então depois do "í" de "aí" ele não fecha
   fronteira nenhuma. Com `\b` a regra casava só "anota", sobrava " aí", o
   CONECTOR_INICIAL comia o "a" solto, e a descrição saía "Í mercado". */
const VERBOS_INICIAIS =
  /^(?:(?:voc[êe]\s+)?(?:gastou|pagou|comprou|transferiu|recebeu|enviou)|me\s+pagaram|gastei|gasto|paguei|pagamento|comprei|compra|torrei|coloquei|investi|apliquei|recebi|recebido|ganhei|entrou|caiu|vendi|transferi|mandei|enviei|assinei|custou|saiu|foi|foram|(?:anota|anote|registra|registre|lan[çc]a|lance|adiciona|adicione)(?:\s+a[íi])?|(?:bota|bote|coloca|marca|marque|p[oõ]e)\s+a[íi])(?![a-zà-ÿ0-9])[\s,]*/i;
/* Conectores que sobram grudados nas pontas depois que o valor sai. */
const CONECTOR = '(?:de|do|da|dos|das|no|na|nos|nas|em|com|para|pra|pro|por|a|o|um|uma)';
/* `(?![a-zà-ÿ0-9])` e não `\b`, pela terceira vez neste arquivo: no JavaScript
   o `\b` só enxerga [A-Za-z0-9_] como letra, então entre o "a" e o "ç" de
   "açougue" ele acha uma fronteira que não existe. O conector "a" casava, era
   removido, e "gastei 7 reais no açougue" virava um lançamento chamado
   "Çougue". Vale pra toda descrição que comece com vogal seguida de letra
   acentuada — açaí, ação, aí, ávido. */
const CONECTOR_INICIAL = new RegExp(`^${CONECTOR}(?![a-zà-ÿ0-9])\\s*`, 'i');
const CONECTOR_FINAL = new RegExp(`\\s+${CONECTOR}$`, 'i');

/* ── Muletas de fala ───────────────────────────────────────────────────────
 *
 * Transcrição de áudio não vem limpa: o Whisper escreve o "é...", o "então" e
 * o "né" junto com o lançamento. Nenhum deles descreve nada, e sem tirá-los o
 * gasto era salvo com nome de conversa — "Ah mercado né", "Peraí mercado
 * valeu". Num corpus de 16 mil frases faladas, era a causa de todas as falhas
 * de descrição fora as duas acima.
 *
 * Só valem nas PONTAS. No meio da frase uma dessas palavras pode ser parte do
 * nome, e a lista foi podada com o mesmo critério: "bom" ficou de fora por
 * causa de "Bom Prato", "pera" por causa da fruta (só "peraí" entra), "beleza"
 * só é muleta no fim.
 *
 * O vocativo ("mano", "véi", "cara") exige vírgula pra sumir. Sem essa
 * exigência, "Mano do Açaí" — franquia de verdade — virava um lançamento
 * chamado "Açaí". Mesmo critério que VERBOS_INICIAIS já usa pra "bota aí":
 * a palavra ambígua só é comando quando vem na forma inequívoca.
 */
const MULETA_INICIAL =
  /^(?:(?:[ée]|eh|ahn?|hum|hmm|ó|opa|olha(?:\s+s[óo])?|ent[aã]o|tipo(?:\s+assim)?|assim|enfim|deixa\s+eu\s+ver|pera[íi]|pera\s+a[íi])(?![a-zà-ÿ0-9'-])[\s,.:;]*|(?:mano|v[ée]i|cara)\s*[,.:;]\s*)/i;
const MULETA_FINAL =
  /[\s,.:;-]+(?:n[ée]|t[áa](?:\s+(?:ok|certo))?|ok(?:ay)?|beleza|blz|valeu|vlw|pronto|viu|certo|s[óo]\s+isso|[ée]\s+isso|obrigad[oa]|por\s+favor|pfv|a[íi]|ent[aã]o)(?![a-zà-ÿ0-9])$/i;
/* Restos de valor colados nas pontas: "luz 210" -> "luz", "350 reais x" -> "x".
   VALOR_FINAL tem um `(?<![a-zà-ÿ])` antes do dígito que VALOR_INICIAL não
   precisa: âncorado em `^`, nunca há uma letra antes pra checar. Sem esse
   lookbehind, "...da C6," virava "...da C" — `[\d.,]` inclui vírgula (pensada
   pra grupo de milhar tipo "1.234,56"), então o "6," no fim de "C6," casava
   como se fosse um valor solto, mesmo colado numa letra que não tem nada a
   ver com dinheiro (mesma causa-raiz do bug já corrigido na regra 3 de
   guessDescFromText, só que nesta função, chamada por TODAS as regras). */
const VALOR_INICIAL = new RegExp(`^(?:r\\$\\s*)?\\d[\\d.,]*\\s*(?:${MOEDA})?\\b\\s*`, 'i');
const VALOR_FINAL = new RegExp(`\\s*(?:r\\$\\s*)?(?<![a-zà-ÿ\\d])\\d[\\d.,]*\\s*(?:${MOEDA})?$`, 'i');
/* Forma de pagamento mencionada solta no fim da frase — "Mercado 50 no pix",
   "Farmácia 30 no débito" — não é parte do nome do lançamento. */
/* O `(?:\s+d[aeo]\s+\S+)?` no fim cobre "no crédito DA C6", "no cartão DO
   Nubank" — a forma como se cita o cartão em voz alta. Sem isso a regra só
   casava com a forma de pagamento no fim exato da frase, e "Almoço 30 no
   crédito da C6" virava a descrição "Almoço no crédito da c6". No WhatsApp
   isso ficava meio escondido porque `limparReferenciaCartao` apagava o nome
   do cartão depois — mas só quando o cartão era encontrado no cadastro, e
   nunca no lançamento por voz DENTRO do app, que não passa por lá. */
/* A preposição é OPCIONAL, e essa foi a maior fonte de nome sujo do corpus
   gerado: "Academia 39,90 pix", "Cinema 89,90 débito", "Mercado 120 crédito"
   — a forma mais curta, que é justamente a que se digita com pressa e a que
   sai de transcrição de áudio — não casava com nada e ia inteira pro nome do
   lançamento ("Academia pix"). Junto entram o "é" ("Chaveiro 120 é boleto") e
   "conta a pagar", pelo mesmo motivo: já viraram `payment_method` ou uma
   linha em `bills`, então repetir no nome é ruído. */
const FORMA_PAGAMENTO_FINAL =
  /\s+(?:[ée]\s+)?(?:(?:no|na|via|em|de|pago\s+(?:no|na|em|com))\s+)?(?:pix|dinheiro|esp[ée]cie|cart[aã]o|d[ée]bito|cr[ée]dito|boletos?|conta\s+a\s+pagar)(?:\s+d[aeo]\s+\S+)?$/i;

/* "Parcelado em 3x", "em 12 parcelas" — o número de parcelas já foi extraído
   pra `installments`, e a série de linhas criada a partir dele. Sem tirar
   daqui, cada uma das três parcelas nascia chamada "Mercado parcelado em 3x". */
const PARCELAMENTO_FINAL =
  /\s+(?:parcel(?:ei|ado|ada|ar|a)(?:\s+em)?\s+\d{1,2}(?:\s*x)?|(?:em\s+)?\d{1,2}\s*(?:x|vezes|parcelas?))\s*$/i;

/* "Vence dia 10", "vencimento 25/12" — a data já foi extraída pra `due_date`
   pelo parseDiaVencimento do bot. Sem tirar daqui, a conta a pagar nascia
   chamada "Conta de luz boleto que vence dia". */
const VENCIMENTO_FINAL =
  /\s+(?:(?:(?:que|e)\s+)?(?:vencimento|vencendo|vence|venc\.?)\s*(?:em|no|na|dia|pro\s+dia)?\s*(?:\d{1,2}(?:[\/-]\d{1,2}(?:[\/-]\d{2,4})?)?)?|(?:(?:para|pra|pro|no)\s+(?:o\s+)?)?dia\s+\d{1,2}(?:[\/-]\d{1,2}(?:[\/-]\d{2,4})?)?)\s*$/i;

/* "Todo mês" diz COMO o lançamento se repete, não o que ele é — sem tirar
   daqui, a série virava um gasto chamado "Aluguel todo mês", e o nome errado
   se repetia em cada ocorrência gerada. Vale em qualquer posição da frase:
   tanto "aluguel 1500 todo mês" quanto "todo mês pago aluguel 1500". */
const MARCA_RECORRENCIA =
  /(?:^|\s)(?:[ée]\s+)?(?:tod[oa]s?\s+(?:o\s+|os\s+)?m[êe]s(?:es)?|cada\s+m[êe]s|mensalmente|recorrente|(?:que\s+)?se\s+repete|que\s+repete(?:\s+tod[oa]\s+m[êe]s)?)(?![a-zà-ÿ0-9])/gi;

/**
 * Tira o que JÁ FOI EXTRAÍDO para outro campo: recorrência, forma de
 * pagamento e vencimento.
 *
 * Existe separada de `limparSobra` porque precisa rodar ANTES das três regras
 * de nome, e não só depois. A regra 2 ("<algo> de <Nome>") casa com o
 * primeiro "de" da frase — e em "gastei estacionamento 120 no cartão de
 * débito" esse "de" é o de "cartão de débito". A regra sequestrava o nome
 * inteiro e devolvia "Débito"; o nome real do gasto simplesmente sumia.
 * Limpando a cauda antes, não sobra "de" nenhum para ela morder.
 */
function limparCaudaDeMetadado(bruto: string): string {
  let s = bruto.trim();
  let anterior = '';
  while (s !== anterior) {
    anterior = s;
    s = s
      .replace(MARCA_RECORRENCIA, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .replace(PARCELAMENTO_FINAL, '')
      .replace(VENCIMENTO_FINAL, '')
      .replace(FORMA_PAGAMENTO_FINAL, '')
      .trim();
  }
  return s;
}

function limparSobra(bruto: string): string {
  let s = bruto.replace(/\s+/g, ' ').trim();
  let anterior = '';
  while (s !== anterior) {
    anterior = s;
    s = limparCaudaDeMetadado(s)
      .replace(MULETA_INICIAL, '')
      .replace(MULETA_FINAL, '')
      .replace(VERBOS_INICIAIS, '')
      .replace(VALOR_INICIAL, '')
      .replace(VALOR_FINAL, '')
      .replace(CONECTOR_INICIAL, '')
      .replace(CONECTOR_FINAL, '')
      .trim();
  }
  return s.replace(/^[-–—.,;:]+|[-–—.,;:]+$/g, '').trim();
}

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Nome do lançamento a partir de texto livre (comprovante colado, transcrição
 * de áudio, notificação de banco).
 *
 * A versão anterior procurava um nome logo depois de "de"/"para" e aceitava o
 * primeiro que aparecesse. Em "energia de 350 reais" o "de" que casava era o
 * do VALOR, então a descrição virava "350 reais." e o nome real ("energia")
 * se perdia — relatado pelo autor num áudio de WhatsApp. Duas mudanças
 * consertam isso: o padrão de "de/para" agora recusa um número logo em
 * seguida, e existe um segundo caminho que simplesmente remove a expressão de
 * valor e usa o que sobra, o que também cobre frases sem "de" nenhum
 * ("paguei 47,90 na farmácia", "mercado").
 */
/* Expressão de valor: "R$ 350", "350 reais", "350,00", "350". Usada tanto
   para reconhecer o padrão "<Nome> de <Valor>" quanto para apagar o valor do
   texto e ficar só com o nome. */
const EXPRESSAO_VALOR = new RegExp(`(?:r\\$\\s*)?\\d[\\d.,]*\\s*(?:${MOEDA})?`, 'i');

export function guessDescFromText(text: string, type: TxType): string {
  /* Pontuação de frase solta no fim ("Almoço de 20 reais.") vem principalmente
     de transcrição de áudio, que costuma fechar a frase com ponto final —
     sem tirar isso aqui, a regra 1 abaixo nunca casava (o `$` dela não aceita
     nada depois do valor além de uma categoria com vírgula), a descrição caía
     na regra 3 e saía "Almoço de" em vez de só "Almoço". */
  /* Dica de categoria colada com vírgula no fim ("Chip de 22 reais,
     assinaturas", "Monster no posto, alimentação") — formato que o próprio
     app ensina (ver o placeholder do lançamento por voz). Só a regra 1
     sabia descartar isso, e só quando o valor vem logo antes da vírgula com
     "de"/"por" no meio; em qualquer outra forma ("Monster no posto,
     categoria alimentação 10,79", sem conector) a frase caía nas regras 2/3,
     que não tinham essa limpeza — a vírgula e "categoria alimentação"
     ficavam colados na descrição. Tirar isso ANTES das três regras corrige
     os três caminhos de uma vez, não só o primeiro. */
  const NOMES_CATEGORIA = CATEGORIES.map((c) => c.name)
    .map((nome) => nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  /* Duas formas: ", <categoria>" (vírgula, texto escrito/colado — "categoria"
     opcional) ou "categoria <categoria>" sem vírgula nenhuma (áudio
     transcrito raramente inclui pontuação; "categoria" aqui É a âncora,
     não dá pra soltar também, senão qualquer frase que termine com o nome
     de uma categoria — "Presente para os outros" — perderia palavras à
     toa). Achado num lançamento real por WhatsApp: "Monster no categoria
     alimentação" (sem vírgula) ainda deixava "categoria alimentação" preso
     na descrição, porque a versão anterior só cobria o caso com vírgula. */
  const DICA_CATEGORIA_FINAL = new RegExp(
    `(?:,\\s*(?:categoria\\s+)?|\\bcategoria\\s+)(?:${NOMES_CATEGORIA})\\s*$`,
    'i'
  );

  const texto = limparCaudaDeMetadado(
    normalizarTexto(text).replace(/[.!?]+\s*$/, '').replace(DICA_CATEGORIA_FINAL, '')
  );

  /* Em boletos a data costuma vir antes do valor e o nome depois dele:
     "boleto para o dia 13 de setembro, 47 reais Liga das lendas". O parser
     antigo mordia o primeiro "para"/"de" e devolvia a data como descrição.
     Só usamos esta forma quando há sinal explícito de boleto/vencimento; em
     frases comuns, o texto depois do valor pode ser outra metainformação. */
  const nomeAposValor = texto.match(new RegExp(
    `(?:r\\$\\s*\\d[\\d.,]*|\\d[\\d.,]*\\s+(?:${MOEDA}))\\s+(.{2,40})$`,
    'i'
  ));
  if (nomeAposValor && /\b(?:boleto|conta\s+a\s+pagar|vencimento|vence|vencendo|dia)\b/i.test(
    texto.slice(0, nomeAposValor.index ?? 0)
  )) {
    const nome = limparSobra(nomeAposValor[1]);
    if (nome.length >= 2) return capitalizar(nome);
  }

  /* 1º) "<Nome> de <Valor>" — "Energia de 350 reais", "Merenda de 31 reais",
     "Mercado de 120 reais". Vem primeiro porque é o formato mais comum e o
     mais inequívoco: o que está antes do "de" é sempre o nome. Antes esta
     regra vinha DEPOIS da regra do "de <nome>", e o "de" do valor casava
     primeiro — a descrição virava "350 reais" e o nome real se perdia. */
  /* `(?:\s*,.*)?$` em vez de só `\s*$`: "Chip de 22 reais, outros" tem uma
     categoria colada depois da vírgula (formato que o próprio app ensina —
     ver o placeholder do lançamento por voz). Sem essa folga, o valor não
     ficava no fim exato da frase, a regra 1 nunca casava, e a descrição
     caía na regra 3 (sobra do texto), que deixava "de" e a vírgula soltos
     no meio do nome ("Chip de , outros" em vez de "Chip"). */
  const nomeAntes = texto.match(new RegExp(`^\\s*(.{2,40}?)\\s+(?:de|por)\\s+${EXPRESSAO_VALOR.source}(?:\\s*,.*)?\\s*$`, 'i'));
  if (nomeAntes) {
    const nome = limparSobra(nomeAntes[1]);
    if (nome.length >= 2) return capitalizar(nome);
  }

  /* 2º) "<algo> de/para <Nome>" — "Pizza para Maria", "transferiu para
     Restaurante Sabor da Terra", "2000 reais de salário". O `(?!\d)` recusa
     números logo depois do conector, para nunca capturar o próprio valor. */
  const nomeDepois = texto.match(/(?<![a-zà-ÿ\d])(?:de|para)(?![a-zà-ÿ\d])\s+((?!\d)(?:(?!r\s*\$)[A-ZÀ-Úa-zà-ú0-9 .]){3,40})/i);
  if (nomeDepois) {
    /* Decisão G (28/11): quando o "de" liga um nome comum ao que vem depois
       ("salão de beleza", "conta de luz", "loja de roupa"), a expressão é o
       nome inteiro. Fora dessa lista a regra continua: "lanche de Maria" vira
       "Maria". Padrão local porque o sync-parser compara o corpo da função. */
    const NUCLEO_COMUM = /(?:^|\s)(sal[ãa]o|conta|loja|curso|aula|corte|taxa|conserto|mensalidade|plano|seguro)\s+$/i;
    const nucleo = /^de/i.test(nomeDepois[0]) ? texto.slice(0, nomeDepois.index).match(NUCLEO_COMUM) : null;
    /* P3-5 (28/11): o nome nunca leva o valor dito ("pão de açúcar 80 reais" -> "Açúcar"). */
    const semValorDito = nomeDepois[1].replace(/(?<![a-zà-ÿ\d])(?:r\s*\$\s*)?\d.*$/i, '');
    const nome = limparSobra((nucleo ? nucleo[1] + ' de ' : '') + semValorDito.replace(/\s+em\s+.*$/i, ''));
    if (nome.length >= 2) return capitalizar(nome);
  }

  /* 3º) Sobra do texto sem o valor e sem o verbo — cobre as formas que não
     têm conector nenhum: "paguei 47,90 na farmácia", "50 no mercado",
     "mercado 120", "uber 25", ou só "mercado". */
  /* A última limpeza era um `\d[\d.,]*` cego — apagava QUALQUER dígito
     restante, inclusive um colado numa letra que não tem nada a ver com
     valor: "no crédito da C6" virava "no crédito da C" (o "6" some), porque
     pra essa regex "C6" é só um "6" com uma letra do lado. O lookbehind/
     lookahead de letra faz ela só apagar números que estão SOZINHOS
     (separados por espaço/pontuação dos dois lados) — que é o caso real de
     "mercado 50" → "mercado" — e deixa "C6", "99" (de "99 Pop", já tratado
     em CATEGORY_KEYWORDS) e afins intactos.

     Os `\d` dentro do lookbehind/lookahead não são decoração: sem eles a
     regex ainda comia dígito colado em letra, por backtracking. Em "99pop",
     `\d[\d.,]*` é guloso e pega "99"; o lookahead vê o "p" e reprova; aí o
     motor RECUA pra só "9", cujo próximo caractere é "9" — não é letra, então
     passa, e a descrição saía "9pop". Exigindo que não haja dígito de nenhum
     dos lados, o recuo também é reprovado e "99pop" fica inteiro. */
  /* O "de"/"por" que apresenta o valor sai junto com ele (achado B6 do
     Harbor, 26/09/2026): "Almoço de 40 reais no restaurante" virava
     "Almoço de no restaurante". O "de" DEPOIS do valor ("200 reais de
     aluguel") não é tocado. */
  /* Número com barra sai inteiro (ordem de 30/10/2026): tirar só os dígitos
     deixava "TV 03/12" como "TV /". Barra ligada a letra ou escrita solta pela
     pessoa ("Mercado / Padaria") não muda. */
  const semValor = texto
    .replace(/(?:(?<![a-zà-ÿ\d])(?:de|por)\s+)?r\$\s*[\d.,]+/gi, ' ')
    .replace(new RegExp(`(?:(?<![a-zà-ÿ\\d])(?:de|por)\\s+)?[\\d.,]+\\s*(?:${MOEDA})\\b`, 'gi'), ' ')
    .replace(/(?:(?<![a-zà-ÿ\d])(?:de|por)\s+)?(?<![a-zà-ÿ\d/])\d[\d.,]*(?:\/\d[\d.,]*)+(?![a-zà-ÿ\d/])/gi, ' ')
    .replace(/(?:(?<![a-zà-ÿ\d])(?:de|por)\s+)?(?<![a-zà-ÿ\d])\d[\d.,]*(?![a-zà-ÿ\d])/gi, ' ');
  const sobra = limparSobra(semValor);
  /* "Você gastou R$ 32,50 no Mercado Modelo em Alimentação" (formato de
     notificação de banco, achado G3 de 26/09/2026): a categoria citada no fim
     com "em" não é nome. Só sai quando sobra nome antes: "gastei 50 em
     alimentação" continua "Alimentação". */
  const semCategoriaFinal = limparSobra(sobra.replace(new RegExp(`\\s+em\\s+(?:${NOMES_CATEGORIA})$`, 'i'), ''));
  const nomeFinal = semCategoriaFinal.length >= 2 ? semCategoriaFinal : sobra;
  if (nomeFinal.length >= 2) return capitalizar(nomeFinal.slice(0, 40));

  return type === 'in' ? 'Pix recebido' : 'Pagamento';
}

/**
 * Nome do lançamento, já sem a referência ao cartão.
 *
 * A ORDEM é o que esta função existe para garantir. `limparReferenciaCartao`
 * troca "crédito C6" (ou "no cartão do Nubank") pela palavra "crédito", de
 * propósito: é essa palavra solta que `guessDescFromText` sabe apagar como
 * forma de pagamento. Só funciona se a limpeza vier ANTES da extração do nome.
 *
 * Em 16/09/2026 os dois caminhos faziam ao contrário, e o autor viu na fatura:
 * a voz (app e widget) extraía o nome e nunca limpava — "Almoço crédito C6",
 * "Transporte no crédito C6" —, e o chat limpava DEPOIS de extrair, sobrando a
 * palavra que a limpeza tinha acabado de pôr — "Energético no crédito".
 *
 * Sem cartão resolvido, é só `guessDescFromText`.
 */
export function descricaoDoLancamento(text: string, type: TxType, card?: CartaoBusca | null): string {
  /* Forma de pagamento no COMEÇO da frase — "Crédito Almoço 20 reais", "pix
     mercado 50". `guessDescFromText` só apaga a que vem no fim. O padrão é
     local, e não uma constante de módulo, porque o `sync-parser` compara o
     corpo desta função entre as cópias: uma constante de fora ficaria sem
     guarda. Não mexe quando a palavra seguinte é preposição ("crédito do
     celular", "débito automático"), onde ela faz parte do nome. */
  const FORMA_PAGAMENTO_INICIAL =
    /^\s*(?:(?:no|na|via|em)\s+)?(?:pix|dinheiro|esp[ée]cie|d[ée]bito|cr[ée]dito)\s*,?\s+(?!(?:de|do|da|dos|das|para|pra|pro|no|na|em|autom[aá]tico)(?![\p{L}\d]))/iu;
  /* "Hoje" diz QUANDO, e hoje é a data que o lançamento já recebe: no nome é
     ruído ("lança 32 reais de uber hoje" virou "Uber hoje", visto na
     auditoria de 16/09/2026). Só "hoje" — "ontem" fica no nome de propósito,
     porque o lançamento ainda sai com a data de hoje e o nome é a única pista
     de que ela precisa ser corrigida. */
  const HOJE = /(?:^|\s)(?:(?:de|para|pra)\s+)?hoje(?:\s+(?:cedo|de\s+manh[ãa]|[àa]\s+(?:tarde|noite)))?(?![\p{L}\d])/giu;
  /* Forma de pagamento no MEIO da frase: "Maestri 95 reais crédito C6
     assinaturas" era gravado como "Maestri crédito" (print do autor,
     17/10/2026), porque `guessDescFromText` só apaga a do fim e a do começo
     sai acima. O meio de pagamento é campo do lançamento, não nome. Fica
     quando faz parte do nome: precedida de "de" ("Recarga de crédito") ou
     seguida de preposição ("crédito do celular", "débito automático"). O
     "cartão" sozinho fica ("Anuidade cartão"); sai com "no" na frente ou com
     "de crédito/débito" depois. Sobrou nada, vale o nome sem a limpeza. */
  const FORMA_PAGAMENTO_SOLTA =
    /(?<!(?:^|[\s,])(?:de|do|da|dos|das)\s+)(?:(?:(?:no|na|pelo|pela)\s+)?cart[aã]o\s+de\s+(?:cr[ée]dito|d[ée]bito)|(?:no|na|pelo|pela)\s+cart[aã]o|(?:(?:no|na|via|em|pelo|pela)\s+)?(?:pix|dinheiro|esp[ée]cie|d[ée]bito|cr[ée]dito))(?![\p{L}\d])(?!\s+(?:de|do|da|dos|das|para|pra|pro|no|na|em|autom[aá]tico)(?![\p{L}\d]))/giu;
  /* T1 (28/11): hesitação solta da fala ("né", "tipo", "beleza") não é nome, em
     qualquer posição. Fica depois de preposição ("salão de beleza") e antes de
     "de" ("tipo de pão"), e o "é" de "não é" é verbo. Padrão local pelo mesmo
     motivo dos de cima. */
  const HESITACAO =
    /(?<!(?:^|[\s,])(?:de|do|da|dos|das|para|pra|pro|no|na|em|com)\s+)(?<![\p{L}\d])(?<!n[ãa]o\s+)(?:né|tipo|ent[ãa]o|é|eh|aí|tá|hum|hmm|ahn?|beleza|blz|ok)(?![\p{L}\d])(?!\s+(?:de|do|da)(?![\p{L}\d]))[\s,]*/giu;
  /* P3-4 (28/11): a ligação dita antes do cartão ("com o", "pelo", "pela", "um",
     "do meu") sai junto com ele, na linha de T2. Só quando vem logo antes de
     "no/na cartão" ou "no/na crédito", que é o que a voz deixa ali. Padrão local
     pelo mesmo motivo dos de cima. */
  const LIGACAO_DO_CARTAO =
    /(?<![\p{L}\d])(?:(?:com|pelo|pela|por|um|uma|do|da|o|a|meu|minha|seu|sua)\s+)+(?=(?:no|na)\s+(?:cart[aã]o|cr[ée]dito)(?![\p{L}\d]))/giu;
  const semCartao = (card ? limparReferenciaCartao(text, card) : text).replace(LIGACAO_DO_CARTAO, '');
  const semHesitacao = semCartao.replace(HESITACAO, ' ').replace(/\s{2,}/g, ' ').trim() || semCartao;
  const nome = guessDescFromText(semHesitacao.replace(HOJE, ' ').replace(FORMA_PAGAMENTO_INICIAL, ''), type);
  /* P3-4: "no cartão" no começo perde o "no" em `guessDescFromText` e sobrava
     "Cartão" no nome ("paguei 50 reais do meu cartão"). */
  const nomeSemCartao = /(?:^|\s)(?:no|na|pelo|pela)\s+cart[aã]o(?![\p{L}\d])/iu.test(semCartao)
    ? nome.replace(/^\s*cart[aã]o(?![\p{L}\d])(?!\s+(?:de|do|da|dos|das|para|pra|pro|no|na|em)(?![\p{L}\d]))\s*/iu, '') || nome
    : nome;
  const limpo = nomeSemCartao.replace(FORMA_PAGAMENTO_SOLTA, ' ').replace(/\s*,(?:\s*,)+/g, ',')
    .replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
  return limpo ? limpo.charAt(0).toUpperCase() + limpo.slice(1) : nome;
}

/**
 * Tira do nome do lançamento a palavra que só diz a categoria. "113 reais
 * Meli+ assinatura" era gravado em Assinaturas com o nome "Meli+ assinatura"
 * (prints do autor, 13/10/2026): o nome repetia a categoria. Vale no singular
 * e no plural, com ou sem acento, em qualquer caixa. Precedida de preposição a
 * palavra faz parte do nome e fica ("Plano de saúde"). Sobrou nada, o nome é a
 * própria categoria. As constantes são locais pelo mesmo motivo de
 * `descricaoDoLancamento`: o `sync-parser` compara o corpo entre as cópias.
 */
export function semNomeDaCategoria(descricao: string, categoria: string): string {
  const PREPOSICAO = /^(?:de|do|da|dos|das|para|pra|pro|com|sem)$/i;
  const chave = (texto: string) => texto
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[.,;:!?]+$/g, '')
    .split(/\s+/).filter(Boolean)
    .map((palavra) => (palavra.length > 3 ? palavra.replace(/s$/, '') : palavra))
    .join(' ');
  const alvo = chave(categoria);
  const palavras = descricao.trim().split(/\s+/).filter(Boolean);
  if (!alvo || !palavras.length) return descricao.trim();
  const tamanho = alvo.split(' ').length;
  const restantes: string[] = [];
  for (let i = 0; i < palavras.length; i++) {
    const anterior = restantes[restantes.length - 1];
    if (chave(palavras.slice(i, i + tamanho).join(' ')) === alvo && !(anterior && PREPOSICAO.test(anterior))) {
      i += tamanho - 1;
      continue;
    }
    restantes.push(palavras[i]);
  }
  if (restantes.length === palavras.length) return descricao.trim();
  const resto = restantes.join(' ');
  return resto ? resto.charAt(0).toUpperCase() + resto.slice(1) : categoria;
}

/**
 * A categoria que um apelido ensinado no Granabô aponta ("comida" para
 * "Alimentação"), ou null. Os apelidos moram em `assistant_memory`
 * (tipo `vocabulario`, chave `categoria:<apelido>`); até 15/10/2026 só o chat
 * os conhecia e "lança 30 de comida" decidia diferente na voz (autor, 15/10:
 * "Sobre os apelidos: sim"). Apelido vale como palavra inteira e vence a
 * palavra-chave, porque foi a pessoa que ensinou. Apelido que aponta para
 * categoria que não existe mais é ignorado. Mesma função na voz (app e widget)
 * e no Granabô; cópia travada pelo `sync-parser`.
 */
export function categoriaPorApelido(
  text: string,
  apelidos: { chave: string; valor: string }[],
  extras: { name: string; color: string }[] = []
): { name: string; color: string } | null {
  const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ').trim();
  const alvo = ` ${chave(text)} `;
  const categorias = [...extras, ...CATEGORIES];
  let melhor: { name: string; color: string } | null = null;
  let tamanho = 0;
  for (const { chave: chaveMemoria, valor } of apelidos) {
    if (!chaveMemoria.startsWith('categoria:')) continue;
    const apelido = chave(chaveMemoria.slice('categoria:'.length));
    if (!apelido || apelido.length <= tamanho || !alvo.includes(` ${apelido} `)) continue;
    const categoria = categorias.find((c) => chave(c.name) === chave(valor));
    if (!categoria) continue;
    melhor = { name: categoria.name, color: categoria.color };
    tamanho = apelido.length;
  }
  return melhor;
}

/**
 * O texto em que a categoria (apelido e palavra-chave) é procurada: no
 * crédito, sem a referência ao cartão citado. Até 15/10/2026 a voz tirava o
 * cartão e o chat não, e com o cartão "Nu" e o apelido "nu" = Lazer,
 * "mercado 50 reais no crédito Nu" ia para Lazer no chat e Alimentação na voz
 * (achado 3 do Forge). Só os cartões da carteira da fala contam, igual nas
 * três entradas.
 */
export function textoDaCategoria(text: string, cards: CartaoBusca[], walletId?: string | null): string {
  if (!ehIntencaoCredito(text)) return text;
  const daCarteira = walletId ? cards.filter((c) => !c.wallet_id || c.wallet_id === walletId) : cards;
  const cartao = matchCardByText(text, daCarteira);
  return cartao ? limparReferenciaCartao(text, cartao) : text;
}

/**
 * A categoria do lançamento, com os apelidos ensinados no Granabô.
 * `apelidos === null` quer dizer que a LEITURA falhou, e isso é diferente de
 * não ter apelido: um apelido pode sobrescrever a palavra-chave ("uber" =
 * Lazer), e sem lê-lo a palavra-chave gravaria "Uber" em Transporte como se
 * estivesse certo (achado 2 do Forge, 15/10/2026). Com a leitura falhada, só
 * vale a categoria que a pessoa disse pelo nome; fora isso devolve
 * `categoria: null`, e quem chama pede a categoria (revisão na voz, pergunta
 * no chat). Aceitar o nome dito é o que impede a resposta à pergunta de cair
 * de novo na mesma pergunta.
 */
export function decidirCategoria(
  text: string,
  apelidos: { chave: string; valor: string }[] | null,
  extras: { name: string; color: string }[] = []
): { categoria: { name: string; color: string } | null; doApelido: boolean } {
  const chave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ').trim();
  const alvo = ` ${chave(semValorMonetario(text))} `;
  let dita: { name: string; color: string } | null = null;
  for (const c of [...extras, ...CATEGORIES]) {
    const nome = chave(c.name);
    if (nome && alvo.includes(` ${nome} `) && (!dita || nome.length > chave(dita.name).length)) {
      dita = { name: c.name, color: c.color };
    }
  }
  if (dita || apelidos === null) {
    return { categoria: dita, doApelido: false };
  }
  const doApelido = categoriaPorApelido(text, apelidos, extras);
  return { categoria: doApelido ?? guessCategoryFromText(text, extras), doApelido: !!doApelido };
}

/**
 * Se a categoria serve ao tipo do lançamento: na saída, todas as padrão menos
 * "Salário" (aporte em "Investimentos" é saída); na entrada, todas as categorias.
 * Categoria criada pela pessoa serve
 * aos dois. É a regra do seletor do app (`CategoryPickerModal`), e a pergunta
 * de categoria do Granabô usa a mesma: até 15/10/2026 ela oferecia "Salário"
 * para "paguei 35 pro ze" (achado V1 do Vigil).
 */
export function categoriaServeAoTipo(nome: string, padrao: boolean, tipo: 'in' | 'out'): boolean {
  if (!padrao) return true;
  if (tipo === 'in') return true;
  return nome !== 'Salário';
}

export type ParsedCsvTransaction = {
  type: TxType;
  description: string;
  amount: number;
  category: string;
  color: string;
  occurred_on: string; // 'YYYY-MM-DD'
  /** Chave sintética de deduplicação — ver gerarFitidSintetico(). */
  fitid: string;
  /** Sinal do valor como veio no arquivo. `type` segue a convenção de
      EXTRATO; numa fatura a convenção é outra, e `tiposDaFatura` precisa do
      sinal original para reclassificar. */
  sinal: 1 | -1;
};

/**
 * CSV não tem identificador de transação (diferente do OFX, que traz FITID
 * da própria instituição). Sem isso, reimportar o mesmo arquivo — bem comum
 * numa migração grande, quando a pessoa reabre o app depois de uma falha de
 * rede no meio do lote e não sabe até onde chegou — duplicava tudo de novo.
 *
 * Gera uma chave determinística a partir do conteúdo da própria linha (data +
 * tipo + valor + descrição) e reaproveita a coluna `fitid` e o índice único
 * `(user_id, fitid)` que já existem para o OFX — mesma infraestrutura de
 * upsert, sem migração de banco. Cabe dentro do teto de 255 caracteres da
 * coluna porque `description` já é truncada a LIMITS.description (200) antes
 * de chegar aqui.
 */
function gerarFitidSintetico(
  occurred_on: string,
  type: TxType,
  amount: number,
  description: string
): string {
  const chave = `csv:${occurred_on}:${type}:${amount}:${description.trim().toLowerCase()}`;
  return chave.slice(0, 255);
}

/**
 * Divide uma linha de CSV respeitando aspas: um campo entre aspas pode conter
 * o próprio delimitador (`"Mercado, Centro",123,45`) e aspas escapadas
 * dobradas (`""`). Antes era só `line.split(delim)`, que quebrava um campo
 * assim em dois e empurrava o resto da linha uma coluna para o lado — a
 * descrição virava valor, e o valor de verdade ficava perdido ou incompleto
 * (achado do Codex, 19/09/2026, revisando o código).
 */
export function splitCsvLine(line: string, separador?: ',' | ';'): string[] {
  const delim = separador ?? (line.split(';').length > line.split(',').length ? ';' : ',');
  const campos: string[] = [];
  let atual = '';
  let dentroDeAspas = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (dentroDeAspas && line[i + 1] === '"') {
        atual += '"';
        i++;
      } else {
        dentroDeAspas = !dentroDeAspas;
      }
    } else if (ch === delim && !dentroDeAspas) {
      campos.push(atual.trim());
      atual = '';
    } else {
      atual += ch;
    }
  }
  campos.push(atual.trim());
  return campos;
}

/**
 * Confere se ano/mês/dia formam uma data que EXISTE de verdade — "31 dentro
 * de 1 a 31" não garante isso: fevereiro nunca chega lá. `Date` normaliza
 * datas impossíveis em vez de recusar (`new Date(2026, 1, 31)` vira 3 de
 * março), então a checagem é o "volta a bater" de ida e volta, não o
 * construtor sozinho.
 */
function dataValida(y: number, mo: number, d: number): string | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${y}-${pad(mo)}-${pad(d)}`;
}

function parseCsvDate(raw: string): string {
  if (!raw) return todayISO();
  const texto = raw.trim();

  /* ISO (AAAA-MM-DD) primeiro, e não descuido: o regex de baixo (dia/mês/ano
     separado por barra ou hífen) não sabe a ordem de "2026-09-12" e lia como
     dia=26, mês=09, ano=12 → 26/09/2012, uma data errada silenciosa, não uma
     falha visível (achado do Codex, 19/09/2026, revisando o código). */
  const iso = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return dataValida(parseInt(iso[1], 10), parseInt(iso[2], 10), parseInt(iso[3], 10)) ?? todayISO();
  }

  const m = texto.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (!m) return todayISO();

  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  let y = parseInt(m[3], 10);
  if (y < 100) y += 2000;

  /* Antes só checava "31 cabe entre 1 e 31" — 31/02 passava e virava a data
     impossível "2026-02-31", que o Postgres recusa na hora de gravar (achado
     do Codex). Agora valida a data de verdade, não só os limites soltos. */
  return dataValida(y, mo, d) ?? todayISO();
}

/* Resultado do parse, com o aviso de corte quando o arquivo passa do teto —
   a tela precisa disso para não importar em silêncio só uma parte do extrato. */
export type CsvParseResult = {
  rows: ParsedCsvTransaction[];
  /** Quantas linhas de dados o arquivo tinha antes de qualquer corte. */
  totalLinhas: number;
  /** true quando o arquivo passou de LIMITS.csvRows e foi truncado. */
  truncado: boolean;
  /** true quando o texto passou de LIMITS.pastedText: só as linhas inteiras antes do corte entram, e totalLinhas não conta o resto. */
  cortadoPorTamanho: boolean;
};

export function parseCsvTextDetalhado(text: string, separador?: ',' | ';'): CsvParseResult {
  const cortadoPorTamanho = text.length > LIMITS.pastedText;
  const vazio: CsvParseResult = { rows: [], totalLinhas: 0, truncado: cortadoPorTamanho, cortadoPorTamanho };

  /* Corta o texto antes de qualquer processamento. Sem isto, colar um arquivo
     grande já estoura a memória no split, antes mesmo de chegar ao teto de
     linhas. O pedaço depois da última quebra pode ser uma linha partida no
     corte (um valor 123,45 virando 12), então sai inteiro (item 37). */
  const texto = cortadoPorTamanho ? cortarNaUltimaQuebra(text.slice(0, LIMITS.pastedText)) : text;

  const lines = texto.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return vazio;

  const header = splitCsvLine(lines[0], separador).map((h) => h.toLowerCase());
  const hasHeader = header.some(
    (h) => h.includes('data') || h.includes('valor') || h.includes('desc') || h.includes('hist')
  );
  const dataLines = hasHeader ? lines.slice(1) : lines;

  let idxDate = hasHeader ? header.findIndex((h) => h.includes('data')) : 0;
  let idxDesc = hasHeader ? header.findIndex((h) => h.includes('desc') || h.includes('hist')) : 1;
  let idxAmount = hasHeader ? header.findIndex((h) => h.includes('valor') || h.includes('quant')) : 2;
  const idxType = hasHeader ? header.findIndex((h) => h.includes('tipo')) : -1;
  const idxCat = hasHeader ? header.findIndex((h) => h.includes('categ')) : -1;

  if (idxDate === -1) idxDate = 0;
  if (idxDesc === -1) idxDesc = 1;
  if (idxAmount === -1) idxAmount = 2;

  const results: ParsedCsvTransaction[] = [];

  /* Sinal do valor. Extrato que usa sinal marca a saída com "-" e deixa a
     entrada sem sinal; se o arquivo tem ao menos um negativo, o sinal é um
     fato do arquivo e manda: negativo é saída, positivo é entrada. Só quando
     nenhuma linha tem sinal (bancos que exportam tudo positivo) é que o tipo
     continua adivinhado pelo texto. Até 19/09/2026 o sinal era jogado fora
     (`Math.abs`) e "11/09,Pix recebido,500.00" entrava como saída de R$ 500
     (achado A49 da auditoria no emulador). */
  const valorComSinal = (cols: string[]) => (cols[idxAmount] || '').trim().replace(/^R\$\s*/i, '');
  const arquivoUsaSinal = dataLines.some((line) => valorComSinal(splitCsvLine(line, separador)).startsWith('-'));

  for (const line of dataLines) {
    const cols = splitCsvLine(line, separador);
    if (cols.length < 2) continue;

    const rawAmount = cols[idxAmount] || '0';
    const amount = Math.abs(parseAmount(rawAmount));
    if (!amount) continue;

    /* Truncado aqui, e não só no momento de salvar: o banco recusa descrição
       acima de LIMITS.description (check de char_length em schema.sql), e sem
       cortar antes a chave de dedup abaixo ficaria maior do que o texto que
       de fato entra no banco. */
    const desc = ((cols[idxDesc] || 'Sem descrição').trim() || 'Sem descrição').slice(0, LIMITS.description);
    const typeRaw = (idxType !== -1 ? cols[idxType] : '') || '';
    const negativo = valorComSinal(cols).startsWith('-');
    const isIncome = typeRaw.trim()
      ? /entrada|receita|credito|crédito|\+/i.test(typeRaw) ||
        (!/saida|saída|despesa|debito|débito|-/i.test(typeRaw) && !negativo && guessTypeFromText(desc + ' ' + typeRaw) === 'in')
      : arquivoUsaSinal
        ? !negativo
        : guessTypeFromText(desc) === 'in';

    const type: TxType = isIncome ? 'in' : 'out';

    const catNameRaw = (idxCat !== -1 ? cols[idxCat] : '') || '';
    /* Sem categoria no arquivo e sem palpite reconhecido, a linha chega sem
       categoria, e a importação pergunta antes de gravar (nunca "Outros"
       sem escolha, decisão do autor de 26/09/2026). */
    const catObj =
      CATEGORIES.find((c) => c.name.toLowerCase() === catNameRaw.trim().toLowerCase()) ||
      categoriaReconhecida(desc);

    const occurred_on = parseCsvDate((cols[idxDate] || '').trim());

    results.push({
      type,
      description: desc,
      amount,
      category: catObj?.name ?? '',
      color: catObj?.color ?? '',
      occurred_on,
      fitid: gerarFitidSintetico(occurred_on, type, amount, desc),
      sinal: negativo ? -1 : 1,
    });

    /* Teto de linhas: o insert em lote vai numa requisição só, então sem isto
       um extrato grande vira uma escrita em massa no banco e um array enorme
       em memória. Para de acumular, mas segue contando para poder avisar. */
    if (results.length >= LIMITS.csvRows) break;
  }

  return {
    rows: results,
    totalLinhas: dataLines.length,
    truncado: cortadoPorTamanho || dataLines.length > results.length,
    cortadoPorTamanho,
  };
}

function cortarNaUltimaQuebra(prefixo: string): string {
  const fim = prefixo.lastIndexOf('\n');
  return fim < 0 ? '' : prefixo.slice(0, fim).replace(/\r$/, '');
}

/**
 * Tipos das linhas de um CSV quando a pessoa diz que o arquivo é FATURA de
 * cartão (achado P1 do Harbor, 26/09/2026).
 *
 * `parseCsvTextDetalhado` classifica pela convenção de extrato: negativo é
 * saída, positivo é entrada. Fatura usa, na maioria dos bancos (o CSV do
 * Nubank, por exemplo), a convenção inversa: a compra vem POSITIVA e o que
 * abate a fatura (pagamento, devolução) vem NEGATIVO. Com a convenção de
 * extrato, marcar "fatura de cartão" deixava as compras de fora, como
 * entradas recusadas, e o pagamento entrava como compra.
 *
 * Numa fatura, o sinal das COMPRAS é o da maioria das linhas: fatura é quase
 * toda compra, e o que abate aparece poucas vezes. Isso cobre também o banco
 * que exporta a fatura com a compra negativa, como um extrato. Empate fica com
 * a convenção mais comum (compra positiva). Arquivo sem nenhum negativo é
 * todo compra. As linhas do outro sinal viram `in`, e a tela de importação as
 * deixa de fora e conta no aviso, porque o Grana. não registra entrada em
 * cartão.
 *
 * Linha sem `sinal` (OFX, onde o tipo já é fato do arquivo) passa intacta.
 */
export function tiposDaFatura<T extends { type: TxType; sinal?: 1 | -1; occurred_on: string; amount: number; description: string; fitid?: string | null }>(
  linhas: T[]
): T[] {
  const comSinal = linhas.filter((l) => l.sinal !== undefined);
  if (comSinal.length === 0) return linhas;
  const negativos = comSinal.filter((l) => l.sinal === -1).length;
  const sinalDaCompra = negativos > comSinal.length - negativos ? -1 : 1;
  return linhas.map((l) => {
    if (l.sinal === undefined) return l;
    const type: TxType = l.sinal === sinalDaCompra ? 'out' : 'in';
    if (type === l.type) return l;
    return { ...l, type, fitid: gerarFitidSintetico(l.occurred_on, type, l.amount, l.description) };
  });
}

export type BudgetTemplate = {
  key: string;
  name: string;
  desc: string;
  pct: Record<string, number>;
};

export const BUDGET_TEMPLATES: BudgetTemplate[] = [
  {
    key: 'debt',
    name: 'Sair das dívidas',
    desc: 'Prioriza moradia e essenciais, aperta o lazer para sobrar caixa.',
    pct: {
      'Moradia': 0.32,
      'Alimentação': 0.20,
      'Transporte': 0.10,
      'Saúde': 0.07,
      'Outros': 0.06,
      'Lazer': 0.04,
      'Assinaturas': 0.03,
    },
  },
  {
    key: 'travel',
    name: 'Guardar para uma viagem',
    desc: 'Corta um pouco de tudo para sobrar uma reserva mensal maior.',
    pct: {
      'Moradia': 0.28,
      'Alimentação': 0.18,
      'Transporte': 0.09,
      'Saúde': 0.06,
      'Lazer': 0.06,
      'Outros': 0.05,
      'Assinaturas': 0.03,
    },
  },
  {
    key: 'card',
    name: 'Controlar cartão e assinaturas',
    desc: 'Foco em assinaturas e lazer, o resto fica equilibrado.',
    pct: {
      'Moradia': 0.30,
      'Alimentação': 0.22,
      'Transporte': 0.10,
      'Saúde': 0.07,
      'Lazer': 0.06,
      'Outros': 0.06,
      'Assinaturas': 0.025,
    },
  },
  {
    key: 'invest',
    name: 'Investir e crescer patrimônio',
    desc: 'Limites enxutos em tudo para maximizar o que sobra no mês.',
    pct: {
      'Moradia': 0.26,
      'Alimentação': 0.16,
      'Transporte': 0.08,
      'Saúde': 0.06,
      'Lazer': 0.04,
      'Outros': 0.04,
      'Assinaturas': 0.02,
    },
  },
];
