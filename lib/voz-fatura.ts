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
 * DONO DA FATURA E CARTÃO (5ª reprovação na mesma área, 06/12/2026).
 *
 * Regra: só baixa o cartão cujo nome completo cadastrado foi dito como dono, ou o
 * banco quando ele tem um único cartão cadastrado. Qualquer outro caso vai para
 * conferência sem gravar; conta de serviço (internet, luz, escola) segue despesa.
 *   a. Uma normalização só, igual para a fala e para os nomes
 *      (`normalizarParaDono`): acento, caixa e traços tipográficos viram hífen.
 *      Nada mais sai nessa etapa, e as posições da fala são preservadas.
 *   b. Logo depois de "fatura do/da/de" (pulando só qualificadores como
 *      "atrasada", "em aberto" e o período da fatura dito antes do dono), os nomes
 *      cadastrados COMPLETOS são comparados, com "Cartão", "Crédito", "Meu" e mês.
 *      O mais longo vence e precisa terminar numa fronteira do dono (fim, pontuação,
 *      meio de pagamento, qualificador, período ou quantia). Só se nenhum casar,
 *      "meu/cartão/de crédito" sai e a comparação se repete. O período da fatura só
 *      é separado depois, fora do nome fixado.
 *   c. Meio nunca é dono: vírgula entre "fatura" e o dono só mantém o dono quando
 *      vem "do/da/de X"; "fatura, Pix do Nubank", "fatura, saiu do Nubank" não têm
 *      dono. Meio ou verbo de origem no lugar do dono também não.
 *   d. Nenhum nome casou e o dono é o banco de um único cartão cadastrado: esse
 *      cartão. Com dois ou mais cartões do banco, conferência.
 * `cartaoInequivocoDaFatura` ainda exige: nome sem colisão com outro cartão,
 * nenhum cartão com nome de período ou adjetivo citado, e nenhum outro banco,
 * emissor ou cartão fora do dono sem marca de meio de pagamento.
 */
const TRACOS = /[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/gu;

/** Normalização única (regra a): acento, caixa e traços. Preserva as posições do texto NFC. */
export function normalizarParaDono(texto?: string | null): string {
  let saida = '';
  for (const letra of (texto ?? '').normalize('NFC')) {
    const mapeada = letra.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(TRACOS, '-');
    saida += mapeada.length === letra.length ? mapeada : letra;
  }
  return saida;
}

const mesesNormalizados = meses.map((mes) => normalizarParaDono(mes));
/* Palavras que dizem COMO pagou. Encerram o dono; nunca escolhem cartão. */
const MEIO_DE_PAGAMENTO = new Set(['no', 'na', 'nos', 'nas', 'pelo', 'pela', 'pelos', 'pelas', 'via', 'com', 'pra', 'pro',
  'para', 'usando', 'em', 'por', 'atraves', 'transferindo', 'pagando', 'pago', 'paga']);
/* Meio dito sem preposição logo depois do dono ("fatura do Nubank Pix do Inter"). */
const NOMES_DE_MEIO = ['pix', 'app', 'aplicativo', 'conta', 'carteira', 'transferencia', 'ted', 'doc', 'boleto', 'dinheiro', 'debito'];
/* Contas de serviço: seguem o fluxo normal de despesa, nunca a baixa de fatura (spec item 5). */
/* Contas de serviço comuns no Brasil, pela primeira palavra do dono: "banda larga",
   "assinatura de streaming", "companhia de água", "taxa de coleta de lixo", "transporte
   escolar", prestadoras e streaming. "Do cartão Streaming" continua sendo cartão. */
const SERVICOS = new Set(['internet', 'luz', 'energia', 'eletricidade', 'agua', 'gas', 'esgoto', 'saneamento', 'telefone', 'telefonia',
  'celular', 'tv', 'escola', 'faculdade', 'colegio', 'creche', 'curso', 'aluguel', 'condominio', 'academia', 'mensalidade',
  'mensalidades', 'plano', 'seguro', 'iptu', 'ipva', 'banda', 'fibra', 'provedor', 'streaming', 'assinatura', 'assinaturas',
  'netflix', 'spotify', 'disney', 'globoplay', 'youtube', 'deezer', 'hbo', 'paramount', 'crunchyroll', 'assistencia',
  'companhia', 'vivo', 'claro', 'tim', 'oi', 'net', 'sky', 'vigilancia', 'monitoramento', 'taxa', 'coleta', 'lixo',
  'transporte', 'van', 'pedagio', 'estacionamento', 'consorcio', 'financiamento', 'clube', 'natacao', 'ingles', 'pensao',
  'dentista', 'terapia', 'psicologo', 'veterinario', 'diarista', 'faxina', 'sabesp', 'cedae', 'copasa', 'sanepar', 'embasa',
  'compesa', 'cemig', 'enel', 'light', 'cpfl', 'copel', 'celesc', 'coelba', 'comgas', 'neoenergia', 'equatorial']);
/* Verbos que dizem de onde saiu o dinheiro: o que vem depois é origem, não dono. */
const VERBOS_DE_ORIGEM = new Set(['saiu', 'sai', 'saindo', 'transferi', 'transferido', 'transferida', 'mandei', 'enviei', 'usei',
  'debitei', 'debitado', 'debitada', 'debitou', 'descontado', 'descontada', 'tirei']);
const PERIODOS = new Set([...mesesNormalizados, 'mes', 'meses', 'semana', 'ano', 'anos', 'dia', 'dias', 'hoje', 'ontem']);
const ADJETIVOS_DA_FATURA = new Set(['atrasada', 'atrasado', 'vencida', 'vencido', 'aberta', 'aberto', 'fechada', 'fechado',
  'atual', 'passada', 'passado', 'anterior', 'proxima', 'proximo', 'ultima', 'ultimo', 'retrasada', 'parcial']);
/* Cláusula que desfaz o pagamento dito (texto sem acento). */
const CLAUSULA_QUE_DESFAZ = /(?<![\p{L}\d])(?:falh\w*|estorn\w*|voltou|voltaram|devolv\w*|devoluc\w*|recus\w*|cancel\w*|negad[oa]s?|negou|rejeit\w*|sera\s+que|na\s+verdade|alias)(?![\p{L}\d])/u;
/* Ciclo relativo que sobra fora do período explícito (texto sem acento). */
const CICLO_RELATIVO = /(?<![\p{L}\d])(?:mes|meses|passad[ao]|proxim[ao]|anterior|atual|seguinte|retrasad[ao])(?![\p{L}\d])/u;
const PALAVRA = /[\p{L}\d]+(?:[-/][\p{L}\d]+)*|[,.;:!?]/gu;
const PREPOSICAO_DO_DONO = /^d[aoe]s?$/u;
const emissoresNaFala = new RegExp(emissores.source, 'gu');
/* O que vem logo antes de um banco para marcá-lo como meio de pagamento. */
const MARCA_DE_MEIO = /(?:\b(?:pix|app|aplicativo|conta|carteira|transferencia|transferindo|ted|debito|saiu|sai|saindo|transferi|transferido|transferida|debitado|debitada|descontado|descontada|tirei|mandei|enviei|usei)(?:\s+(?:d[oa]s?|de))?|\b(?:pelo|pela|via)(?:\s+(?:o|a))?)\s+$/u;
/* Período dito com preposição, no texto já normalizado. */
const PERIODO_NORMALIZADO = `(?:d[eo]\\s+(?:mes\\s+de\\s+)?(?:${mesesNormalizados.join('|')})` +
  `(?:\\s+(?:de\\s+)?20\\d{2}|\\s+(?:d[oe]\\s+)?(?:ano\\s+(?:passado|retrasado|atual)|d?(?:est|ess)[ea]\\s+ano))?` +
  `|d[eo]\\s+mes(?:\\s+(?:passado|anterior|atual|retrasado))?|d?(?:est|ess)[ea]\\s+mes|d[oe]\\s+ano\\s+(?:passado|retrasado|atual)` +
  `|(?:de\\s+)?(?:0?[1-9]|1[0-2])\\/20\\d{2})(?![\\p{L}\\d/])`;
const periodoAqui = new RegExp(PERIODO_NORMALIZADO, 'uy');
/* Fronteira que encerra o nome do dono: o nome dito não pode continuar ("Nubank Ultravioleta"). */
const FIM_DO_DONO = new RegExp(`^(?:\\s*$|\\s*[,.;:!?]|\\s+(?:r\\$|\\d)|\\s+${PERIODO_NORMALIZADO}` +
  `|\\s+(?:${[...MEIO_DE_PAGAMENTO, ...NOMES_DE_MEIO, ...ADJETIVOS_DA_FATURA, ...VERBOS_DE_ORIGEM].join('|')}|em\\s+(?:atraso|aberto))(?![\\p{L}\\d-]))`, 'u');
/* Prefixos que saem só se nenhum nome completo casar (regra b). */
const POSSESSIVO_DO_CARTAO = /(?:meus?|minhas?|seus?|suas?|nossos?|nossas?)\s+/uy;
const MARCA_DO_CARTAO = /(?:(?:cartao|cartoes)(?:\s+de\s+credito)?|credito)\s+/uy;
/* Como o banco cadastrado é dito (`BANKS` em lib/types.ts). */
const FORMAS_DO_BANCO: Record<string, string[]> = {
  nubank: ['nubank'], itau: ['itau'], inter: ['inter', 'banco inter'], bradesco: ['bradesco'], santander: ['santander'],
  c6: ['c6', 'c6 bank'], mercadopago: ['mercado pago', 'mercadopago'], caixa: ['caixa'], bb: ['bb', 'banco do brasil'],
  btg: ['btg', 'btg pactual'], outro: [],
};

function nomeNormalizado(nome?: string | null): string {
  return normalizarParaDono(nome).replace(/\s+/gu, ' ').trim();
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Regex do nome normalizado com espaço flexível; `y` para casar exatamente na posição. */
function padraoDoNome(nome: string, flags: string): RegExp {
  return new RegExp(nome.split(' ').map(escapar).join('\\s+'), flags);
}

function formasDoBanco(banco?: string | null): string[] {
  const id = nomeNormalizado(banco);
  return id ? FORMAS_DO_BANCO[id] ?? [id] : [];
}

/** Todos os períodos da fala e o texto sem eles. */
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
  /** Fatura de cartão. `cartao` só com o nome completo ou o banco de cartão único; senão, conferência. */
  | { tipo: 'cartao'; cartao: CreditCard | null; inicio?: number; fim?: number; texto: string };

type Casado = { cartao: CreditCard; fim: number };

/** Mede `forma` exatamente em `posicao` e confere a fronteira do dono depois dela. */
function fimDaForma(texto: string, posicao: number, forma: string): number | null {
  if (!forma) return null;
  const padrao = padraoDoNome(forma, 'uy');
  padrao.lastIndex = posicao;
  const casou = padrao.exec(texto);
  if (!casou) return null;
  const fim = posicao + casou[0].length;
  return FIM_DO_DONO.test(texto.slice(fim)) ? fim : null;
}

/**
 * Regras b e d juntas: o termo mais longo dito em `posicao` que seja o nome completo
 * de um cartão OU o banco de um cartão. Vale só se esse termo designar exatamente um
 * cartão: "Nubank" com os cartões "Nubank" e "Nubank Black" (ambos do Nubank) é
 * ambíguo (decisão do Gabriel, spec item 2). Cartão apelidado só com um mês
 * ("Novembro") também é ambíguo (spec item 4).
 */
function cartaoDitoEm(texto: string, posicao: number, cartoes: CreditCard[]): Casado | 'ambiguo' | null {
  const casam: Casado[] = [];
  for (const cartao of cartoes) {
    for (const forma of [nomeNormalizado(cartao.name), ...formasDoBanco(cartao.bank)]) {
      const fim = fimDaForma(texto, posicao, forma);
      if (fim !== null) casam.push({ cartao, fim });
    }
  }
  if (!casam.length) return null;
  const maior = Math.max(...casam.map(({ fim }) => fim));
  const designados = [...new Set(casam.filter(({ fim }) => fim === maior).map(({ cartao }) => cartao))];
  if (designados.length !== 1) return 'ambiguo';
  if (PERIODOS.has(nomeNormalizado(designados[0].name))) return 'ambiguo';
  return { cartao: designados[0], fim: maior };
}

/** Fim do período da fatura que começa em `posicao` ("de novembro", "do mês passado"). */
function fimDoPeriodo(texto: string, posicao: number): number | null {
  periodoAqui.lastIndex = posicao;
  const casou = periodoAqui.exec(texto);
  return casou ? posicao + casou[0].length : null;
}

/** Conta de serviço dita em `posicao` (com ou sem possessivo). */
function servicoEm(texto: string, posicao: number): boolean {
  POSSESSIVO_DO_CARTAO.lastIndex = posicao;
  const inicio = posicao + (POSSESSIVO_DO_CARTAO.exec(texto)?.[0].length ?? 0);
  return SERVICOS.has(/^[\p{L}\d]+/u.exec(texto.slice(inicio))?.[0] ?? '');
}

/**
 * Quem é o dono da fatura, lido na fala ORIGINAL (antes de a tarefa reescrever
 * "cartão" como "no cartão"), com a normalização única e sem tirar o período.
 */
export function lerDonoDaFatura(fala: string, cartoes: CreditCard[]): DonoDaFatura {
  const texto = normalizarParaDono(fala);
  const semDono: DonoDaFatura = { tipo: 'cartao', cartao: null, texto };
  const inicio = /\bfaturas?\b/u.exec(texto);
  if (!inicio) return semDono;
  const base = inicio.index + inicio[0].length;
  const palavras = [...texto.slice(base).matchAll(PALAVRA)].map((m) => ({ p: m[0], i: base + (m.index ?? 0) }));
  const pontuacao = (p?: string) => !!p && /^[,.;:!?]$/u.test(p);

  // Qualificadores e período da própria fatura antes do dono, também entre vírgulas
  // ("fatura, atrasada, do Nubank").
  let k = 0;
  let depoisDaPontuacao = false;
  for (;;) {
    const atual = palavras[k];
    if (!atual) return semDono;
    if (pontuacao(atual.p)) { depoisDaPontuacao = true; k++; continue; }
    if (ADJETIVOS_DA_FATURA.has(atual.p)) { k++; continue; }
    if (atual.p === 'em' && /^(?:atraso|aberto)$/u.test(palavras[k + 1]?.p ?? '')) { k += 2; continue; }
    const fimPeriodo = fimDoPeriodo(texto, atual.i);
    if (fimPeriodo !== null) { while (k < palavras.length && palavras[k].i < fimPeriodo) k++; continue; }
    break;
  }
  // Regra c: depois de pontuação, só "do/da/de X" ou um serviço ainda são dono;
  // "fatura, Pix do Nubank" e "fatura, saiu do Nubank" não têm dono.
  const comPreposicao = PREPOSICAO_DO_DONO.test(palavras[k].p);
  if (depoisDaPontuacao && !comPreposicao) return servicoEm(texto, palavras[k].i) ? { tipo: 'servico' } : semDono;
  if (comPreposicao) k++;
  const dono = palavras[k];
  if (!dono || pontuacao(dono.p)) return semDono;
  // Sem "do/da/de", meio de pagamento ou verbo de origem nunca é dono: "fatura no Pix"
  // e "fatura em dinheiro" não baixam cartões chamados "No Pix" ou "Em Dinheiro".
  if (!comPreposicao && (MEIO_DE_PAGAMENTO.has(dono.p) || VERBOS_DE_ORIGEM.has(dono.p))) return semDono;

  // Serviço (internet, luz, escola, aluguel) vem antes do cartão: um cartão chamado
  // "Internet" não transforma a conta de internet em fatura de cartão (spec item 5).
  if (servicoEm(texto, dono.i)) return { tipo: 'servico' };

  const comoCartao = (casado: Casado | 'ambiguo' | null, posicao: number): DonoDaFatura | null => {
    if (casado === 'ambiguo') return semDono;
    return casado ? { tipo: 'cartao', cartao: casado.cartao, inicio: posicao, fim: casado.fim, texto } : null;
  };
  // Regra b: nome completo (ou banco) primeiro, com "Cartão", "Crédito", "Meu" e mês.
  const completo = comoCartao(cartaoDitoEm(texto, dono.i, cartoes), dono.i);
  if (completo) return completo;
  // Só então tira "meu", depois "cartão/de crédito", e tenta de novo a cada passo.
  const pular = (padrao: RegExp, posicao: number) => { padrao.lastIndex = posicao; return posicao + (padrao.exec(texto)?.[0].length ?? 0); };
  const semPossessivo = pular(POSSESSIVO_DO_CARTAO, dono.i);
  const semPrefixo = pular(MARCA_DO_CARTAO, semPossessivo);
  for (const posicao of [semPossessivo, semPrefixo]) {
    if (posicao === dono.i) continue;
    const curto = comoCartao(cartaoDitoEm(texto, posicao, cartoes), posicao);
    if (curto) return curto;
  }
  // Nome parcial, desconhecido, emissor sem cartão, meio ou "cartão" sem nome: conferência.
  return semDono;
}

/** O cartão a baixar e o trecho normalizado onde ele foi dito; `null` manda para conferência. */
export function donoInequivocoDaFatura(fala: string, cartoes: CreditCard[]): { cartao: CreditCard; inicio: number; fim: number; texto: string } | null {
  const dono = lerDonoDaFatura(fala, cartoes);
  if (dono.tipo !== 'cartao' || !dono.cartao || dono.inicio === undefined || dono.fim === undefined) return null;
  const escolhido = dono.cartao;
  const nomeDoDono = nomeNormalizado(escolhido.name);
  const { texto } = dono;
  // Outro banco, emissor ou cartão fora do dono precisa estar marcado como meio de pagamento.
  const resto = texto.slice(0, dono.inicio) + ' '.repeat(dono.fim - dono.inicio) + texto.slice(dono.fim);
  const proprios = new Set([nomeDoDono, ...formasDoBanco(escolhido.bank)].filter(Boolean));
  const outros = new Set<string>();
  for (const cartao of cartoes) for (const nome of [nomeNormalizado(cartao.name), ...formasDoBanco(cartao.bank)]) {
    // Cartão chamado só com um mês nunca é dono; o mês na fala é o ciclo (spec item 4).
    if (nome && !proprios.has(nome) && !PERIODOS.has(nome)) outros.add(nome);
  }
  const mencoes: number[] = [];
  for (const nome of outros) {
    for (const m of resto.matchAll(new RegExp(`(?<![\\p{L}\\d-])${padraoDoNome(nome, '').source}(?![\\p{L}\\d-])`, 'gu'))) mencoes.push(m.index ?? 0);
  }
  const palavrasDoDono = new Set(texto.slice(dono.inicio, dono.fim).split(/[\s-]+/u));
  for (const m of resto.matchAll(emissoresNaFala)) {
    if (!proprios.has(m[0]) && !palavrasDoDono.has(m[0])) mencoes.push(m.index ?? 0);
  }
  if (mencoes.some((inicio) => !MARCA_DE_MEIO.test(resto.slice(0, inicio)))) return null;
  return { cartao: escolhido, inicio: dono.inicio, fim: dono.fim, texto };
}

export function cartaoInequivocoDaFatura(fala: string, cartoes: CreditCard[]): CreditCard | null {
  return donoInequivocoDaFatura(fala, cartoes)?.cartao ?? null;
}

/** Apaga (com espaços, mesmo tamanho) as ocorrências do nome normalizado `dito` no texto. */
function apagarNome(texto: string, dito: string): string {
  const nfc = texto.normalize('NFC');
  const normalizado = normalizarParaDono(nfc);
  let saida = nfc;
  const padrao = new RegExp(`(?<![\\p{L}\\d-])${padraoDoNome(dito.replace(/\s+/gu, ' ').trim(), '').source}(?![\\p{L}\\d-])`, 'gu');
  for (const m of normalizado.matchAll(padrao)) {
    const i = m.index ?? 0;
    saida = saida.slice(0, i) + ' '.repeat(m[0].length) + saida.slice(i + m[0].length);
  }
  return saida;
}

/**
 * Rota de fatura de CARTÃO. "Fatura" sozinha não basta: "fatura da internet",
 * "da escola" ou "da luz" é conta de serviço e segue o fluxo normal de despesa
 * (P2 do Auditor). Quem decide é o dono, lido por `lerDonoDaFatura`.
 */
export function ehPagamentoDeFaturaDeCartao(fala: string, cartoes: CreditCard[]): boolean {
  return mencionaPagamentoDeFatura(fala) && lerDonoDaFatura(fala, cartoes).tipo === 'cartao';
}

/*
 * CARTEIRA NA FALA DE FATURA (P1 da sonda livre, 06/12/2026). Só para o ramo de
 * fatura; `lib/heuristics.ts` (despesas e Granabô) não muda. Toda menção
 * "carteira/conta (corrente) (do/da/de) Nome" conta, inclusive "saiu da conta do
 * Inter", "débito em conta do Inter" e "via conta do Inter". O trecho inteiro sai da
 * fala antes de ler valor, ciclo e data: "Reserva de 100 reais", "Reserva de
 * Novembro" e "Dia 5" são nomes de carteira, não quantia, ciclo nem data.
 */
type CarteiraDita = { id: string; name: string };
const MENCAO_DE_CARTEIRA = /(?:(?<![\p{L}\d])(?:na|no|da|do|de|em|pela|pelo|via|para|pra|pro)\s+)?(?<![\p{L}\d])(?:carteira|conta)(?![\p{L}\d])(?:\s+(?:corrente|poupanca|digital)(?![\p{L}\d]))?(?:\s+d[aoe]s?(?![\p{L}\d]))?\s+/gu;

/** Carteiras cadastradas ditas na fala (sem repetição) e os trechos, em posições do texto NFC. */
export function carteirasDitasNaFatura<T extends CarteiraDita>(fala: string, carteiras: T[]): { carteiras: T[]; trechos: Array<[number, number]> } {
  const texto = normalizarParaDono(fala);
  const achadas = new Map<string, T>();
  const trechos: Array<[number, number]> = [];
  for (const mencao of texto.matchAll(MENCAO_DE_CARTEIRA)) {
    const posicao = (mencao.index ?? 0) + mencao[0].length;
    let melhor: { carteira: T; fim: number } | null = null;
    for (const carteira of carteiras) {
      const nome = nomeNormalizado(carteira.name);
      if (!nome) continue;
      const padrao = padraoDoNome(nome, 'uy');
      padrao.lastIndex = posicao;
      const casou = padrao.exec(texto);
      if (!casou || /[\p{L}\d]/u.test(texto[posicao + casou[0].length] ?? '')) continue;
      if (!melhor || posicao + casou[0].length > melhor.fim) melhor = { carteira, fim: posicao + casou[0].length };
    }
    if (melhor) {
      achadas.set(melhor.carteira.id, melhor.carteira);
      trechos.push([mencao.index ?? 0, melhor.fim]);
    }
  }
  return { carteiras: [...achadas.values()], trechos };
}

/** A fala com cada menção de carteira cadastrada trocada por espaços (mesmo tamanho). */
export function semCarteirasNaFala(fala: string, carteiras: CarteiraDita[]): string {
  let saida = fala.normalize('NFC');
  for (const [inicio, fim] of carteirasDitasNaFatura(saida, carteiras).trechos) {
    saida = saida.slice(0, inicio) + ' '.repeat(fim - inicio) + saida.slice(fim);
  }
  return saida;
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
  // O verbo abre a fala, ou vem logo depois do meio de pagamento ("no Pix do Inter,
  // paguei...", spec item 3): a posição do meio não muda o dono.
  if (!/^(?:(?:no|na|pelo|pela|via|por|atrav[ée]s|transferindo|saiu|pix|transfer[êe]ncia|usando)\b(?:(?!fatura)[^.;!?])*?\s+)?(?:já\s+|eu\s+|eu já\s+)?(?:paguei|quitei|abati)\b/iu.test(texto.trim().replace(/^[,;:\s]+/u, '')) ||
      /\?|\b(?:não|nao|ou|talvez|acho|corrigindo|quer dizer|digo)\b/iu.test(texto) ||
      // Falha, estorno, devolução, cancelamento, recusa ou dúvida desfazem o "paguei".
      CLAUSULA_QUE_DESFAZ.test(semAcento(texto))) return null;

  // Regra b: o nome do cartão é fixado ANTES de separar o período. O dono é lido na
  // fala original; o nome dito sai das duas falas e só então o ciclo é procurado.
  const dono = donoInequivocoDaFatura(falaOriginal, cartoes);
  if (!dono) return null;
  const { cartao } = dono;
  const dito = dono.texto.slice(dono.inicio, dono.fim);
  const originalSemDono = falaOriginal.normalize('NFC');
  const semDono = apagarNome(texto, dito);
  const { periodos } = separarPeriodos(semDono);
  if (periodos.length > 1 || separarPeriodos(originalSemDono.slice(0, dono.inicio) + ' '.repeat(dono.fim - dono.inicio) + originalSemDono.slice(dono.fim)).periodos.length !== periodos.length) return null;
  const periodo = periodos[0];
  let year: number | undefined;
  let month: number | undefined;
  if (periodo) {
    // "dia 5 de dezembro" é ambíguo aqui: pode ser o dia do pagamento.
    if (/(?:\bdia\s+)?\d{1,2}\s*$/iu.test(semDono.slice(0, periodo.index))) return null;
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
  }
  // "Deste mês" é o ciclo do mês da captura (spec item 4).
  const mesCorrente = /(?<![\p{L}\d])d?(?:est|ess)[ea]\s+m[êe]s(?![\p{L}\d])/iu.exec(semDono);
  if (mesCorrente) {
    if (periodo) return null;
    const [anoDaCaptura, mesDaCaptura] = referencia.referencia.split('-').map(Number);
    year = anoDaCaptura;
    month = mesDaCaptura - 1;
  }
  const textoDoCiclo = mesCorrente ? semDono.replace(mesCorrente[0], ' ') : semDono;
  const semPeriodo = periodo ? textoDoCiclo.replace(periodo[0], ' ') : textoDoCiclo;
  // "Vencida", "atrasada" e "em aberto" qualificam a fatura. Ciclo relativo ("anterior à
  // de outubro", "a do mês passado") não tem ciclo seguro, com ou sem mês explícito.
  if (CICLO_RELATIVO.test(semAcento(semPeriodo))) return null;
  // Ano dito fora do período ("ano passado paguei...") não tem ciclo seguro: revisão.
  if (/\banos?\b/iu.test(semPeriodo)) return null;
  if (saldoRestante.test(semAcento(semPeriodo))) return null;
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
