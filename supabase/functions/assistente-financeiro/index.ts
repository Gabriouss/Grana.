import { bancoDaCarteira, incluiSobra, memoriaDaCarteira, resolverEscopo, type EscopoCarteira } from './carteira.ts';
import { ehLancamentoDeSobra } from '../_shared/sobra-lancamento.ts';
import { lerCorpoLimitado } from '../_shared/request-body.ts';
// Grana. — Granabô, assistente financeiro com IA
//
// Edge Function que recebe a pergunta do usuário, chama o LLM com tool
// calling, executa as ferramentas determinísticas contra o Supabase, e
// devolve a resposta final.
//
// O LLM NUNCA vê o banco de dados nem gera valores em R$ por conta própria:
// ele escolhe qual ferramenta chamar, a ferramenta busca o número real, e o
// modelo só transforma esse número em frase natural. Isso garante que todo
// valor financeiro exibido ao usuário veio de uma consulta real, testada —
// nunca de geração livre.
//
// Configuração (supabase secrets set):
//   GEMINI_API_KEY    — modelo de chat
//   SUPABASE_URL      — já existe
//   SUPABASE_ANON_KEY — já existe
//
// Publicar COM verificação de JWT (o padrão):
//   supabase functions deploy assistente-financeiro

import { createClient } from 'npm:@supabase/supabase-js@2.112.3';
import { corsHeaders } from 'npm:@supabase/supabase-js@2.112.3/cors';
/* Mesmo dicionário sinônimo->categoria do whatsapp-webhook (mercado, ifood,
   uber, netflix... -> categoria real), compartilhado via _shared pra
   resolver sinônimo de forma DETERMINÍSTICA pra qualquer usuário, sem
   depender do modelo entender sozinho (achado testando em produção: "comida"
   às vezes resolve pra "Alimentação" sozinho, "mercado" não — inconsistente).
   Ver casarPorPalavraChave, mais abaixo. */
import { CATEGORY_KEYWORDS, normalizarParaBusca, contemPalavra, semValorMonetario } from '../_shared/category-keywords.ts';
import { calcularLivreParaGastar, ehCompraNoCredito, rotuloDiasRestantes } from '../_shared/caixa.ts';
/* Leitura determinística do lançamento escrito. Cópia guardada de
   `lib/heuristics.ts` (ver o cabeçalho do módulo e `__tests__/sync-parser.js`).
   Nada aqui vem do whatsapp-webhook: lançamento não pode depender de uma
   feature que será apagada. */
import {
  CATEGORIES,
  citaCarteira,
  descricaoDoLancamento,
  semNomeDaCategoria,
  categoriaServeAoTipo,
  decidirCategoria,
  textoDaCategoria,
  ehIntencaoBoleto,
  ehIntencaoCredito,
  entradaComIntencaoDeCredito,
  guessAmountFromText,
  guessTypeFromText,
  limparReferenciaCarteira,
  limparReferenciaCartao,
  matchCardByText,
  matchWalletByText,
  parseDiaVencimento,
  parseFormaPagamento,
  parseParcelas,
  parseRecorrencia,
} from '../_shared/interpretar-lancamento.ts';
import { fetchComTimeout, criarRateLimiter } from '../_shared/seguranca.ts';
import { consumirCotaIA, mensagemCotaEsgotada } from '../_shared/ai-quota.ts';
import {
  janelaFatura,
  mesFaturaDoLancamento,
  cicloRelativo,
  deslocamentoPedido,
  somaEmCentavos,
  cicloDaLinha,
  ehParcelaSeguinte,
  precisaDaCompraOriginal,
  type CicloFatura,
  type LinhaDeFatura,
} from '../_shared/fatura-ciclo.ts';
import {
  AINDA_NAO_REGISTREI,
  RECIBO_DE_LANCAMENTO,
  conduzirConversa,
  exemploElegivel,
  feedbackExplicito,
  fontesDoNomeDoLancamento,
  lancamentoPendenteDescartado,
  respostaFinalSegura,
  textoLancamentoConfiavel,
} from '../_shared/assistant-learning.ts';

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

/* Por que Gemini e não Groq, apesar de a Groq já estar configurada:
   a conta Groq deste projeto NÃO tem acesso a nenhum modelo Llama de chat.
   Verificado contra a própria API em 05/09/2026 — `llama-3.1-8b-instant` e
   `llama-3.3-70b-versatile` responderam 404 `model_not_found`, e a listagem
   de modelos da conta traz só Whisper (áudio), classificadores e os
   `openai/gpt-oss-*`, que são COBRADOS por token. Como custo zero é
   requisito, o chat migrou pro free tier do Gemini.

   A chave da Groq continua em uso e intocada: é ela que transcreve a voz em
   `processar-lancamento-voz`. São dois provedores para dois trabalhos.

   O endpoint do Gemini abaixo é o COMPATÍVEL com a API da OpenAI, e é isso
   que permite `tools`/`tool_choice` no mesmo formato — as ferramentas e o
   fluxo de duas passadas não mudaram uma linha ao trocar de provedor.

   Por que `gemini-3.5-flash-lite` e não `gemini-3.8-flash`: confirmado no
   painel de rate limits do AI Studio em 06/09/2026 — `gemini-3.8-flash`
   tem RPD (requisições por dia) = 20 no free tier deste projeto, o mesmo
   valor de TODA a linha "Flash" não-Lite (3.5, 3.6, 3.7, 3.8). Como cada
   pergunta do usuário gasta 2 chamadas (a de tool-calling e a de
   follow-up), 20/dia RPD sustenta ~10 perguntas por dia PRO APP INTEIRO,
   todos os usuários somados — foi o que estourou a cota no meio de uma
   bateria de teste. As variantes "Lite" (3.1 e 3.5) têm RPD = 500 e
   RPM = 15 (contra 5), 25x mais requisições diárias pelo mesmo custo
   zero. Escolhido 3.5 por ser a mais recente das duas com esse limite. */
const MODELO = 'gemini-3.5-flash-lite';
/* Backup pra retry, não escolha principal: mesmo teto generoso de free tier
   (RPD 500/RPM 15), só mais "antigo" que 3.5 — ver justificativa da escolha
   do MODELO acima. Existe só pra dar uma segunda chance num BACKEND
   diferente quando o principal está sobrecarregado (ver comentário de
   chamarLLMComRetry). */
const MODELO_FALLBACK = 'gemini-3.1-flash-lite';
const CHAT_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';

/**
 * O free tier do Gemini falha de dois jeitos, confirmados em teste ao vivo
 * em 06/09/2026: (a) uma chamada estoura os 30s de timeout e a PRÓXIMA,
 * segundos depois, responde normal — rede/latência pontual; e (b) o modelo
 * responde 503 "This model is currently experiencing high demand" — o
 * MODELO em si sobrecarregado, não a rede. O caso (b) foi visto bater duas
 * vezes seguidas na mesma chamada (timeout, depois 503 nesse mesmo modelo),
 * o que faz sentido: se o modelo está sob demanda alta, tentar de novo o
 * MESMO modelo 600ms depois tem boa chance de cair na mesma sobrecarga.
 *
 * Por isso a segunda tentativa troca pro `MODELO_FALLBACK` — um backend
 * independente — em vez de repetir o mesmo. Só tenta de novo em falha
 * TRANSIENTE (exceção de rede/timeout, 429, ou 5xx) — um 400/401 (payload ou
 * chave inválida) falharia do mesmo jeito em qualquer modelo, e repetir só
 * somaria latência sem chance de sucesso.
 */
async function chamarLLMComRetry(payload: Record<string, unknown>, deadline: number): Promise<Response> {
  const chamar = (modelo: string) =>
    fetchComTimeout(CHAT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${GEMINI_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...payload, model: modelo }),
    }, Math.max(1, Math.min(10_000, deadline - Date.now())));

  try {
    const res = await chamar(MODELO);
    if (res.ok || (res.status !== 429 && res.status < 500)) return res;
    console.warn(`[assistente-financeiro] ${MODELO} respondeu ${res.status}, tentando ${MODELO_FALLBACK}`);
  } catch (e) {
    console.warn(`[assistente-financeiro] erro de rede/timeout em ${MODELO}, tentando ${MODELO_FALLBACK}:`, e);
  }
  if (deadline - Date.now() < 1000) throw new Error('Tempo de consulta esgotado');
  return await chamar(MODELO_FALLBACK);
}

/* ── Rate limit best-effort ──────────────────────────────────────────────── */

const excedeuRateLimit = criarRateLimiter(60_000, 10);

/* ── Helpers ──────────────────────────────────────────────────────────────── */

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Data de hoje para quem lança, no fuso de São Paulo — a mesma conversão de
 *  `resumoScoreERitmo`. O servidor roda em UTC: com `toISOString()`, um
 *  lançamento feito depois das 21h de Brasília saía com a data do dia
 *  seguinte, e perto do fechamento isso muda a fatura da compra. */
const hojeEmSaoPaulo = (agora = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora);

/** O mesmo dia como `Date` ao meio-dia, para quem faz conta com getFullYear/
 *  getMonth/getDate. Com `new Date()` o servidor (UTC) já estava no dia
 *  seguinte depois das 21h de Brasília: o mês, os dias restantes e a data que
 *  o modelo lê no prompt saíam errados nessa janela. */
const hojeLocal = (): Date => new Date(hojeEmSaoPaulo() + 'T12:00:00');

/** '2026-09-06' -> '06/09/2026'. Só para o rótulo lido pelo usuário. */
function dataBR(isoStr: string): string {
  const [a, m, d] = isoStr.split('-');
  return `${d}/${m}/${a}`;
}

type ArgsPeriodo = {
  deslocamento_fatura?: number;
  ultimos_dias?: number;
  desde?: string;
  ate?: string;
  mes?: number;
  ano?: number;
  ano_inteiro?: boolean;
  fatura?: boolean;
  cartao?: string;
  categoria?: string;
};

/* `ciclo` existe quando o período é uma FATURA: aí quem decide se um
   lançamento entra é o ciclo dele (`cicloDaLinha`), não a data. */
type Periodo = { inicio: string; fim: string; rotulo: string; ciclo?: CicloFatura };

/**
 * Resolve as QUATRO formas de dizer um período, em ordem de precedência:
 * janela móvel ("últimos 15 dias"), intervalo explícito, ano inteiro, e
 * mês fechado. Sem nenhum argumento devolve o mês corrente, que era o
 * único comportamento possível antes disto — então nenhuma pergunta que
 * já funcionava muda de resposta.
 *
 * O `rotulo` não é enfeite: ele volta junto com os números e o system
 * prompt obriga a citá-lo. Sem isso o modelo responde "você gastou
 * R$ 340,00" sem dizer de qual janela, e quem perguntou "últimos 15
 * dias" entende que é do mês. Vem sem preposição ("últimos 15 dias", não
 * "nos últimos 15 dias") pra caber em qualquer frase.
 */
function resolverPeriodo(args: ArgsPeriodo): Periodo | { erro: string } {
  const hoje = hojeLocal();

  // 1. Janela móvel. Atravessa virada de mês e de ano sem tratamento
  //    especial: setDate() com valor negativo já rola pro mês anterior.
  if (typeof args.ultimos_dias === 'number' && Number.isFinite(args.ultimos_dias) && args.ultimos_dias > 0) {
    const n = Math.min(Math.round(args.ultimos_dias), 3650);
    const inicio = new Date(hoje);
    /* INCLUI hoje: "últimos 15 dias" = hoje + os 14 anteriores. É a
       leitura natural em português, e a alternativa erra por um dia
       todo dia. */
    inicio.setDate(inicio.getDate() - (n - 1));
    return { inicio: iso(inicio), fim: iso(hoje), rotulo: `últimos ${n} dias` };
  }

  /* 2. Intervalo explícito. O formato é validado porque uma string
        malformada iria direto pro .gte()/.lte(), voltaria vazia, e o
        modelo leria isso como "gastou zero" — a mentira exata que o
        desenho com ferramentas existe pra impedir. */
  if (args.desde || args.ate) {
    const inicio = args.desde && DATA_ISO.test(args.desde) ? args.desde : null;
    const fim = args.ate && DATA_ISO.test(args.ate) ? args.ate : iso(hoje);
    if (!inicio) return { erro: 'Data inicial ausente ou inválida. Use o formato AAAA-MM-DD.' };
    if (args.ate && !DATA_ISO.test(args.ate)) return { erro: 'Data final inválida. Use o formato AAAA-MM-DD.' };
    if (inicio > fim) return { erro: 'A data inicial é posterior à final.' };
    return { inicio, fim, rotulo: `${dataBR(inicio)} a ${dataBR(fim)}` };
  }

  // 3. Ano inteiro.
  const ano = args.ano ?? hoje.getFullYear();
  if (args.ano_inteiro && args.mes === undefined) {
    return { inicio: `${ano}-01-01`, fim: `${ano}-12-31`, rotulo: `${ano}` };
  }

  // 4. Mês fechado. Parâmetro público em 1-12, convertido pra 0-11 só aqui.
  const mesPedido = args.mes ?? hoje.getMonth() + 1;
  if (mesPedido < 1 || mesPedido > 12) return { erro: `Mês inválido: ${mesPedido}. Use de 1 a 12.` };
  const mes = mesPedido - 1;
  const ultimoDia = new Date(ano, mes + 1, 0).getDate();
  const nomeMes = new Date(ano, mes, 1).toLocaleDateString('pt-BR', { month: 'long' });
  return {
    inicio: `${ano}-${pad(mes + 1)}-01`,
    fim: `${ano}-${pad(mes + 1)}-${pad(ultimoDia)}`,
    rotulo: `${nomeMes} de ${ano}`,
  };
}

/** Argumentos de período que toda ferramenta com data expõe ao modelo. */
const PROPS_PERIODO = {
  deslocamento_fatura: { type: 'number', description: 'Para ciclos de cartão: 0=fatura atual, -1=anterior. Resolve pelo fechamento real de cada cartão; use em vez de mes/ano para referências relativas.' },
  ultimos_dias: {
    type: 'number',
    description: 'Janela móvel terminando hoje. Ex.: 15 para "nos últimos 15 dias", 30 para "no último mês corrido". Inclui o dia de hoje.',
  },
  desde: { type: 'string', description: 'Início de um intervalo explícito, no formato AAAA-MM-DD.' },
  ate: { type: 'string', description: 'Fim de um intervalo explícito, no formato AAAA-MM-DD. Omita para usar hoje.' },
  mes: { type: 'number', description: 'Mês fechado, de 1 (janeiro) a 12 (dezembro). Use junto com "ano".' },
  ano: { type: 'number', description: 'Ano com quatro dígitos. Ex.: 2026.' },
  ano_inteiro: { type: 'boolean', description: 'true para somar o ano inteiro indicado em "ano", de 1º de janeiro a 31 de dezembro.' },
} as const;

const PROPS_CICLO_FATURA = {
  fatura: {
    type: 'boolean',
    description: 'true quando a pergunta fala da fatura/ciclo do cartão. Nesse caso use as datas de fechamento, nunca o mês civil.',
  },
  cartao: { type: 'string', description: 'Nome do cartão, do jeito que o usuário falou. Se omitido, use todos os cartões (ou o único cartão cadastrado).' },
} as const;

type CartaoAssistente = { id: string; name: string; limit_amount: number; closing_day: number; due_day?: number };

const NOMES_MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function periodoExplicito(args: ArgsPeriodo): boolean {
  return args.ultimos_dias !== undefined || args.desde !== undefined || args.ate !== undefined || args.ano_inteiro === true;
}

/** Resolve a fatura pelo mês de FECHAMENTO, não pelo mês civil da compra. */
function periodoDaFatura(args: ArgsPeriodo, closingDay: number): Periodo | { erro: string } {
  const hoje = hojeLocal();
  let year: number;
  let month: number;

  if (args.deslocamento_fatura !== undefined) {
    if (!Number.isInteger(args.deslocamento_fatura) || Math.abs(args.deslocamento_fatura) > 120) return { erro: 'Deslocamento de fatura inválido.' };
    const ciclo = cicloRelativo(iso(hoje), closingDay, args.deslocamento_fatura);
    year = ciclo.year;
    month = ciclo.month;
  } else if (args.mes !== undefined) {
    const mes = Number(args.mes);
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) return { erro: `Mês de fatura inválido: ${args.mes}. Use de 1 a 12.` };
    year = Number(args.ano ?? hoje.getFullYear());
    if (!Number.isInteger(year) || year < 1900 || year > 2200) return { erro: `Ano inválido: ${args.ano}.` };
    month = mes - 1;
  } else {
    const cicloAtual = mesFaturaDoLancamento(iso(hoje), closingDay);
    year = cicloAtual.year;
    month = cicloAtual.month;
  }

  const janela = janelaFatura(year, month, closingDay);
  return {
    inicio: janela.inicio,
    fim: janela.fim,
    rotulo: `fatura de ${NOMES_MESES[month]} de ${year} (${janela.rotulo})`,
    ciclo: { year, month },
  };
}

type LinhaDeCredito = LinhaDeFatura & { id?: string; amount: number; card_id: string | null; type: string };
const COLUNAS_DE_FATURA = 'id, amount, card_id, category, occurred_on, type, installment_current, installment_total, parent_id';

/* Com cartão de fechamento 29-31, a parcela pode ter data fora da janela da
   fatura a que pertence (`cicloDaLinha`). A consulta ganha um mês de folga de
   cada lado, e o filtro por ciclo descarta o que sobra. */
function janelaDeConsulta(amplo: Periodo, cartoes: CartaoAssistente[]): Periodo {
  if (!cartoes.some((c) => precisaDaCompraOriginal(Number(c.closing_day)))) return amplo;
  const [yi, mi] = amplo.inicio.split('-').map(Number);
  const [yf, mf] = amplo.fim.split('-').map(Number);
  return { ...amplo, inicio: iso(new Date(yi, mi - 2, 1)), fim: iso(new Date(yf, mf + 1, 0)) };
}

/* Data da compra original das parcelas de cartão 29-31 que não vieram na
   consulta. Mesma regra da tela de Crédito (`fetchDatasDeCompra`). */
async function comprasOriginais(
  supabase: SupabaseClient,
  userId: string,
  linhas: LinhaDeCredito[],
  cartoes: CartaoAssistente[],
): Promise<Map<string, string>> {
  const datas = new Map<string, string>();
  for (const l of linhas) {
    if ((l.installment_total ?? 1) > 1 && (l.installment_current ?? 1) === 1 && l.id) datas.set(l.id, l.occurred_on);
  }
  const fechamento = new Map(cartoes.map((c) => [c.id, Number(c.closing_day)]));
  const faltam = [...new Set(linhas
    .filter((l) => ehParcelaSeguinte(l) && l.parent_id && !datas.has(l.parent_id)
      && l.card_id && precisaDaCompraOriginal(fechamento.get(l.card_id) ?? 0))
    .map((l) => l.parent_id as string))];
  if (!faltam.length) return datas;
  const { data, error } = await supabase.from('transactions').select('id, occurred_on').eq('user_id', userId).in('id', faltam);
  if (error) throw error;
  for (const l of (data ?? []) as Array<{ id: string; occurred_on: string }>) datas.set(l.id, l.occurred_on);
  return datas;
}

/* Um lançamento entra no período: pela FATURA quando o período é uma fatura,
   pela data quando é um intervalo pedido. `incerto` avisa quem responde. */
function linhaNoPeriodo(
  linha: LinhaDeCredito,
  card: CartaoAssistente,
  periodo: Periodo,
  datas: ReadonlyMap<string, string>,
): { dentro: boolean; incerto: boolean } {
  if (!periodo.ciclo) return { dentro: linha.occurred_on >= periodo.inicio && linha.occurred_on <= periodo.fim, incerto: false };
  const { ciclo, incerto } = cicloDaLinha(linha, Number(card.closing_day), datas);
  const dentro = ciclo.year === periodo.ciclo.year && ciclo.month === periodo.ciclo.month;
  // Sem a compra original, a data gravada pode apontar para a fatura vizinha.
  // Avise também quando o fallback excluir a parcela da fatura consultada.
  return { dentro, incerto };
}

const AVISO_PARCELA_INCERTA = ' Atenção: não achei a compra original de uma parcela próxima a esta fatura, então o total pode estar incompleto.';

/* Dinheiro entrando com intenção de crédito: não grava (ver
   `entradaComIntencaoDeCredito`). Não convida a repetir a mesma frase, que
   seria recusada de novo; aponta os dois caminhos que gravam. */
const RESPOSTA_ENTRADA_NO_CREDITO =
  'No cartão do Grana. só entram compras, então esse valor ficou de fora. ' +
  'Se foi uma compra no cartão, me diga o que comprou e quanto foi. ' +
  'Se o dinheiro caiu numa carteira, me diga quanto recebeu e em qual carteira.';

function intervaloMaisAmplo(periodos: Periodo[]): Periodo {
  if (!periodos.length) return { inicio: '9999-12-31', fim: '1900-01-01', rotulo: '' };
  const inicio = periodos.reduce((menor, p) => p.inicio < menor ? p.inicio : menor, periodos[0].inicio);
  const fim = periodos.reduce((maior, p) => p.fim > maior ? p.fim : maior, periodos[0].fim);
  return { inicio, fim, rotulo: `${dataBR(inicio)} a ${dataBR(fim)}` };
}

function formatarBRL(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Compara nomes ignorando acento e caixa. */
function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

/**
 * Casa o nome que o modelo pediu contra os nomes REAIS do usuário
 * (categoria, cartão, carteira). Exato primeiro, parcial depois. Devolve
 * `null` quando não casa, pra quem chamou poder responder com a lista
 * real em vez de somar zero linha e afirmar R$ 0,00.
 */
function casarNome(nomes: string[], pedido: string): string | null {
  const alvo = normalizar(pedido);
  if (!alvo) return null;
  return (
    nomes.find((n) => normalizar(n) === alvo) ??
    nomes.find((n) => normalizar(n).includes(alvo) || alvo.includes(normalizar(n))) ??
    null
  );
}

/**
 * Resolve sinônimo de categoria contra CATEGORY_KEYWORDS (o mesmo dicionário
 * do whatsapp-webhook: "mercado"/"ifood"/"uber"/"netflix"... -> categoria
 * real), DETERMINÍSTICO pra qualquer usuário — ao contrário do modelo, que
 * às vezes entende o sinônimo sozinho e às vezes não (achado testando em
 * produção: "comida" resolveu pra "Alimentação" sozinho numa pergunta, mas
 * "mercado" não resolveu na outra, mesmo sendo o mesmo tipo de sinônimo).
 *
 * Só resolve pra uma categoria que o usuário TEM de verdade — as 9 chaves de
 * CATEGORY_KEYWORDS são as categorias PADRÃO, mas o usuário pode ter
 * renomeado ou excluído qualquer uma delas, então `nomes.includes(catName)`
 * é obrigatório antes de aceitar o casamento.
 */
function casarPorPalavraChave(nomes: string[], pedido: string): string | null {
  const alvo = normalizarParaBusca(semValorMonetario(pedido));
  for (const [catName, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (!nomes.includes(catName)) continue;
    if (keywords.some((kw) => contemPalavra(alvo, kw))) return catName;
  }
  return null;
}

/**
 * Mesma resolução de `casarNome`, mas com memória: um apelido que este
 * usuário já usou antes pra este domínio ('categoria' | 'cartao' |
 * 'carteira') é lembrado e passa a resolver DIRETO, sem depender do
 * casamento difuso de novo. Quando o difuso resolve algo, o apelido é
 * gravado pra a próxima chamada já cair no atalho — é o mecanismo
 * "aprender vocabulário": um apelido não coberto por CATEGORY_KEYWORDS vira
 * conhecido uma vez, e da segunda pergunta em diante nem precisa mais da
 * heurística difusa.
 *
 * Ordem de resolução: exato -> memória pessoal (uma correção já ensinada
 * pelo usuário sempre vale mais que uma suposição genérica) -> dicionário de
 * sinônimo padrão (só pra domínio 'categoria', determinístico, sem custo de
 * rede) -> casamento difuso por trecho de texto (último recurso, e o único
 * que aprende).
 *
 * Falha de leitura/escrita na memória NUNCA impede a resposta: é reforço
 * de aprendizado, não parte crítica do caminho de resolver o nome.
 */
async function casarNomeComMemoria(
  supabase: SupabaseClient,
  userId: string,
  dominio: 'categoria' | 'cartao' | 'carteira',
  nomes: string[],
  pedido: string
): Promise<string | null> {
  const alvo = normalizar(pedido);
  if (!alvo) return null;

  const exato = nomes.find((n) => normalizar(n) === alvo);
  if (exato) return exato;

  try {
    const { data } = await supabase
      .from('assistant_memory')
      .select('valor')
      .eq('user_id', userId)
      .eq('tipo', 'vocabulario')
      .eq('chave', `${dominio}:${alvo}`)
      .maybeSingle();
    const lembrado = data?.valor as string | undefined;
    /* Só usa se o nome lembrado ainda existir de verdade — evita responder
       com uma categoria/cartão/carteira que foi renomeada ou excluída
       desde que o apelido foi aprendido. */
    if (lembrado && nomes.includes(lembrado)) return lembrado;
  } catch (e) {
    console.error('[assistente-financeiro] erro ao ler vocabulário:', e);
  }

  if (dominio === 'categoria') {
    const porPalavraChave = casarPorPalavraChave(nomes, pedido);
    if (porPalavraChave) return porPalavraChave;
  }

  const difuso = nomes.find((n) => normalizar(n).includes(alvo) || alvo.includes(normalizar(n))) ?? null;
  if (difuso) {
    try {
      await supabase.rpc('registrar_memoria_assistente', {
        p_user_id: userId, p_tipo: 'vocabulario', p_chave: `${dominio}:${alvo}`, p_valor: difuso,
      });
    } catch (e) {
      console.error('[assistente-financeiro] erro ao gravar vocabulário:', e);
    }
  }
  return difuso;
}

/* ── Ferramentas (tool definitions para o LLM) ───────────────────────────── */

const TOOLS = [
  {
    type: 'function' as const,
    function: {
      name: 'consultarLancamentos',
      description:
        'Consulta LIVRE sobre os lançamentos do usuário. É a ferramenta mais poderosa e deve ser a ' +
        'primeira escolha para qualquer pergunta sobre gastos, receitas ou compras que as outras ' +
        'ferramentas não cubram exatamente. Combine filtros à vontade. ' +
        'Exemplos: "meu maior gasto do ano" (operacao=maior, ano_inteiro), ' +
        '"quantas vezes pedi iFood" (descricao_contem=iFood, operacao=contar), ' +
        '"quanto gastei parcelado no Nubank" (cartao=Nubank, apenas_parcelados=true, operacao=somar), ' +
        '"quanto gastei por categoria em agosto" (agrupar_por=categoria, mes=8), ' +
        '"gastos acima de 200 reais" (valor_minimo=200, operacao=listar).',
      parameters: {
        type: 'object',
        properties: {
          ...PROPS_PERIODO,
          fatura: { type: 'boolean', description: 'true somente quando a pergunta pede o ciclo da fatura. Use junto com cartao para filtrar pela fatura real, não pelo mês civil.' },
          tipo: { type: 'string', enum: ['in', 'out'], description: '"out" para gastos/saídas, "in" para receitas/entradas. Omita para incluir os dois.' },
          categoria: { type: 'string', description: 'Nome da categoria, do jeito que o usuário falou. Será casado com as categorias reais dele.' },
          descricao_contem: { type: 'string', description: 'Trecho do texto da descrição. Ex.: "iFood", "Uber", "farmácia".' },
          forma_pagamento: {
            type: 'string',
            description: 'Use "credito" para compras no cartão de crédito e "fora_do_credito" para débito, Pix e dinheiro. ' +
              'O Grana. junta débito, Pix e dinheiro num grupo só, porque a forma só fica registrada quando é dita no lançamento. ' +
              'Sem enum de propósito: o validador recusa valor fora da lista, e um "débito" vindo do modelo tem de virar fora_do_credito, não erro.',
          },
          cartao: { type: 'string', description: 'Nome do cartão de crédito, do jeito que o usuário falou.' },
          carteira: { type: 'string', description: 'Nome da carteira/conta, do jeito que o usuário falou.' },
          banco: { type: 'string', description: 'Nome do banco.' },
          valor_minimo: { type: 'number', description: 'Considera apenas lançamentos de valor maior ou igual a este.' },
          valor_maximo: { type: 'number', description: 'Considera apenas lançamentos de valor menor ou igual a este.' },
          apenas_parcelados: { type: 'boolean', description: 'true para considerar apenas compras parceladas.' },
          apenas_recorrentes: { type: 'boolean', description: 'true para considerar apenas lançamentos recorrentes.' },
          operacao: {
            type: 'string',
            enum: ['somar', 'contar', 'media', 'listar', 'maior', 'menor'],
            description: 'O que fazer com os lançamentos filtrados. "somar" é o padrão para "quanto gastei".',
          },
          agrupar_por: {
            type: 'string',
            enum: ['categoria', 'mes', 'forma_pagamento', 'cartao', 'descricao'],
            description: 'Quebra o resultado em grupos. Use para perguntas do tipo "quanto gastei em cada X".',
          },
          limite: { type: 'number', description: 'Quantas linhas ou grupos devolver. Padrão 10, máximo 50.' },
        },
        required: ['operacao'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'gastoPorCategoria',
      description:
        'Retorna o total gasto em UMA categoria, em qualquer período. ' +
        'Use quando o usuário perguntar "quanto gastei em Alimentação", "gastos com Transporte nos últimos 15 dias", etc.',
      parameters: {
        type: 'object',
        properties: {
          ...PROPS_PERIODO,
          ...PROPS_CICLO_FATURA,
          categoria: {
            type: 'string',
            /* NÃO listar categorias de exemplo aqui. A lista anterior trazia
               seis nomes ("Alimentação", "Transporte", ...) e o modelo passou
               a tratá-la como A lista de categorias existentes, recusando
               consultar qualquer outra — mesmo o código sabendo resolver
               qualquer nome contra as categorias reais do usuário. */
            description:
              'Nome da categoria exatamente como o usuário falou. Cada usuário cria as próprias ' +
              'categorias, então NUNCA presuma que uma categoria não existe: sempre tente consultar. ' +
              'Se o nome não casar, a ferramenta devolve a lista real das categorias dele.',
          },
        },
        required: ['categoria'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'boletosAVencer',
      description:
        'Retorna os boletos/contas a pagar pendentes num período. ' +
        'Use quando o usuário perguntar sobre boletos, contas a pagar, contas pendentes.',
      parameters: { type: 'object', properties: { ...PROPS_PERIODO }, required: [] },
    },
  },
  {
    type: 'function' as const,
      function: {
        name: 'resumoCredito',
      description:
        'Retorna gastos da FATURA do cartão usando o ciclo de fechamento real (por exemplo, 20/08 a 19/09), nunca o mês civil. ' +
        'Use sempre que o usuário mencionar cartão, crédito, compra no cartão ou fatura, mesmo que ele não use a palavra fatura. ' +
        '"mês" e "ano" significam o mês em que a fatura fecha. ' +
        'Aceita filtro por cartão e categoria e separa cartões diferentes em linhas próprias.',
      parameters: {
        type: 'object',
        properties: {
          ...PROPS_PERIODO,
          cartao: { type: 'string', description: 'Nome do cartão, do jeito que o usuário falou. Omita para mostrar cada cartão separado.' },
          categoria: { type: 'string', description: 'Categoria da compra, se o usuário pediu uma categoria específica dentro da fatura.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'livreParaGastar',
      description:
        'Retorna o Livre para gastar do MÊS ATUAL, uma projeção feita com o que o usuário registrou, sem garantia de que as contas do mês estejam cobertas. ' +
        'É o "livre para gastar": entradas menos saídas de caixa do mês, menos o guardado em metas. ' +
        'Boleto pendente ou atrasado não entra: ele pesa quando é pago. ' +
        'Use quando o usuário perguntar "quanto posso gastar", "quanto tenho livre", "quanto sobra". ' +
        'Só existe para o mês corrente, porque é uma projeção dos dias que ainda faltam. ' +
        'Para saber quanto sobrou num mês já fechado, use resumoMes.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'resumoMes',
      description:
        'Retorna uma visão geral de um período: total de receitas, total de gastos e saldo. ' +
        'Use quando o usuário perguntar "como está meu mês", "resumo do mês", "quanto sobrou em maio", ' +
        '"como estão minhas finanças".',
      parameters: { type: 'object', properties: { ...PROPS_PERIODO }, required: [] },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'resumoMetas',
      description:
        'Retorna as metas/cofrinhos do usuário: quanto já foi guardado, quanto falta e o prazo. ' +
        'Use para "quanto já guardei", "quanto falta pra minha meta", "como estão meus cofrinhos".',
      parameters: {
        type: 'object',
        properties: {
          meta: { type: 'string', description: 'Nome da meta, se o usuário citou uma específica. Omita para listar todas.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'comprometimentoFuturo',
      description:
        'Projeta quanto já está comprometido nos próximos meses (contas recorrentes + parcelas de compras parceladas). ' +
        'Use para "quanto tenho comprometido", "o que já está comprometido pra frente", "quanto vou pagar nos próximos meses".',
      parameters: {
        type: 'object',
        properties: {
          meses: { type: 'number', description: 'Quantos meses projetar, incluindo o atual. Padrão 6, máximo 24.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'alertaDeLimiteCartao',
      description:
        'Mostra quanto de cada limite de cartão de crédito já foi usado no mês atual. ' +
        'Use para "estou perto do limite", "quanto sobrou do meu limite", "como está meu cartão".',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'perfilFinanceiro',
      description:
        'Retorna o perfil/arquétipo financeiro que o usuário obteve no diagnóstico do app. ' +
        'Use para "qual é o meu perfil", "qual meu arquétipo financeiro".',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'resumoScoreERitmo',
      description:
        'Retorna o Score Grana (0 a 1000) e a sequência de dias seguidos registrando (Ritmo da Semana). ' +
        'Use para "qual meu score", "quantos dias seguidos venho registrando", "como está meu ritmo".',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'retrospectivaDoMes',
      description:
        'Resumo completo do MÊS ANTERIOR já fechado: entradas, saídas, maior despesa, categoria campeã, ' +
        'boletos pagos, comprometido fixo e comparação com o mês anterior a esse. ' +
        'Use para "como foi meu mês passado", "resumo do mês anterior", "retrospectiva". ' +
        'Sempre o mês anterior ao atual — não aceita outro período.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'lembrarFato',
      description:
        'Guarda um fato que o USUÁRIO AFIRMOU sobre a própria vida financeira, pra lembrar nas próximas conversas ' +
        '(ex.: "meu salário cai todo dia 5", "considero Mercado uma categoria essencial", "moro sozinho"). ' +
        'Use SOMENTE quando o usuário disser algo factual sobre si mesmo, com as próprias palavras. ' +
        'NUNCA use para registrar uma dedução ou opinião sua sobre o comportamento do usuário.',
      parameters: {
        type: 'object',
        properties: {
          chave: { type: 'string', description: 'Rótulo curto do fato, em minúsculas com underscore. Ex.: "dia_do_salario".' },
          fato: { type: 'string', description: 'O fato em si, como uma frase curta e objetiva.' },
        },
        required: ['chave', 'fato'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'lembrarPreferencia',
      description:
        'Guarda uma preferência explícita do usuário sobre COMO o Granabô deve responder nas próximas conversas. ' +
        'Use quando ele disser "aprenda", "guarde", "da próxima vez", "quero que você responda assim" ou corrigir o formato da resposta. ' +
        'A preferência só pode mudar formato/seleção da consulta; nunca substitui números reais, ciclo de fatura ou regras de segurança.',
      parameters: {
        type: 'object',
        properties: {
          chave: { type: 'string', description: 'Rótulo curto em minúsculas com underscore. Ex.: "ciclo_fatura", "formato_resposta".' },
          preferencia: { type: 'string', description: 'A regra de resposta que o usuário pediu, em uma frase objetiva.' },
        },
        required: ['chave', 'preferencia'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'naoConsegui',
      description:
        'Chame esta ferramenta, em vez de só escrever uma desculpa, sempre que NENHUMA outra ferramenta ' +
        'conseguir responder à pergunta. Isso registra a lacuna para que o time do Grana. saiba o que o ' +
        'assistente ainda não sabe responder — não é uma falha em chamá-la, é a forma certa de admitir o limite.',
      parameters: {
        type: 'object',
        properties: {
          motivo: { type: 'string', description: 'Por que não deu pra responder — o que faltou ou que tipo de pergunta é essa.' },
        },
        required: ['motivo'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'ensinarApelido',
      description:
        'Registra que um apelido/sinônimo que o usuário usa corresponde a uma categoria, cartão ou carteira ' +
        'real dele (ex.: "comida" para a categoria "Alimentação", "nu" para o cartão "Nubank"). ' +
        'Use isso quando o usuário usar um nome que NÃO bate exatamente com nada, e você já sabe — porque ele ' +
        'confirmou nesta conversa, ou porque é um sinônimo óbvio de uma categoria/cartão/carteira real dele — ' +
        'qual é o nome de verdade. O casamento automático só reconhece nomes parecidos por trecho de texto ' +
        '(ex.: "Aliment" bate com "Alimentação" sozinho); sinônimos de verdade como "comida" só resolvem se ' +
        'você chamar esta ferramenta. Depois de ensinado, o apelido passa a resolver direto, sem perguntar de novo.',
      parameters: {
        type: 'object',
        properties: {
          dominio: { type: 'string', enum: ['categoria', 'cartao', 'carteira'], description: 'A que tipo de coisa o apelido se refere.' },
          apelido: { type: 'string', description: 'O termo que o usuário usou. Ex.: "comida".' },
          nome_real: { type: 'string', description: 'O nome exato, como está cadastrado no app. Ex.: "Alimentação".' },
        },
        required: ['dominio', 'apelido', 'nome_real'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'criarLancamento',
      description:
        'REGISTRA de verdade um gasto ou uma receita na conta do usuário. É a ÚNICA forma de criar um ' +
        'lançamento — sem chamar esta ferramenta, nada é salvo, e afirmar que salvou seria mentira.\n' +
        'Chame quando o usuário PEDIR para registrar: "lança 20 de almoço", "anota um uber de 15", ' +
        '"registra 2500 de salário", "coloca aí 50 no mercado".\n' +
        'NÃO chame quando ele apenas COMENTAR um gasto dentro de uma pergunta ou de um desabafo ' +
        '("gastei muito com comida esse mês", "acho que paguei 200 no mercado, será?"). Comentar não é pedir ' +
        'para registrar, e um lançamento criado sem querer é dinheiro errado na conta de alguém.\n' +
        'Passe em `texto` a frase do lançamento COMO O USUÁRIO ESCREVEU, incluindo valor, o que foi, e o que ' +
        'ele tiver dito sobre forma de pagamento, cartão, carteira ou repetição. Não traduza o valor para ' +
        'número nem reescreva: quem lê o valor é o servidor, de forma determinística.\n' +
        'Se faltar alguma coisa (valor ambíguo, categoria ou cartão que não dá para deduzir), a ferramenta ' +
        'NÃO grava e devolve o que falta — repasse a pergunta ao usuário e chame de novo quando ele responder, ' +
        'desta vez com a frase completa (a original mais o que ele esclareceu).',
      parameters: {
        type: 'object',
        properties: {
          texto: {
            type: 'string',
            description:
              'A frase do lançamento, como o usuário disse. Ex.: "almoço 20 reais no pix", ' +
              '"mercado 230 parcelado em 3x no cartão C6", "salário 2500".',
          },
        },
        required: ['texto'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'desfazerUltimoLancamento',
      description:
        'Apaga o último lançamento que VOCÊ criou para este usuário nos últimos 30 minutos. ' +
        'Chame quando ele disser que errou logo depois de você registrar algo: "desfaz", "apaga isso", ' +
        '"não era isso", "errei o valor". Não alcança lançamentos feitos pela voz, pelo widget ou à mão — ' +
        'para esses, oriente a apagar pela tela de Lançamentos.',
      parameters: { type: 'object', properties: {} },
    },
  },
];

/* ── Execução das ferramentas ────────────────────────────────────────────── */

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

/* `usuario` vem inteiro, e não só o id, porque o diagnóstico financeiro do
   app NÃO fica em tabela: vive em `user_metadata`, que a chamada de
   autenticação já devolve no início do handler. Passar o objeto adiante
   evita uma segunda ida à Auth API só pra ler algo que já está em mãos. */
type UsuarioAutenticado = { id: string; user_metadata?: Record<string, unknown> | null };

for (const ferramenta of TOOLS) {
  if (!['naoConsegui', 'desfazerUltimoLancamento'].includes(ferramenta.function.name)) {
    Object.assign(ferramenta.function.parameters.properties, {
      carteira: { type: 'string', description: 'Nome da carteira somente quando o usuário a citou explicitamente. O servidor valida a posse.' },
    });
  }
}

async function executarResumoCredito(
  args: ArgsPeriodo,
  supabase: SupabaseClient,
  userId: string,
): Promise<string> {
  const { data: cardsData, error: erroCards } = await supabase
    .from('credit_cards')
    .select('id, name, limit_amount, closing_day, due_day')
    .eq('user_id', userId);
  if (erroCards) throw erroCards;
  const cards = (cardsData ?? []) as CartaoAssistente[];

  let categoriaCasada: string | null = null;
  const categoriaPedida = String(args.categoria ?? '').trim();
  if (categoriaPedida) {
    const { data: categorias, error: erroCategorias } = await supabase
      .from('categories')
      .select('name')
      .eq('user_id', userId);
    if (erroCategorias) throw erroCategorias;
    const nomes = (categorias ?? []).map((c: { name: string }) => c.name);
    categoriaCasada = await casarNomeComMemoria(supabase, userId, 'categoria', nomes, categoriaPedida);
    if (!categoriaCasada) {
      return 'Não existe categoria chamada "' + categoriaPedida + '". As categorias do usuário são: ' + nomes.join(', ') + '.';
    }
  }

  const cartaoPedida = String(args.cartao ?? '').trim();
  let cardsAlvo = cards;
  if (cartaoPedida) {
    const nomeCard = await casarNomeComMemoria(supabase, userId, 'cartao', cards.map((c) => c.name), cartaoPedida);
    if (!nomeCard) {
      return cards.length
        ? 'Não existe cartão chamado "' + cartaoPedida + '". Os cartões do usuário são: ' + cards.map((c) => c.name).join(', ') + '.'
        : 'O usuário não tem nenhum cartão de crédito cadastrado.';
    }
    cardsAlvo = cards.filter((c) => c.name === nomeCard);
  }

  /* Sem cartão cadastrado, preserva a consulta de crédito antiga. Com cartão,
     o padrão é a fatura em aberto de cada cartão. mes/ano indicam o mês
     em que a fatura fecha; só uma janela móvel/exata continua sendo civil. */
  if (!cards.length) {
    const periodo = resolverPeriodo(args);
    if ('erro' in periodo) return periodo.erro;
    const q = supabase
      .from('transactions')
      .select('amount, category, type')
      .eq('user_id', userId)
      .eq('payment_method', 'credit')
      .eq('type', 'out')
      .gte('occurred_on', periodo.inicio)
      .lte('occurred_on', periodo.fim);
    const { data, error } = await q;
    if (error) throw error;
    const linhas = (data ?? []) as Array<{ amount: number; category: string; type: string }>;
    const filtradas = categoriaCasada ? linhas.filter((l) => l.category === categoriaCasada) : linhas;
    const total = somaEmCentavos(filtradas.map((linha) => linha.amount));
    return 'O usuário gastou R$ ' + formatarBRL(total) + ' no crédito' +
      (categoriaCasada ? ' em ' + categoriaCasada : '') + '. Período consultado: ' + periodo.rotulo + '. Cite esse período na resposta.';
  }

  const usarCiclo = !periodoExplicito(args);
  let periodos: Array<{ card: CartaoAssistente; periodo: Periodo }>;
  if (usarCiclo) {
    const resolvidos = cardsAlvo.map((card) => ({ card, periodo: periodoDaFatura(args, Number(card.closing_day)) }));
    const erroPeriodo = resolvidos.find((item) => 'erro' in item.periodo);
    if (erroPeriodo && 'erro' in erroPeriodo.periodo) return erroPeriodo.periodo.erro;
    periodos = resolvidos as Array<{ card: CartaoAssistente; periodo: Periodo }>;
  } else {
    const periodo = resolverPeriodo(args);
    if ('erro' in periodo) return periodo.erro;
    periodos = cardsAlvo.map((card) => ({ card, periodo }));
  }

  const amplo = intervaloMaisAmplo(periodos.map((item) => item.periodo));
  const consulta = usarCiclo ? janelaDeConsulta(amplo, cardsAlvo) : amplo;
  const { data, error } = await supabase
    .from('transactions')
    .select(COLUNAS_DE_FATURA)
    .eq('user_id', userId)
    .eq('payment_method', 'credit')
    .eq('type', 'out')
    .gte('occurred_on', consulta.inicio)
    .lte('occurred_on', consulta.fim);
  if (error) throw error;

  let linhas = (data ?? []) as Array<LinhaDeCredito & { category: string }>;
  const datas = usarCiclo ? await comprasOriginais(supabase, userId, linhas, cardsAlvo) : new Map<string, string>();
  if (categoriaCasada) linhas = linhas.filter((linha) => linha.category === categoriaCasada);
  let parcelaIncerta = false;
  const somaDoCartao = (card: CartaoAssistente, periodo: Periodo) => somaEmCentavos(
    linhas
      .filter((linha) => {
        const pertence = linha.card_id === card.id || (linha.card_id === null && cards.length === 1);
        if (!pertence) return false;
        const { dentro, incerto } = linhaNoPeriodo(linha, card, periodo, datas);
        if (incerto) parcelaIncerta = true;
        return dentro;
      })
      .map((linha) => linha.amount));

  const totais = periodos.map(({ card, periodo }) => ({ card, periodo, total: somaDoCartao(card, periodo) }));
  const avisoParcela = parcelaIncerta ? AVISO_PARCELA_INCERTA : '';
  const totalCartoes = somaEmCentavos(totais.map((item) => item.total));
  const textoCategoria = categoriaCasada ? ' em ' + categoriaCasada : '';
  if (cartaoPedida || cardsAlvo.length === 1) {
    const item = totais[0];
    return 'O usuário gastou R$ ' + formatarBRL(item.total) + textoCategoria + ' na fatura do cartão ' + item.card.name + '. ' +
      'Período consultado: ' + item.periodo.rotulo + '. Cite o ciclo da fatura na resposta.' + avisoParcela;
  }

  const idsConhecidos = new Set(cards.map((card) => card.id));
  const semCartao = somaEmCentavos(linhas
    .filter((linha) => !linha.card_id || !idsConhecidos.has(linha.card_id))
    .map((linha) => linha.amount));
  const detalhes = totais.map((item) =>
    '- ' + item.card.name + ': R$ ' + formatarBRL(item.total) + ' (' + item.periodo.rotulo + ')'
  );
  if (semCartao > 0) detalhes.push('- Sem cartão vinculado: R$ ' + formatarBRL(semCartao) + ' (ciclo indeterminado)');
  const total = totalCartoes + semCartao;
  return 'Gastos' + textoCategoria + ' nas faturas dos cartões: R$ ' + formatarBRL(total) + ' no total.\n' +
    detalhes.join('\n') + '\nCada cartão está separado pelo próprio ciclo de fechamento; cite os intervalos na resposta.' + avisoParcela;
}

/**
 * Registra um lançamento a partir da frase do usuário.
 *
 * O valor, o tipo, a descrição, a categoria, a carteira, o cartão, a forma de
 * pagamento e a recorrência saem TODOS do interpretador determinístico
 * (`_shared/interpretar-lancamento.ts`, cópia guardada de `lib/heuristics.ts`),
 * nunca do modelo. O modelo escolhe CHAMAR a ferramenta e repassa a frase; ele
 * não decide quanto é. Um valor vindo por argumento de JSON seria a mesma
 * geração livre que a regra 1 do prompt proíbe — só que gravada no banco.
 *
 * Quando falta informação, NÃO grava: devolve o que falta em texto, para o
 * modelo perguntar. É o mesmo desenho do widget e do bot: só registra o que
 * está inequívoco.
 */
/* Os textos que devolvem "Ainda não registrei nada" chegam à pessoa como
   estão: `resultadoValido` os aceita, e `respostaFinalSegura` troca a redação
   do modelo pelo resultado da escrita. Por isso são escritos para quem usa o
   app — até 16/09/2026 eles diziam "Pergunte ao usuário…" e "Confirme isso ao
   usuário…", e era isso que aparecia no Granachat. Os que o filtro recusa
   ("não existe", "não há … cadastrado", "não consegui") passam pelo modelo e
   seguem escritos para ele. */
async function executarCriarLancamento(
  texto: string,
  supabase: SupabaseClient,
  userId: string,
  fontesNome: string[] = [],
  escopo?: EscopoCarteira
): Promise<string> {
  const frase = texto.trim();
  if (!frase) return 'Faltou a frase do lançamento. Peça ao usuário o que ele quer registrar e quanto foi.';

  const [carteirasRes, categoriasRes, cartoesRes, apelidosRes] = await Promise.all([
    supabase.from('wallets').select('id, name, is_default').eq('user_id', userId),
    supabase.from('categories').select('name, color, is_default').eq('user_id', userId),
    supabase.from('credit_cards').select('id, name, bank, wallet_id').eq('user_id', userId),
    supabase.from('assistant_memory').select('chave, valor').eq('user_id', userId).eq('tipo', 'vocabulario'),
  ]);
  if (carteirasRes.error) throw carteirasRes.error;
  if (categoriasRes.error) throw categoriasRes.error;
  if (cartoesRes.error) throw cartoesRes.error;

  const carteiras = (carteirasRes.data ?? []) as Array<{ id: string; name: string; is_default: boolean }>;
  const categorias = (categoriasRes.data ?? []) as Array<{ name: string; color: string; is_default: boolean }>;
  const cartoes = (cartoesRes.data ?? []) as Array<{ id: string; name: string; bank: string; wallet_id: string | null }>;

  if (!carteiras.length) {
    return 'O usuário não tem nenhuma carteira cadastrada. Sem carteira não dá para lançar: peça para ele criar uma no app antes.';
  }

  /* Carteira citada na frase manda; senão, a padrão. Citar uma que não existe
     é erro de quem falou, não motivo para jogar o dinheiro na padrão. */
  const carteiraCitada = matchWalletByText(frase, carteiras);
  if (carteiraCitada && carteiras.filter((c) => normalizar(c.name) === normalizar(carteiraCitada.name)).length !== 1) return 'Não consegui identificar uma única carteira com esse nome. Esclareça a carteira. NÃO registrei nada.';
  /* "Conta de luz" é conta a pagar, não carteira (achado B2, 26/09/2026):
     mesma função da voz no app e no widget. */
  const mencionouCarteira = citaCarteira(frase);
  if (mencionouCarteira && !carteiraCitada) {
    return 'Não existe carteira com esse nome. As carteiras do usuário são: ' +
      carteiras.map((c) => c.name).join(', ') + '. Pergunte qual é a certa. NÃO registrei nada.';
  }
  const carteira = carteiraCitada ?? carteiras.find((c) => c.id === escopo?.id) ?? carteiras.find((c) => c.is_default);
  if (!carteira) return 'Não consegui encontrar a carteira Principal. Escolha uma carteira antes de registrar.';
  const financeiro = carteiraCitada ? limparReferenciaCarteira(frase, carteira.name) : frase;

  const valor = guessAmountFromText(financeiro);
  if (!Number.isFinite(valor) || valor <= 0) {
    return 'Não identifiquei o valor nessa frase. Me diz quanto foi, em reais (ex.: "almoço 38,50"). ' + AINDA_NAO_REGISTREI;
  }

  /* Tipo lido SEM o nome do cartão citado: com um cartão chamado "Salário",
     "uber 18,99 no crédito Salário" saía como ENTRADA e ia para a carteira em
     vez da fatura (achado de 23/09/2026 junto da guarda de estorno). A voz
     lê o tipo do mesmo jeito (`textoDaCategoria` em `lib/widget-voz-task.ts`). */
  const cartaoNaFrase = ehIntencaoCredito(financeiro) ? matchCardByText(financeiro, cartoes) : null;
  if (cartaoNaFrase && (cartaoNaFrase.wallet_id ?? carteiras.find((c) => c.is_default)?.id) !== carteira.id) {
    return 'Esse cartão pertence a outra carteira. Esclareça a carteira ou o cartão antes de registrar. NÃO registrei nada.';
  }
  const tipo = guessTypeFromText(cartaoNaFrase ? limparReferenciaCartao(financeiro, cartaoNaFrase) : financeiro);
  /* O nome sai da frase que PEDIU o lançamento, e não da junção dela com a
     resposta a uma pergunta minha — ver `fontesDoNomeDoLancamento`. A resposta
     só batiza quando a frase original dá o nome genérico ("Pagamento"), isto
     é, quando não tinha nome nenhum. */
  const fontesDoNome = fontesNome.length ? fontesNome : [frase];
  const nomeGenerico = descricaoDoLancamento('', tipo);
  /* Com a categoria já decidida, a palavra que só a repete sai do nome
     (`semNomeDaCategoria`, a mesma da voz). Antes disso, na pergunta de
     categoria, o nome sai inteiro. */
  const nomeDoLancamento = (cartao?: Parameters<typeof descricaoDoLancamento>[2], categoriaDoNome?: string): string => {
    const nomes = fontesDoNome.map((fonte) => {
      const nome = descricaoDoLancamento(
        carteiraCitada ? limparReferenciaCarteira(fonte, carteira.name) : fonte, tipo, cartao
      );
      return nome && categoriaDoNome ? semNomeDaCategoria(nome, categoriaDoNome) : nome;
    });
    return nomes.find((nome) => nome && nome !== nomeGenerico) ?? nomes[0] ?? '';
  };

  const categoriaExtras = categorias.filter((c) => !c.is_default).map((c) => ({ name: c.name, color: c.color }));
  /* Entrada com intenção de crédito não grava (decisão do autor, 26/09/2026:
     entrada no cartão não existe). Mesma função da voz no app e no widget
     (`entradaComIntencaoDeCredito`, boleto antes), paridade em
     `__tests__/paridade-entrada-cartao-granabo-voz.cjs`. A resposta não pede
     para repetir a frase, que seria recusada de novo: oferece os dois
     caminhos que gravam, compra no cartão ou dinheiro recebido numa carteira. */
  if (!ehIntencaoBoleto(financeiro) && entradaComIntencaoDeCredito(financeiro, cartoes)) {
    return RESPOSTA_ENTRADA_NO_CREDITO + ' ' + AINDA_NAO_REGISTREI;
  }

  /* Leitura dos apelidos que falhou é null, não lista vazia: um apelido pode
     sobrescrever a palavra-chave ("uber" = Lazer), e a falha tratada como "sem
     apelido" gravava "Uber" em Transporte (achado 2 do Forge, 15/10/2026). Com
     null, só vale a categoria dita pelo nome; o resto vira a pergunta. */
  if (apelidosRes.error) console.error('[assistente-financeiro] apelidos indisponíveis:', apelidosRes.error);
  const apelidos = apelidosRes.error ? null : (apelidosRes.data ?? []) as Array<{ chave: string; valor: string }>;
  /* Apelido ensinado vence a palavra-chave, procurado no mesmo texto da voz
     (app e widget): no crédito, sem o nome do cartão (achado 3 do Forge). */
  const decisao = decidirCategoria(textoDaCategoria(financeiro, cartoes, carteira.id), apelidos, categoriaExtras);
  const categoriaDoApelido = decisao.doApelido;
  /* 'Outros' é o que o interpretador devolve quando não reconheceu nada — o
     mesmo sinal que o widget usa para mandar à revisão. Só aceita 'Outros' se
     a pessoa tiver dito "outros" com todas as letras. A lista segue o tipo do
     lançamento, com a regra do seletor do app (achado V1 do Vigil). */
  if (!decisao.categoria || (decisao.categoria.name === 'Outros' && !categoriaDoApelido && !/\boutros?\b/i.test(financeiro))) {
    const opcoes = categorias.length
      ? categorias.map((c) => ({ name: c.name, padrao: c.is_default }))
      : CATEGORIES.map((c) => ({ name: c.name, padrao: true }));
    const nomes = opcoes.filter((c) => categoriaServeAoTipo(c.name, c.padrao, tipo)).map((c) => c.name);
    // O cartão só entra para tirar "no crédito C6" do nome citado na pergunta.
    const cartaoDaFrase = ehIntencaoCredito(financeiro) ? matchCardByText(financeiro, cartoes) : null;
    const abertura = decisao.categoria
      ? 'Não identifiquei a categoria de "'
      : 'Não consegui ler agora os apelidos que você me ensinou, então preciso confirmar a categoria de "';
    return abertura + nomeDoLancamento(cartaoDaFrase) + '" (R$ ' + formatarBRL(valor) + '). ' +
      'Qual destas é a certa: ' + nomes.join(', ') + '? ' + AINDA_NAO_REGISTREI;
  }
  const categoria = decisao.categoria;

  let descricao = nomeDoLancamento(undefined, categoria.name) || 'Lançamento pelo Granabô';
  const ehBoleto = ehIntencaoBoleto(financeiro);
  let vencimento: string | null = null;
  if (ehBoleto) {
    vencimento = parseDiaVencimento(financeiro);
    if (!vencimento) {
      return 'Entendi que é uma conta a pagar, mas não achei o vencimento. Qual é o dia? ' + AINDA_NAO_REGISTREI;
    }
  }

  let cardId: string | null = null;
  let formaPagamento: string | null = parseFormaPagamento(financeiro);
  const parcelas = parseParcelas(financeiro);

  /* Boleto vem antes de crédito: "boleto no cartão" continua sendo conta a
     pagar. Só saída vai para fatura: "recebi um crédito de 500" é entrada. */
  if (!ehBoleto && tipo === 'out' && ehIntencaoCredito(financeiro)) {
    const principalId = carteiras.find((c) => c.is_default)?.id;
    const doUsuario = cartoes.filter((c) => (c.wallet_id ?? principalId) === carteira.id);
    const citado = matchCardByText(financeiro, doUsuario);
    const cartaoExplicito = /\b(?:cr[eé]dito|cart[aã]o)\s+(?!(?:em|no|na|de|todo|recorrente)\b)[\p{L}\d]/iu.test(financeiro);
    const achado = citado ?? (!cartaoExplicito && doUsuario.length === 1 ? doUsuario[0] : null);
    if (!achado) {
      return doUsuario.length === 0
        ? 'A frase fala em crédito, mas não há cartão cadastrado nessa carteira. Peça para cadastrar o cartão no app ou informar outra forma de pagamento. NÃO registrei nada.'
        // Também cai aqui quem tem um cartão só e citou outro nome ("crédito Almoço").
        : 'Em qual cartão foi: ' + doUsuario.map((c) => c.name).join(', ') + '? ' + AINDA_NAO_REGISTREI;
    }
    cardId = achado.id;
    formaPagamento = 'credit';
    /* Limpar a descrição JÁ extraída deixava a palavra "crédito" que a própria
       limpeza põe no lugar do cartão ("Energético no crédito"). O nome sai de
       novo, a partir da frase, com o cartão conhecido. */
    descricao = nomeDoLancamento(achado, categoria.name) || descricao;
  } else if (!ehBoleto && (parcelas !== null || /\bparcel(?:as?|ado|ada|ei|ar)\b|\b\d+\s*(?:x|vezes)\b/i.test(financeiro))) {
    return 'Parcelamento só existe em compra no crédito. Foi no cartão? Se foi, me diz qual. ' + AINDA_NAO_REGISTREI;
  }

  /* Parcelado é série FECHADA; recorrente é série ABERTA. Não coexistem. */
  const recorrente = !ehBoleto && parcelas ? false : parseRecorrencia(financeiro);

  /* O tipo da operação é derivado do texto já interpretado, uma única vez.
     Isso impede que uma compra com parcelas caia no ramo de transação comum e
     chegue à RPC com o valor total e apenas uma linha. */
  const kind = ehBoleto ? 'bill' : parcelas && parcelas >= 2 ? 'installment' : 'transaction';
  const payload: Record<string, unknown> = {
    type: tipo,
    description: descricao,
    amount: valor,
    category: categoria.name,
    color: categoria.color,
    occurred_on: hojeEmSaoPaulo(),
    recurring: recorrente,
    wallet_id: carteira.id,
  };
  if (formaPagamento) payload.payment_method = formaPagamento;
  if (cardId) payload.card_id = cardId;

  if (ehBoleto) {
    payload.due_date = vencimento;
    delete payload.occurred_on;
    delete payload.payment_method;
    delete payload.card_id;
  } else if (kind === 'installment') {
    payload.installments = parcelas;
  }

  /* `request_id` novo a cada chamada. Dentro de um mesmo turno, o cache de
     `conduzirConversa` já impede a mesma chamada de executar duas vezes. O que
     sobra é o reenvio manual da mesma mensagem pela pessoa, e aí ela quis
     mesmo enviar de novo — dedupe silencioso ali apagaria um segundo almoço
     legítimo de R$ 20. O caminho de volta é o `desfazerUltimoLancamento`. */
  const { data, error } = await supabase.rpc('registrar_operacao_voz', {
    p_request_id: crypto.randomUUID(),
    p_source: 'assistente',
    p_kind: kind,
    p_payload: payload,
  });
  if (error) throw error;
  const resposta = (data ?? {}) as { status?: string };
  if (resposta.status !== 'committed') {
    return 'Não consegui concluir o registro. Diga ao usuário que NÃO foi lançado e peça para tentar de novo.';
  }

  const ondeCartao = cardId ? ' no cartão ' + (cartoes.find((c) => c.id === cardId)?.name ?? '') : '';
  const comoParcelas = kind === 'installment' ? ' em ' + parcelas + 'x' : '';
  const repete = recorrente ? ' Repete todo mês.' : '';
  const rotulo = kind === 'bill' ? 'Conta a pagar registrada' : tipo === 'in' ? 'Entrada registrada' : 'Lançamento registrado';
  return rotulo + ': R$ ' + formatarBRL(valor) + comoParcelas + ' em ' + categoria.name +
    ' (' + descricao + ')' + ondeCartao + ', na carteira ' + carteira.name + '.' + repete +
    ' ' + RECIBO_DE_LANCAMENTO;
}

/** Remove o último lançamento que o próprio assistente criou (30 min). */
/* A confirmação depende de `count`, e não só do status. A RPC devolve
   `{status:'undone', count, replayed}`, e `count` pode ser ZERO em dois casos
   reais: a operação já tinha sido desfeita (`replayed: true`), ou as linhas já
   não existiam porque a pessoa apagou o lançamento à mão na tela de
   Lançamentos — aí a RPC marca a operação como desfeita e apaga nada.

   Até 16/09/2026 este código tratava QUALQUER status diferente de
   `nada_para_desfazer` como sucesso e anunciava "Desfeito. Removi o último
   lançamento", inclusive nesses dois casos. Dizer que removeu algo sem ter
   removido é a mesma mentira sobre dinheiro que o lançamento pelo chat foi
   feito para eliminar, só que na direção contrária: a pessoa fica achando que
   o gasto saiu da conta.

   Os três textos que o filtro aceita (`resultadoValido`) chegam à tela LITERAIS,
   por `respostaFinalSegura`, então são escritos para a pessoa. Na v34 o
   "não removi nada" apareceu com "Diga isso ao usuário" no fim. */
async function executarDesfazerLancamento(supabase: SupabaseClient): Promise<string> {
  const { data, error } = await supabase.rpc('desfazer_ultimo_lancamento_assistente');
  if (error) throw error;
  const resposta = (data ?? {}) as { status?: string; count?: number; replayed?: boolean };
  if (resposta.status === 'nada_para_desfazer') {
    return 'Não tenho lançamento recente meu para desfazer. Se você quer apagar algo lançado por voz, pelo widget ou à mão, é pela tela de Lançamentos.';
  }
  if (resposta.status !== 'undone') {
    return 'Não consegui desfazer. O lançamento continua na sua conta; se quiser, apague pela tela de Lançamentos.';
  }
  if (!(Number(resposta.count) > 0)) {
    return 'Não removi nada: esse lançamento já não estava mais na sua conta. Confira pela tela de Lançamentos.';
  }
  return 'Desfeito. Removi o último lançamento que eu tinha registrado.';
}

async function executarFerramenta(
  nome: string,
  args: Record<string, unknown>,
  supabase: SupabaseClient,
  usuario: UsuarioAutenticado,
  escopo?: EscopoCarteira
): Promise<string> {
  const userId = usuario.id;
  /* Antes de `resolverPeriodo`: escrita não tem período a resolver, e passar
     por ele só criaria um caminho de erro que não faz sentido aqui. */
  if (nome === 'criarLancamento') {
    const fontesNome = Array.isArray(args.fontes_nome) ? args.fontes_nome.map(String) : [];
    return await executarCriarLancamento(String(args.texto ?? ''), supabase, userId, fontesNome, escopo);
  }
  if (nome === 'desfazerUltimoLancamento') {
    return await executarDesfazerLancamento(supabase);
  }
  if (nome === 'consultarLancamentos' && (args.fatura === true || String(args.cartao ?? '').trim() !== '')) {
    /* Evita que uma escolha genérica do modelo volte a interpretar fatura
       como mês civil. A ferramenta especializada é a única fonte de números
       para esse recorte. */
    return await executarResumoCredito(args as ArgsPeriodo, supabase, userId);
  }
  /* `livreParaGastar` é a única que IGNORA o período pedido: ela projeta o
     que ainda dá pra gastar nos dias que faltam, e essa pergunta não existe
     pra um mês já fechado. "Quanto sobrou em maio" é `resumoMes`. */
  const periodo = resolverPeriodo(nome === 'livreParaGastar' ? {} : (args as ArgsPeriodo));
  if ('erro' in periodo) return `${periodo.erro} Peça ao usuário para reformular o período.`;
  const { inicio, fim, rotulo } = periodo;

  switch (nome) {
    /* A ferramenta genérica: o modelo monta a ESPECIFICAÇÃO (filtros,
       operação, agrupamento) e o servidor executa. O modelo nunca escreve
       SQL, nunca escolhe tabela e nunca escapa do próprio usuário — cada
       campo é whitelist fechada e `user_id` é imposto aqui, além do RLS
       que já protege a tabela.

       Existe porque, antes dela, cada formato de pergunta só funcionava se
       alguém tivesse escrito uma ferramenta à mão pra ele — o que obrigava
       o dono do produto a virar catálogo de perguntas. Uma especificação
       combinável cobre milhares de formatos sem prever nenhum. */
    case 'consultarLancamentos': {
      const OPERACOES = ['somar', 'contar', 'media', 'listar', 'maior', 'menor'];
      const operacao = String(args.operacao ?? 'somar');
      if (!OPERACOES.includes(operacao)) {
        return `Operação inválida: "${operacao}". Use uma de: ${OPERACOES.join(', ')}.`;
      }

      const AGRUPAMENTOS = ['categoria', 'mes', 'forma_pagamento', 'cartao', 'descricao'];
      const agruparPor = args.agrupar_por === undefined ? null : String(args.agrupar_por);
      if (agruparPor !== null && !AGRUPAMENTOS.includes(agruparPor)) {
        return `Agrupamento inválido: "${agruparPor}". Use um de: ${AGRUPAMENTOS.join(', ')}.`;
      }

      const limite = Math.min(Math.max(Math.round(Number(args.limite ?? 10)) || 10, 1), 50);

      let q = supabase
        .from('transactions')
        .select('description, amount, category, occurred_on, type, payment_method, bank, card_id, wallet_id, installment_total, recurring')
        .eq('user_id', userId)
        .gte('occurred_on', inicio)
        .lte('occurred_on', fim);

      /* Todo filtro aplicado entra em `aplicados` e volta na resposta. Sem
         esse eco o modelo diz "R$ 340,00" sem dizer de quê nem de quando, e
         quem perguntou não tem como saber se foi entendido. */
      const aplicados: string[] = [`período: ${rotulo}`];

      if (args.tipo === 'in' || args.tipo === 'out') {
        q = q.eq('type', args.tipo);
        aplicados.push(args.tipo === 'out' ? 'apenas saídas' : 'apenas entradas');
      }

      if (args.categoria !== undefined && String(args.categoria).trim()) {
        const { data: cats, error: e } = await supabase.from('categories').select('name').eq('user_id', userId);
        if (e) throw e;
        const nomes: string[] = (cats ?? []).map((c: { name: string }) => c.name);
        const casada = await casarNomeComMemoria(supabase, userId, 'categoria', nomes, String(args.categoria));
        if (!casada) {
          return nomes.length
            ? `Não existe categoria chamada "${args.categoria}". As categorias do usuário são: ${nomes.join(', ')}. ` +
                'Pergunte qual delas ele quis dizer. Não invente um valor.'
            : 'O usuário ainda não tem nenhuma categoria cadastrada.';
        }
        q = q.eq('category', casada);
        aplicados.push(`categoria: ${casada}`);
      }

      if (args.cartao !== undefined && String(args.cartao).trim()) {
        const { data: cards, error: e } = await supabase.from('credit_cards').select('id, name').eq('user_id', userId);
        if (e) throw e;
        const lista = (cards ?? []) as Array<{ id: string; name: string }>;
        const casado = await casarNomeComMemoria(supabase, userId, 'cartao', lista.map((c) => c.name), String(args.cartao));
        if (!casado) {
          return lista.length
            ? `Não existe cartão chamado "${args.cartao}". Os cartões do usuário são: ${lista.map((c) => c.name).join(', ')}.`
            : 'O usuário não tem nenhum cartão de crédito cadastrado.';
        }
        q = q.eq('card_id', lista.find((c) => c.name === casado)?.id);
        aplicados.push(`cartão: ${casado}`);
      }

      if (args.descricao_contem !== undefined && String(args.descricao_contem).trim()) {
        const termo = String(args.descricao_contem).trim();
        q = q.ilike('description', `%${termo}%`);
        aplicados.push(`descrição contém "${termo}"`);
      }
      /* "Não informado / Outros" (Meridian, 07/10/2026). O formulário manual
         não pede a forma de pagamento, e a fala só a grava quando diz
         "débito", "pix" ou "dinheiro"; a maioria das saídas fora do crédito
         fica com `payment_method` nulo, e é isso que o app chama de "Débito e
         Pix". Filtrar por igualdade com "debit" somava só o que tinha a
         palavra e deixava o resto num grupo que o modelo explicava culpando
         a pessoa. Os dois grupos aqui são os do app, pela mesma regra de
         `ehCompraNoCredito`. */
      if (args.forma_pagamento !== undefined && String(args.forma_pagamento).trim()) {
        const pedida = normalizarParaBusca(String(args.forma_pagamento)).trim();
        /* "fora_do_credito" contém "credito": o fora vem antes. */
        const fora = /fora|debit|pix|dinheiro|cash|especie/.test(pedida);
        if (!fora && /credit|cartao/.test(pedida)) {
          q = q.or('payment_method.eq.credit,card_id.not.is.null');
          aplicados.push('pagos no crédito');
        } else {
          q = q.is('card_id', null).or('payment_method.is.null,payment_method.neq.credit');
          aplicados.push('pagos fora do crédito (débito, Pix e dinheiro juntos)');
          if (pedida !== 'fora do credito' && pedida !== 'fora_do_credito') {
            aplicados.push('o Grana. não separa débito, Pix e dinheiro quando a forma não foi dita no lançamento, então o total junta os três');
          }
        }
      }
      if (args.banco !== undefined && String(args.banco).trim()) {
        q = q.ilike('bank', `%${String(args.banco).trim()}%`);
        aplicados.push(`banco: ${String(args.banco).trim()}`);
      }
      if (typeof args.valor_minimo === 'number' && Number.isFinite(args.valor_minimo)) {
        q = q.gte('amount', args.valor_minimo);
        aplicados.push(`valor a partir de R$ ${formatarBRL(args.valor_minimo)}`);
      }
      if (typeof args.valor_maximo === 'number' && Number.isFinite(args.valor_maximo)) {
        q = q.lte('amount', args.valor_maximo);
        aplicados.push(`valor até R$ ${formatarBRL(args.valor_maximo)}`);
      }
      if (args.apenas_parcelados === true) {
        q = q.gt('installment_total', 1);
        aplicados.push('apenas compras parceladas');
      }
      if (args.apenas_recorrentes === true) {
        q = q.eq('recurring', true);
        aplicados.push('apenas lançamentos recorrentes');
      }

      /* Busca TETO+1 pra detectar estouro. Truncar em silêncio devolveria
         uma soma menor que a real apresentada como se fosse o total, que é
         pior do que não responder. */
      const TETO = 5000;
      const { data, error } = await q.limit(TETO + 1);
      if (error) throw error;
      type LinhaTx = {
        description: string; amount: number; category: string; occurred_on: string;
        type: string; payment_method: string | null; card_id: string | null;
      };
      const linhasTx = (data ?? []) as LinhaTx[];
      if (linhasTx.length > TETO) {
        return `O período pedido tem mais de ${TETO} lançamentos, demais para somar de uma vez. ` +
          'Peça ao usuário para escolher um período menor.';
      }

      const filtros = aplicados.join('; ');
      if (linhasTx.length === 0) {
        return `Nenhum lançamento encontrado com estes filtros (${filtros}). ` +
          'Diga que não houve movimentação com esses critérios e cite os filtros usados.';
      }

      const soma = (ls: LinhaTx[]) => ls.reduce((s, t) => s + Number(t.amount), 0);
      const cabecalho = `Filtros aplicados (cite-os na resposta): ${filtros}.`;

      if (agruparPor) {
        /* Agrupar por cartão precisa do NOME. Sem isto a resposta sairia com
           o UUID do cartão no lugar do nome, que não diz nada a quem
           perguntou. Só busca quando o agrupamento é esse. */
        const nomePorCartao = new Map<string, string>();
        if (agruparPor === 'cartao') {
          const { data: cards } = await supabase.from('credit_cards').select('id, name').eq('user_id', userId);
          for (const c of (cards ?? []) as Array<{ id: string; name: string }>) nomePorCartao.set(c.id, c.name);
        }

        const chaveDe = (t: LinhaTx): string => {
          if (agruparPor === 'categoria') return t.category;
          if (agruparPor === 'mes') return t.occurred_on.slice(0, 7);
          if (agruparPor === 'forma_pagamento') return ehCompraNoCredito(t) ? GRUPO_CREDITO : GRUPO_FORA_DO_CREDITO;
          if (agruparPor === 'cartao') {
            return t.card_id ? nomePorCartao.get(t.card_id) ?? 'cartão removido' : 'sem cartão';
          }
          return t.description;
        };
        const grupos = new Map<string, { total: number; qtd: number }>();
        for (const t of linhasTx) {
          const k = chaveDe(t);
          const g = grupos.get(k) ?? { total: 0, qtd: 0 };
          g.total += Number(t.amount);
          g.qtd += 1;
          grupos.set(k, g);
        }
        const ordenados = [...grupos.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, limite);
        /* Dentro de "Débito, Pix e dinheiro", o que teve a forma dita vira
           detalhe, nunca um grupo à parte. */
        const ditas = new Map<string, number>();
        if (agruparPor === 'forma_pagamento') {
          for (const t of linhasTx) {
            const nome = !ehCompraNoCredito(t) && t.payment_method ? NOME_FORMA[t.payment_method] : undefined;
            if (nome) ditas.set(nome, (ditas.get(nome) ?? 0) + Number(t.amount));
          }
        }
        const detalhe = ordenados
          .map(([k, g]) => {
            const linha = `- ${k}: R$ ${formatarBRL(g.total)} (${g.qtd} lançamento(s))`;
            if (k !== GRUPO_FORA_DO_CREDITO || ditas.size === 0) return linha;
            const partes = [...ditas].map(([n, v]) => `R$ ${formatarBRL(v)} marcados como ${n}`).join(', ');
            return `${linha}; dentro dele, ${partes}. O resto não teve a forma dita no lançamento, e isso é normal no Grana.`;
          })
          .join('\n');
        return `${cabecalho}\nAgrupado por ${agruparPor}. ` +
          `Total geral: R$ ${formatarBRL(soma(linhasTx))} em ${linhasTx.length} lançamento(s).\n${detalhe}`;
      }

      switch (operacao) {
        case 'contar':
          return `${cabecalho}\nQuantidade: ${linhasTx.length} lançamento(s), somando R$ ${formatarBRL(soma(linhasTx))}.`;
        case 'media':
          return `${cabecalho}\nMédia por lançamento: R$ ${formatarBRL(soma(linhasTx) / linhasTx.length)} ` +
            `(${linhasTx.length} lançamentos, total de R$ ${formatarBRL(soma(linhasTx))}).`;
        case 'maior':
        case 'menor': {
          const ordenadas = [...linhasTx].sort((a, b) =>
            operacao === 'maior' ? Number(b.amount) - Number(a.amount) : Number(a.amount) - Number(b.amount)
          );
          const t = ordenadas[0];
          return `${cabecalho}\n${operacao === 'maior' ? 'Maior' : 'Menor'} lançamento: ${t.description}, ` +
            `R$ ${formatarBRL(Number(t.amount))}, em ${dataBR(t.occurred_on)}, categoria ${t.category}.`;
        }
        case 'listar': {
          const ordenadas = [...linhasTx].sort((a, b) => (a.occurred_on < b.occurred_on ? 1 : -1)).slice(0, limite);
          const detalhe = ordenadas
            .map((t) => `- ${dataBR(t.occurred_on)}: ${t.description}, R$ ${formatarBRL(Number(t.amount))} (${t.category})`)
            .join('\n');
          const sobra = linhasTx.length - ordenadas.length;
          return `${cabecalho}\nTotal: R$ ${formatarBRL(soma(linhasTx))} em ${linhasTx.length} lançamento(s).\n` +
            `${detalhe}${sobra > 0 ? `\n(e mais ${sobra} não listados)` : ''}`;
        }
        default:
          return `${cabecalho}\nTotal: R$ ${formatarBRL(soma(linhasTx))} em ${linhasTx.length} lançamento(s).`;
      }
    }

    case 'gastoPorCategoria': {
      const pedida = String(args.categoria ?? '').trim();
      if (!pedida) return 'Nenhuma categoria foi informada na pergunta.';

      /* Resolver o nome contra as categorias REAIS do usuário antes de somar.
         Sem isto, um nome que o modelo inventou ("Comida" quando a categoria
         se chama "Alimentação") não casa com linha nenhuma, a soma dá zero, e
         o assistente afirma "você gastou R$ 0,00" com toda a confiança — a
         mentira exata que o desenho com ferramentas existe pra impedir. Zero
         só pode ser dito quando a categoria existe E não teve gasto. */
      const { data: categorias, error: erroCategorias } = await supabase
        .from('categories')
        .select('name')
        .eq('user_id', userId);
      if (erroCategorias) throw erroCategorias;

      const nomes: string[] = (categorias ?? []).map((c: { name: string }) => c.name);
      const casada = await casarNomeComMemoria(supabase, userId, 'categoria', nomes, pedida);

      if (!casada) {
        return nomes.length
          ? `Não existe categoria chamada "${pedida}". As categorias do usuário são: ${nomes.join(', ')}. ` +
              'Diga isso ao usuário e pergunte qual delas ele quis dizer. Não invente um valor.'
          : 'O usuário ainda não tem nenhuma categoria cadastrada.';
      }

      /* Quando a pergunta fala de fatura/cartão, "mês" é o mês de
         fechamento da fatura. O modelo pode escolher esta ferramenta por
         causa do filtro de categoria; por isso o ciclo também é aplicado
         aqui, e não só em resumoCredito. */
      const pediuCartao = String(args.cartao ?? '').trim();
      const usarCiclo = args.fatura === true || Boolean(pediuCartao);
      if (usarCiclo && !periodoExplicito(args as ArgsPeriodo)) {
        const { data: cardsData, error: erroCards } = await supabase
          .from('credit_cards')
          .select('id, name, limit_amount, closing_day, due_day')
          .eq('user_id', userId);
        if (erroCards) throw erroCards;
        const cards = (cardsData ?? []) as CartaoAssistente[];
        if (!cards.length) return 'O usuário não tem nenhum cartão de crédito cadastrado.';

        let cardsAlvo = cards;
        if (pediuCartao) {
          const nomeCard = await casarNomeComMemoria(supabase, userId, 'cartao', cards.map((c) => c.name), pediuCartao);
          if (!nomeCard) {
            return 'Não existe cartão chamado "' + pediuCartao + '". Os cartões do usuário são: ' + cards.map((c) => c.name).join(', ') + '.';
          }
          cardsAlvo = cards.filter((c) => c.name === nomeCard);
        }

        const periodosFatura = cardsAlvo.map((card) => ({
          card,
          periodo: periodoDaFatura(args as ArgsPeriodo, Number(card.closing_day)),
        }));
        const erroPeriodo = periodosFatura.find((item) => 'erro' in item.periodo);
        if (erroPeriodo && 'erro' in erroPeriodo.periodo) return erroPeriodo.periodo.erro;
        const periodosValidos = periodosFatura as Array<{ card: CartaoAssistente; periodo: Periodo }>;
        const amplo = intervaloMaisAmplo(periodosValidos.map((item) => item.periodo));
        const consulta = janelaDeConsulta(amplo, cardsAlvo);
        const { data, error } = await supabase
          .from('transactions')
          .select(COLUNAS_DE_FATURA)
          .eq('user_id', userId)
          .eq('payment_method', 'credit')
          .eq('type', 'out')
          .gte('occurred_on', consulta.inicio)
          .lte('occurred_on', consulta.fim)
          .eq('category', casada);
        if (error) throw error;

        const linhas = (data ?? []) as LinhaDeCredito[];
        /* A compra original de uma parcela pode ser de outra categoria? Não: o
           parcelamento grava a mesma categoria em todas as parcelas. Mesmo
           assim a busca é por id, sem filtro de categoria. */
        const datas = await comprasOriginais(supabase, userId, linhas, cardsAlvo);
        let parcelaIncerta = false;
        const somaDo = (card: CartaoAssistente, periodo: Periodo) => somaEmCentavos(
          linhas
            .filter((linha) => {
              const pertenceAoCartao = linha.card_id === card.id || (linha.card_id === null && cards.length === 1);
              if (!pertenceAoCartao) return false;
              const { dentro, incerto } = linhaNoPeriodo(linha, card, periodo, datas);
              if (incerto) parcelaIncerta = true;
              return dentro;
            })
            .map((linha) => linha.amount));

        const detalhes = periodosValidos.map(({ card, periodo }) =>
          '- ' + card.name + ': R$ ' + formatarBRL(somaDo(card, periodo)) + ' (' + periodo.rotulo + ')'
        );
        const total = periodosValidos.reduce((soma, { card, periodo }) => soma + somaDo(card, periodo), 0);
        if (pediuCartao || cardsAlvo.length === 1) {
          const item = periodosValidos[0];
          return 'O usuário gastou R$ ' + formatarBRL(total) + ' em ' + casada + ' na fatura do cartão ' + item.card.name + '. ' +
            'Período consultado: ' + item.periodo.rotulo + '. Cite o ciclo da fatura na resposta.' + AVISO_REGRA_CREDITO +
            (parcelaIncerta ? AVISO_PARCELA_INCERTA : '');
        }
        return 'Gasto em ' + casada + ' nas faturas dos cartões: R$ ' + formatarBRL(total) + ' no total.\n' +
          detalhes.join('\n') + ' Cite o ciclo de cada fatura na resposta.' +
          (parcelaIncerta ? AVISO_PARCELA_INCERTA : '');
      }

      /* Fora do modo fatura, o total é o do caixa, igual a Início e Gráficos:
         compra no crédito fica de fora (entra quando a fatura é paga). O
         filtro é em memória com a mesma regra do app, porque `neq credit`
         no PostgREST perderia `payment_method` nulo com `card_id`. */
      const { data, error } = await supabase
        .from('transactions')
        .select('amount, payment_method, card_id')
        .eq('user_id', userId)
        .eq('type', 'out')
        .eq('category', casada)
        .gte('occurred_on', inicio)
        .lte('occurred_on', fim);
      if (error) throw error;
      const linhasCategoria = (data ?? []) as Array<{ amount: number; payment_method: string | null; card_id: string | null }>;
      const total = linhasCategoria.filter((t) => !ehCompraNoCredito(t)).reduce((s, t) => s + Number(t.amount), 0);
      const noCredito = linhasCategoria.filter((t) => ehCompraNoCredito(t)).reduce((s, t) => s + Number(t.amount), 0);
      return `O usuário gastou R$ ${formatarBRL(total)} em ${casada}, sem contar compras no crédito. Período consultado: ${rotulo}. Cite esse período na resposta.` +
        (noCredito > 0
          ? ` Além disso, houve R$ ${formatarBRL(noCredito)} em compras no crédito nessa categoria e período; elas não estão no total e entram no caixa quando a fatura é paga. Mencione esse valor separado.`
          : '') +
        AVISO_REGRA_CREDITO;
    }

    case 'boletosAVencer': {
      const { data, error } = await supabase
        .from('bills')
        .select('description, amount, due_date')
        .eq('user_id', userId)
        .eq('status', 'due')
        .gte('due_date', inicio)
        .lte('due_date', fim)
        .order('due_date', { ascending: true });
      if (error) throw error;
      const linhas = data ?? [];
      const total = linhas.reduce((s: number, b: { amount: number }) => s + Number(b.amount), 0);
      if (linhas.length === 0) return `O usuário não tem boletos pendentes no período consultado: ${rotulo}.`;
      const detalhe = linhas
        .map((b: { description: string; amount: number; due_date: string }) => {
          const dia = b.due_date.split('-')[2];
          return `- ${b.description}: R$ ${formatarBRL(Number(b.amount))} (vence dia ${parseInt(dia)})`;
        })
        .join('\n');
      return `O usuário tem R$ ${formatarBRL(total)} em ${linhas.length} boleto(s) pendente(s). ` +
        `Período consultado: ${rotulo}. Cite esse período na resposta.\n${detalhe}`;
    }

    case 'resumoCredito': {
      return await executarResumoCredito(args as ArgsPeriodo, supabase, userId);

      const [cartoes, gastosResult] = await Promise.all([
        supabase
          .from('credit_cards')
          .select('id, name, limit_amount')
          .eq('user_id', userId),
        supabase
          .from('transactions')
          .select('amount, card_id')
          .eq('user_id', userId)
          .eq('payment_method', 'credit')
          .eq('type', 'out')
          .gte('occurred_on', inicio)
          .lte('occurred_on', fim),
      ]);
      if (gastosResult.error) throw gastosResult.error;
      const linhas = gastosResult.data ?? [];
      const total = somaEmCentavos(linhas.map((t: { amount: number }) => t.amount));
      const cards = cartoes.data ?? [];
      if (cards.length <= 1) {
        return `O usuário gastou R$ ${formatarBRL(total)} no crédito. Período consultado: ${rotulo}. Cite esse período na resposta.`;
      }
      const porCartao = cards
        .map((c: { id: string; name: string; limit_amount: number }) => {
          const gastoCartao = somaEmCentavos(linhas
            .filter((t: { card_id: string }) => t.card_id === c.id)
            .map((t: { amount: number }) => t.amount));
          return `- ${c.name}: R$ ${formatarBRL(gastoCartao)} (limite: R$ ${formatarBRL(Number(c.limit_amount))})`;
        })
        .join('\n');
      return `O usuário gastou R$ ${formatarBRL(total)} no crédito. ` +
        `Período consultado: ${rotulo}. Cite esse período na resposta.\n${porCartao}`;
    }

    case 'livreParaGastar': {
      /* Sempre o mês vigente, no dia de quem pergunta (regra 20): "livre para
         gastar" não existe para outro período, e o app mostra só este. O
         período pedido é ignorado de propósito, para o número bater com a
         Início, os widgets e o seletor de carteira. */
      const hojeISO = hojeEmSaoPaulo();
      const [anoH, mesH] = hojeISO.split('-').map(Number);
      const inicioMes = `${hojeISO.slice(0, 7)}-01`;
      const fimMes = `${hojeISO.slice(0, 7)}-${pad(new Date(Date.UTC(anoH, mesH, 0)).getUTCDate())}`;
      /* Boleto pendente ou atrasado NÃO entra (decisão do autor, 25/09/2026):
         ele pesa quando é marcado como pago, porque aí vira saída de caixa. */
      // Nenhuma fonte financeira pode ser truncada pelo teto de 1000 da API.
      async function lerFonteLivre<T>(buscar: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
        const data: T[] = [];
        for (let de = 0; ; de += 1000) {
          const pagina = await buscar(de, de + 999);
          if (pagina.error) throw pagina.error;
          data.push(...(pagina.data ?? []));
          if ((pagina.data?.length ?? 0) < 1000) return { data, error: null };
        }
      }
      const [txResult, goalsResult, cardsResult, paymentsResult] = await Promise.all([
        lerFonteLivre<Parameters<typeof calcularLivreParaGastar>[0][number]>((de, ate) => supabase
          .from('transactions')
          .select('id, type, amount, occurred_on, payment_method, card_id, parent_id, installment_current, installment_total, created_at')
          .eq('user_id', userId)
          .lte('occurred_on', fimMes).order('id').range(de, ate)),
        lerFonteLivre<Parameters<typeof calcularLivreParaGastar>[1][number]>((de, ate) => supabase.from('goals').select('current_amount, month_reserves').eq('user_id', userId).order('id').range(de, ate)),
        lerFonteLivre<{ id: string; closing_day: number }>((de, ate) => supabase.from('credit_cards').select('id, closing_day').eq('user_id', userId).order('id').range(de, ate)),
        lerFonteLivre<{ card_id: string; year: number; month: number; amount: number; paid_on: string }>((de, ate) => supabase.from('credit_card_invoices').select('card_id, year, month, amount, paid_on').eq('user_id', userId).order('id').range(de, ate)),
      ]);
      if (txResult.error) throw txResult.error;
      if (goalsResult.error) throw goalsResult.error;

      if (cardsResult.error) throw cardsResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      /* Sobra do mês anterior: só a CONFIRMADA pela pessoa (Adendo 2 do autor,
         07/11/2026). Sem linha, zero. Tabela ainda não aplicada (PGRST205/42P01)
         também é zero, com log; qualquer outro erro derruba a resposta, como as
         demais fontes, para não afirmar um Livre sem uma parte dele. */
      const sobraResult = await supabase.from('sobra_do_mes').select('valor')
        .eq('user_id', userId).eq('mes', hojeISO.slice(0, 7)).maybeSingle();
      let sobraConfirmada = 0;
      if (sobraResult.error) {
        if (sobraResult.error.code === 'PGRST205' || sobraResult.error.code === '42P01') {
          console.warn('[assistente] tabela sobra_do_mes ainda não existe; sobra fica zero');
        } else throw sobraResult.error;
      } else if (sobraResult.data) sobraConfirmada = Number(sobraResult.data.valor) || 0;
      const r = calcularLivreParaGastar(txResult.data ?? [], goalsResult.data ?? [], hojeISO, { cards: cardsResult.data ?? [], payments: paymentsResult.data ?? [], sobraConfirmada });
      const rotuloMes = `${dataBR(inicioMes)} a ${dataBR(fimMes)}`;
      return (
        `Livre para gastar no mês vigente (${rotuloMes}): R$ ${formatarBRL(r.livreTotal)}\n` +
        /* Cota do dia e saldo de hoje (Gabriel, 08/12/2026): a cota fica fixa
           no dia e o saldo de hoje pode ficar negativo, como na Início. */
        `Cota de hoje: R$ ${formatarBRL(r.livrePorDia)} por dia (${rotuloDiasRestantes(r.diasRestantes)}).\n` +
        (r.saldoHoje < 0
          ? `Hoje você já passou R$ ${formatarBRL(-r.saldoHoje)} da cota de hoje; o excesso se divide pelos próximos dias.\n`
          : `Ainda livre hoje: R$ ${formatarBRL(r.saldoHoje)}.\n`) +
        (r.sobraConfirmada > 0 ? `Sobra do mês passado que você confirmou: R$ ${formatarBRL(r.sobraConfirmada)} (já está no saldo do mês). ` : '') +
        `Detalhes: saldo do mês R$ ${formatarBRL(r.saldoAtual)} (sobra confirmada mais entradas menos saídas de caixa deste mês até hoje), ` +
        `entradas previstas ainda neste mês R$ ${formatarBRL(r.entradasPrevistas)} (já contam no Livre), ` +
        `guardado do mês em metas R$ ${formatarBRL(r.reservadoEmMetas)}. ` +
        'Compras no crédito só descontam quando a fatura é paga, e boletos quando são pagos. ' +
        'O saldo não inclui meses anteriores; do mês passado, só entra a sobra que você confirmar na Início.'
      );
    }

    case 'resumoMes': {
      const { data, error } = await supabase
        .from('transactions')
        .select('type, amount, payment_method, card_id, category')
        .eq('user_id', userId)
        .gte('occurred_on', inicio)
        .lte('occurred_on', fim);
      if (error) throw error;
      type LinhaResumo = { type: string; amount: number; payment_method: string | null; card_id: string | null };
      /* Sobra como na Início (lib/sobra-do-mes.ts): a convertida já é um
         lançamento de entrada da carteira em que está, e conta como tal (igual
         à v62); só a linha LEGADA não convertida entra por fora, uma vez, no
         mês vigente e só no Total/Principal (sobraParaOLivre). Nunca as duas. */
      const todas = (data ?? []) as (LinhaResumo & { category?: string })[];
      /* Receitas, gastos e saldo são de caixa, como Início e Gráficos. */
      const linhas = todas.filter((t) => !ehCompraNoCredito(t));
      const receitas = linhas
        .filter((t) => t.type === 'in')
        .reduce((s, t) => s + Number(t.amount), 0);
      const gastos = linhas
        .filter((t) => t.type === 'out')
        .reduce((s, t) => s + Number(t.amount), 0);
      const comprasNoCredito = todas
        .filter((t) => t.type === 'out' && ehCompraNoCredito(t))
        .reduce((s, t) => s + Number(t.amount), 0);
      const sobraLancada = linhas.filter((t) => ehLancamentoDeSobra(t)).reduce((s, t) => s + Number(t.amount), 0);
      const mesVigente = hojeEmSaoPaulo().slice(0, 7);
      let sobraLegada = 0;
      if ((!escopo || incluiSobra(escopo)) && inicio.slice(0, 7) === mesVigente && fim.slice(0, 7) === mesVigente) {
        const sobra = await supabase.from('sobra_do_mes').select('valor, convertida').eq('user_id', userId).eq('mes', mesVigente).maybeSingle();
        if (sobra.error && !['42P01', 'PGRST205'].includes(sobra.error.code)) throw sobra.error;
        const valor = Number(sobra.data?.valor ?? 0);
        if (sobra.data && sobra.data.convertida !== true && Number.isFinite(valor) && valor > 0) sobraLegada = valor;
      }
      const saldo = sobraLegada + receitas - gastos;
      const sobraNoPeriodo = sobraLancada + sobraLegada;
      return (
        `Resumo do período consultado (${rotulo}), que deve ser citado na resposta:\n` +
        `- Receitas: R$ ${formatarBRL(receitas + sobraLegada)}` +
        (sobraNoPeriodo > 0 ? ` (inclui sobra do mês passado confirmada: R$ ${formatarBRL(sobraNoPeriodo)})` : '') + '\n' +
        `- Gastos: R$ ${formatarBRL(gastos)}\n` +
        `- Saldo: R$ ${formatarBRL(saldo)} (${saldo >= 0 ? 'positivo' : 'negativo'})` +
        (comprasNoCredito > 0
          ? `\n- Compras no crédito no período, fora dos gastos acima: R$ ${formatarBRL(comprasNoCredito)}.${AVISO_REGRA_CREDITO}`
          : '')
      );
    }

    /* SELECT direto — current_amount/target_amount já vêm prontos da tabela,
       sem cálculo nenhum a reproduzir. */
    case 'resumoMetas': {
      const { data, error } = await supabase
        .from('goals')
        .select('title, target_amount, current_amount, deadline')
        .eq('user_id', userId);
      if (error) throw error;
      const metas = (data ?? []) as Array<{ title: string; target_amount: number; current_amount: number; deadline: string | null }>;
      if (metas.length === 0) return 'O usuário ainda não tem nenhuma meta/cofrinho cadastrado.';

      const pedida = args.meta !== undefined && String(args.meta).trim() ? String(args.meta).trim() : null;
      const casada = pedida ? casarNome(metas.map((m) => m.title), pedida) : null;
      if (pedida && !casada) {
        return `Não existe meta chamada "${pedida}". As metas do usuário são: ${metas.map((m) => m.title).join(', ')}.`;
      }

      const linha = (m: (typeof metas)[number]) => {
        const falta = Math.max(0, Number(m.target_amount) - Number(m.current_amount));
        const prazo = m.deadline ? `, prazo ${dataBR(m.deadline)}` : '';
        return `- ${m.title}: guardado R$ ${formatarBRL(Number(m.current_amount))} de R$ ${formatarBRL(Number(m.target_amount))} ` +
          `(falta R$ ${formatarBRL(falta)}${prazo})`;
      };

      if (casada) {
        const m = metas.find((x) => x.title === casada)!;
        return linha(m);
      }
      return `Metas do usuário:\n${metas.map(linha).join('\n')}`;
    }

    /* Porta a MESMA fórmula de lib/projections.ts:projetarComprometimentoFuturo
       — contas recorrentes contam pelo valor atual em TODO mês futuro (só a
       próxima ocorrência existe como linha), parcelas futuras são somadas por
       mês de occurred_on. Nenhuma versão simplificada: mesmo cálculo. */
    case 'comprometimentoFuturo': {
      const meses = Math.min(Math.max(Math.round(Number(args.meses ?? 6)) || 6, 1), 24);
      const hoje = hojeLocal();

      const [billsResult, txResult] = await Promise.all([
        supabase.from('bills').select('amount, recurring').eq('user_id', userId).eq('recurring', true),
        supabase.from('transactions').select('amount, occurred_on').eq('user_id', userId).eq('type', 'out').gt('installment_total', 1),
      ]);
      if (billsResult.error) throw billsResult.error;
      if (txResult.error) throw txResult.error;

      const totalRecorrentes = (billsResult.data ?? []).reduce((s: number, b: { amount: number }) => s + Number(b.amount), 0);
      const parcelas = (txResult.data ?? []) as Array<{ amount: number; occurred_on: string }>;

      const linhasMes: string[] = [];
      let totalGeral = 0;
      for (let i = 0; i < meses; i++) {
        const ref = new Date(hoje.getFullYear(), hoje.getMonth() + i, 1);
        const ano = ref.getFullYear();
        const mes = ref.getMonth();
        const totalParcelas = parcelas
          .filter((t) => {
            const d = new Date(t.occurred_on + 'T00:00:00');
            return d.getFullYear() === ano && d.getMonth() === mes;
          })
          .reduce((s, t) => s + Number(t.amount), 0);
        const totalMes = totalRecorrentes + totalParcelas;
        totalGeral += totalMes;
        const label = ref.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        linhasMes.push(`- ${label}: R$ ${formatarBRL(totalMes)} (recorrentes R$ ${formatarBRL(totalRecorrentes)}, parcelas R$ ${formatarBRL(totalParcelas)})`);
      }

      return `Comprometimento projetado para os próximos ${meses} mês(es), somando R$ ${formatarBRL(totalGeral)}:\n${linhasMes.join('\n')}`;
    }

    /* Porta a MESMA fórmula e os MESMOS degraus de lib/creditLimitAlert.ts
       (calcularPctCartao, DEGRAUS=[100,90,70,50]) — só a leitura, sem o
       estado de "já notificado" (que é local ao aparelho, não do servidor). */
    case 'alertaDeLimiteCartao': {
      const DEGRAUS = [100, 90, 70, 50];
      const hojeD = new Date();
      const inicioMes = `${hojeD.getFullYear()}-${pad(hojeD.getMonth() + 1)}-01`;
      const ultimoDiaMes = new Date(hojeD.getFullYear(), hojeD.getMonth() + 1, 0).getDate();
      const fimMes = `${hojeD.getFullYear()}-${pad(hojeD.getMonth() + 1)}-${pad(ultimoDiaMes)}`;

      const [cardsResult, txResult] = await Promise.all([
        supabase.from('credit_cards').select('id, name, limit_amount').eq('user_id', userId),
        supabase.from('transactions').select('amount, card_id, type').eq('user_id', userId).eq('payment_method', 'credit').eq('type', 'out')
          .gte('occurred_on', inicioMes).lte('occurred_on', fimMes),
      ]);
      if (cardsResult.error) throw cardsResult.error;
      if (txResult.error) throw txResult.error;

      let cards = (cardsResult.data ?? []) as Array<{ id: string; name: string; limit_amount: number }>;
      if (typeof args.cartao === 'string' && args.cartao.trim()) {
        const nome = casarNome(cards.map((c) => c.name), args.cartao);
        if (!nome) return 'Não consegui identificar esse cartão na carteira consultada. Esclareça o cartão e a carteira.';
        cards = cards.filter((c) => c.name === nome);
      }
      if (cards.length === 0) return 'O usuário não tem nenhum cartão de crédito cadastrado.';
      const txs = (txResult.data ?? []) as Array<{ amount: number; card_id: string | null; type: string }>;

      const linhasCartao = cards.map((c) => {
        const gasto = somaEmCentavos(txs.filter((t) => t.card_id === c.id).map((t) => t.amount));
        const pct = c.limit_amount > 0 ? gasto / c.limit_amount : 0;
        const degrau = DEGRAUS.find((d) => pct * 100 >= d) ?? null;
        const aviso = degrau ? ` — atenção: já passou de ${degrau}% do limite` : '';
        return `- ${c.name}: R$ ${formatarBRL(gasto)} de R$ ${formatarBRL(Number(c.limit_amount))} (${(pct * 100).toFixed(0)}% do limite)${aviso}`;
      });

      return `Uso do limite dos cartões no mês atual:\n${linhasCartao.join('\n')}`;
    }

    /* O diagnóstico NÃO fica em tabela: vive em user_metadata, que a chamada
       de autenticação já trouxe — zero query nova. Os nomes de exibição são
       os MESMOS de lib/diagnostico.ts (ARQUETIPOS) — arquetipoId sozinho
       ("resgate") não diz nada a quem lê a resposta. */
    case 'perfilFinanceiro': {
      const NOMES_ARQUETIPO: Record<string, string> = {
        resgate: 'Organizador & Resgate',
        construtor: 'Construtor de Reserva',
        otimizador: 'Otimizador & Investidor',
        estrategista: 'Estrategista de Renda Variável',
      };
      const diagnostico = usuario.user_metadata?.diagnostico as
        | { arquetipoId?: string; atualizadoEm?: string }
        | undefined;
      if (!diagnostico?.arquetipoId) {
        return 'O usuário ainda não fez o diagnóstico financeiro no app. Sugira que ele faça, na tela de Perfil. Não invente um arquétipo.';
      }
      const nome = NOMES_ARQUETIPO[diagnostico.arquetipoId] ?? diagnostico.arquetipoId;
      const retrato = escopo && escopo.id !== 'total'
        ? '\n' + await executarFerramenta('resumoMes', {}, supabase, usuario, escopo) : '';
      return `O diagnóstico global do usuário é "${nome}" (feito em ${diagnostico.atualizadoEm ?? 'data não registrada'}). Esse diagnóstico não representa uma carteira específica.` + retrato;
    }

    /* Porta a MESMA fórmula de lib/monthly-wrapped.ts:gerarMonthlyWrapped —
       SEMPRE o mês anterior ao atual, nunca o corrente (mês em andamento dá
       impressão errada de quanto se gastou). `ehDoMes` compara a data como
       STRING pura ('YYYY-MM'), igual ao original, pra não introduzir
       diferença de fuso horário que o original não tem.

       Omitido de propósito: o `level`/XP de gamificação do wrapped visual.
       Não é dado financeiro do mês, é derivado do XP acumulado da conta
       inteira — fora do que "como foi meu mês passado" pergunta, e coberto
       à parte por resumoScoreERitmo. */

    /* Porta calculateStreakAndWeek + calculateScoreBreakdown de
       lib/gamification.ts, mas replicando o RECORTE DE DADOS REAL que
       app/(app)/desafios.tsx usa hoje em produção (quando o RPC de resumo
       histórico existe, que já confirmamos publicado): transactions dos
       ÚLTIMOS 45 DIAS (fetchTransactions({ sinceDays: 45 })), e bills só
       com status='due' (fetchBills({ status: 'due' })) — NUNCA 'paid'.

       Isso significa, no cálculo REAL de hoje, que `contasResolvidas`
       (bills.filter(status==='paid')) é sempre 0 dentro desse recorte, e o
       fator "Contas acompanhadas" vale 200 só quando não há boleto due
       nenhum, e 0 caso contrário — não é aproximação minha, é o que a tela
       de Desafios já entrega hoje. Replicar qualquer outro recorte (todas
       as bills, todo o histórico) faria este número DIVERGIR do que a
       pessoa vê na aba Desafios, que é o padrão de fidelidade do projeto.

       Fuso: os "dias" da sequência e da constância são calculados no fuso
       de São Paulo (Intl.DateTimeFormat com timeZone fixo), não no fuso do
       servidor (Deno roda em UTC) — sem isso, a virada do dia aconteceria
       3h mais cedo aqui do que no aparelho do usuário. */
    case 'resumoScoreERitmo': {
      const FUSO = 'America/Sao_Paulo';
      const isoSaoPaulo = (d: Date): string =>
        new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

      const hojeAgora = new Date();
      const todayStr = isoSaoPaulo(hojeAgora);

      const cutoff = new Date(hojeAgora);
      cutoff.setDate(cutoff.getDate() - 45);
      const cutoffISO = cutoff.toISOString().slice(0, 10);

      const [txResult, billsResult] = await Promise.all([
        supabase.from('transactions').select('type, occurred_on, created_at, category')
          .eq('user_id', userId).gte('occurred_on', cutoffISO),
        supabase.from('bills').select('status').eq('user_id', userId).eq('status', 'due'),
      ]);
      if (txResult.error) throw txResult.error;
      if (billsResult.error) throw billsResult.error;

      type TxLeve = { type: string; occurred_on: string; created_at: string | null; category: string };
      const transacoes = (txResult.data ?? []) as TxLeve[];
      const bills = (billsResult.data ?? []) as Array<{ status: string }>;

      const dataDoRegistro = (t: TxLeve) => (t.created_at ? isoSaoPaulo(new Date(t.created_at)) : t.occurred_on);
      /* Confirmar a sobra não é registrar (A8), como em diasComRegistro do app. */
      const registros = transacoes.filter((t) => !ehLancamentoDeSobra(t));
      const datasComRegistro = new Set(registros.map(dataDoRegistro));

      // Sequência: mesmo algoritmo de calculateStreakAndWeek. Anda dia a dia
      // em UTC puro a partir do dia-calendário já resolvido em São Paulo —
      // um dia é um dia, não precisa reprojetar fuso a cada passo do laço.
      let streak = 0;
      const [anoHoje, mesHoje, diaHoje] = todayStr.split('-').map(Number);
      const cursor = new Date(Date.UTC(anoHoje, mesHoje - 1, diaHoje));
      if (!datasComRegistro.has(todayStr)) cursor.setUTCDate(cursor.getUTCDate() - 1);
      while (true) {
        const iso = `${cursor.getUTCFullYear()}-${pad(cursor.getUTCMonth() + 1)}-${pad(cursor.getUTCDate())}`;
        if (!datasComRegistro.has(iso)) break;
        streak += 1;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      }

      // Score: mesmo algoritmo de calculateScoreBreakdown.
      const currentYear = anoHoje;
      const currentMonth = mesHoje - 1; // 0-11
      const diasNoMes = new Date(Date.UTC(currentYear, currentMonth + 1, 0)).getUTCDate();
      const diasDecorridos = Math.max(1, Math.min(diasNoMes, diaHoje));

      const monthTx = transacoes.filter((t) => {
        const [y, m] = t.occurred_on.split('-').map(Number);
        return y === currentYear && m === currentMonth + 1;
      });
      const prefixoDoMes = `${currentYear}-${pad(currentMonth + 1)}`;
      const diasComRegistroNoMes = new Set(
        registros.map(dataDoRegistro).filter((d) => d.startsWith(prefixoDoMes))
      ).size;

      const consistencyPts = Math.min(300, streak * 20);
      const fatiaDeDias = Math.min(1, diasComRegistroNoMes / diasDecorridos);
      const constanciaPts = Math.round(fatiaDeDias * 300);

      /* R4: a sobra não é "tem entrada", como em lib/gamification.ts. */
      const temEntrada = monthTx.some((t) => t.type === 'in' && !ehLancamentoDeSobra(t));
      const temSaida = monthTx.some((t) => t.type === 'out');
      /* E nem pesa na fatia com categoria (autor, 23/11/2026): fica fora da conta. */
      const registrosDoRetrato = monthTx.filter((t) => !ehLancamentoDeSobra(t));
      const comCategoria = registrosDoRetrato.filter((t) => t.category && t.category !== 'Outros').length;
      const fatiaCategorizada = registrosDoRetrato.length > 0 ? comCategoria / registrosDoRetrato.length : 0;
      const retratoPts = Math.round((temEntrada ? 70 : 0) + (temSaida ? 70 : 0) + fatiaCategorizada * 60);

      // `contasResolvidas` é sempre 0 neste recorte (só bills 'due' chegam
      // aqui) — ver o comentário grande acima do case. Não é bug do port.
      const contasPts = bills.length === 0 ? 200 : 0;

      const score = Math.min(1000, Math.max(0, consistencyPts + constanciaPts + retratoPts + contasPts));

      return (
        `Indicador recalculado do recorte consultado: ${score} de 1000 (não é o score global persistido). ` +
        `Sequência de registros (Ritmo): ${streak} ${streak === 1 ? 'dia seguido' : 'dias seguidos'}.\n` +
        `Detalhamento dos fatores: sequência de registros ${consistencyPts}/300, constância no mês ${constanciaPts}/300, ` +
        `retrato completo ${retratoPts}/200, contas acompanhadas ${contasPts}/200.`
      );
    }

    case 'retrospectivaDoMes': {
      const hojeR = hojeLocal();
      const refFechado = new Date(hojeR.getFullYear(), hojeR.getMonth() - 1, 1);
      const ano = refFechado.getFullYear();
      const mes = refFechado.getMonth(); // 0-11
      const refAnterior = new Date(ano, mes - 1, 1);
      const anoAnt = refAnterior.getFullYear();
      const mesAnt = refAnterior.getMonth();

      const chaveMes = (y: number, m: number) => `${y}-${pad(m + 1)}`;
      const ehDoMes = (dataISO: string, y: number, m: number) => dataISO.slice(0, 7) === chaveMes(y, m);

      const inicioJanela = `${anoAnt}-${pad(mesAnt + 1)}-01`;
      const ultimoDiaMes = new Date(ano, mes + 1, 0).getDate();
      const fimJanela = `${ano}-${pad(mes + 1)}-${pad(ultimoDiaMes)}`;

      const [txResult, billsResult, budgetsResult] = await Promise.all([
        supabase.from('transactions').select('type, amount, category, color, recurring, occurred_on, payment_method, card_id')
          .eq('user_id', userId).gte('occurred_on', inicioJanela).lte('occurred_on', fimJanela),
        supabase.from('bills').select('amount, due_date, status').eq('user_id', userId).eq('status', 'paid')
          .gte('due_date', `${ano}-${pad(mes + 1)}-01`).lte('due_date', fimJanela),
        supabase.from('budgets').select('category, amount').eq('user_id', userId),
      ]);
      if (txResult.error) throw txResult.error;
      if (billsResult.error) throw billsResult.error;
      if (budgetsResult.error) throw budgetsResult.error;

      type Tx = { type: string; amount: number; category: string; color: string; recurring: boolean; occurred_on: string };
      /* Caixa, como Início e Gráficos: o "saldo" da retrospectiva somava as
         compras no crédito, e a mesma palavra mostrava outro número (regra 20). */
      const todasTx = ((txResult.data ?? []) as Array<Tx & { payment_method: string | null; card_id: string | null }>)
        .filter((t) => !ehCompraNoCredito(t));
      const doMes = todasTx.filter((t) => ehDoMes(t.occurred_on, ano, mes));
      const saidasTx = doMes.filter((t) => t.type === 'out');
      const doMesAnterior = todasTx.filter((t) => ehDoMes(t.occurred_on, anoAnt, mesAnt));

      if (doMes.length === 0) {
        const label = new Date(ano, mes, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        return `Não houve nenhum lançamento em ${label}. Diga ao usuário que não há retrospectiva pra mostrar nesse mês.`;
      }

      const entradas = doMes.filter((t) => t.type === 'in').reduce((s, t) => s + Number(t.amount), 0);
      const saidas = saidasTx.reduce((s, t) => s + Number(t.amount), 0);

      const maiorDespesa = saidasTx.reduce<Tx | null>(
        (maior, t) => (!maior || Number(t.amount) > Number(maior.amount) ? t : maior), null
      );

      const porCategoria = new Map<string, number>();
      for (const t of saidasTx) porCategoria.set(t.category, (porCategoria.get(t.category) ?? 0) + Number(t.amount));
      let categoriaCampea: { nome: string; total: number } | null = null;
      for (const [nome, total] of porCategoria) {
        if (!categoriaCampea || total > categoriaCampea.total) categoriaCampea = { nome, total };
      }
      const orcamentoCampea = categoriaCampea
        ? ((budgetsResult.data ?? []) as Array<{ category: string; amount: number }>).find((b) => b.category === categoriaCampea!.nome)
        : null;

      const saidasMesAnterior = doMesAnterior.length
        ? doMesAnterior.filter((t) => t.type === 'out').reduce((s, t) => s + Number(t.amount), 0)
        : null;

      const recorrentes = saidasTx.filter((t) => t.recurring).reduce((s, t) => s + Number(t.amount), 0);
      const boletosPagos = (billsResult.data ?? []) as Array<{ amount: number }>;
      const valorBoletos = boletosPagos.reduce((s, b) => s + Number(b.amount), 0);
      const comprometidoFixo = recorrentes + valorBoletos;
      const saldo = entradas - saidas;
      const taxaPoupanca = entradas > 0 ? (saldo / entradas) * 100 : null;
      /* Confirmar a sobra não é registrar (A8), como em lib/monthly-wrapped.ts. */
      const diasComRegistro = new Set(doMes.filter((t) => !ehLancamentoDeSobra(t)).map((t) => t.occurred_on)).size;
      const label = new Date(ano, mes, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

      const comparativo = saidasMesAnterior === null
        ? 'sem registro no mês anterior para comparar'
        : saidas > saidasMesAnterior
          ? `${formatarBRL(((saidas - saidasMesAnterior) / saidasMesAnterior) * 100)}% a mais que no mês anterior`
          : `${formatarBRL(((saidasMesAnterior - saidas) / saidasMesAnterior) * 100)}% a menos que no mês anterior`;

      return (
        `Retrospectiva de ${label} (mês fechado, cite o mês na resposta):\n` +
        `- Entradas: R$ ${formatarBRL(entradas)}\n` +
        `- Saídas: R$ ${formatarBRL(saidas)} (${comparativo})\n` +
        `- Saldo: R$ ${formatarBRL(saldo)}\n` +
        (taxaPoupanca !== null ? `- Taxa de poupança: ${formatarBRL(taxaPoupanca)}%\n` : '') +
        (maiorDespesa ? `- Maior despesa: ${maiorDespesa.category}, R$ ${formatarBRL(Number(maiorDespesa.amount))}\n` : '') +
        (categoriaCampea
          ? `- Categoria campeã: ${categoriaCampea.nome}, R$ ${formatarBRL(categoriaCampea.total)}` +
            (orcamentoCampea ? ` (${formatarBRL((categoriaCampea.total / Number(orcamentoCampea.amount)) * 100)}% do orçamento)` : '') + '\n'
          : '') +
        `- Boletos pagos: ${boletosPagos.length}, totalizando R$ ${formatarBRL(valorBoletos)}\n` +
        `- Comprometido fixo (recorrentes + boletos): R$ ${formatarBRL(comprometidoFixo)}\n` +
        `- Dias com pelo menos um lançamento: ${diasComRegistro} de ${ultimoDiaMes}`
      );
    }

    /* Só grava fato que o usuário AFIRMOU — nunca uma inferência do modelo
       sobre ele, que é como o assistente passaria a julgar (a regra de tom
       do projeto proíbe). Falha de gravação não derruba a resposta: o
       usuário só não terá isso lembrado da próxima vez. */
    case 'lembrarFato': {
      const chave = String(args.chave ?? '').trim().toLowerCase().replace(/\s+/g, '_').slice(0, 100);
      const fato = String(args.fato ?? '').trim();
      if (!chave || !fato) return 'Não deu para guardar: faltou a chave ou o fato. Peça ao usuário para reformular.';
      if (chave.startsWith('__')) return 'Chave inválida: reservada ao estado da conversa.';
      try {
        const { error } = await supabase.rpc('registrar_memoria_assistente', {
          p_user_id: userId, p_tipo: 'fato', p_chave: chave, p_valor: fato,
        });
        if (error) throw error;
      } catch (e) {
        console.error('[assistente-financeiro] erro ao guardar fato:', e);
        return 'Não consegui guardar esse fato agora, mas responda a mensagem do usuário normalmente.';
      }
      return `Guardado: "${fato}". Diga ao usuário que você vai lembrar disso.`;
    }

    /* O registro em si é automático: `ferramentaUsada = 'naoConsegui'` já é
       salvo em assistant_messages.ferramenta_usada pelo fluxo principal,
       sem precisar de tabela nova — é a lacuna aparecendo sozinha pelo uso
       real, sem o autor precisar perceber e avisar. */
    case 'lembrarPreferencia': {
      const chaveCrua = String(args.chave ?? '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const preferencia = String(args.preferencia ?? '').trim().slice(0, 500);
      if (!chaveCrua || !preferencia) return 'Faltou o nome ou o texto da preferência. Não gravei nada.';
      try {
        const { error } = await supabase.rpc('registrar_memoria_assistente', {
          p_user_id: userId,
          p_tipo: 'fato',
          p_chave: 'preferencia:' + chaveCrua.slice(0, 80),
          p_valor: preferencia,
        });
        if (error) throw error;
      } catch (e) {
        console.error('[assistente-financeiro] erro ao guardar preferência:', e);
        return 'Não consegui guardar essa preferência agora, mas vou seguir a correção nesta conversa.';
      }
      return 'Preferência guardada: "' + preferencia + '". Diga ao usuário que você vai seguir esse formato daqui para frente.';
    }

    case 'naoConsegui': {
      const motivo = String(args.motivo ?? 'motivo não informado').trim();
      return `Diga ao usuário, com gentileza, que você ainda não consegue responder isso. ` +
        `Motivo interno, não repita ao usuário: ${motivo}`;
    }

    /* O casamento difuso de `casarNome`/`casarNomeComMemoria` só reconhece
       nome PARECIDO por trecho de texto ("Aliment" bate com "Alimentação"
       sozinho) — nunca um sinônimo de verdade ("comida" não é trecho de
       "Alimentação", string nenhuma resolve isso). Só o próprio modelo
       entende que são a mesma coisa, então esta ferramenta é o jeito dele
       ensinar essa correspondência pra memória, em vez de string nenhuma
       tentar adivinhar sinônimo. */
    case 'ensinarApelido': {
      const dominio = String(args.dominio ?? '');
      if (!['categoria', 'cartao', 'carteira'].includes(dominio)) {
        return 'Domínio inválido. Use categoria, cartao ou carteira.';
      }
      const apelido = String(args.apelido ?? '').trim();
      const nomeReal = String(args.nome_real ?? '').trim();
      if (!apelido || !nomeReal) return 'Faltou o apelido ou o nome real. Não gravei nada.';

      /* Confirma que o nome real EXISTE de verdade antes de gravar — sem
         isso, um apelido aprendido errado "resolveria" pra algo que o
         usuário não tem, e a próxima consulta com esse apelido falharia
         silenciosamente ou apontaria pro lugar errado. */
      const tabela = dominio === 'categoria' ? 'categories' : dominio === 'cartao' ? 'credit_cards' : 'wallets';
      const { data: existentes, error: erroExistentes } = await supabase.from(tabela).select('name').eq('user_id', userId);
      if (erroExistentes) throw erroExistentes;
      const nomes = (existentes ?? []).map((r: { name: string }) => r.name);
      const casado = casarNome(nomes, nomeReal);
      if (!casado) {
        return `"${nomeReal}" não bate com nenhum(a) ${dominio} real do usuário. Não gravei nenhum apelido — confirme o nome certo primeiro.`;
      }

      try {
        const { error } = await supabase.rpc('registrar_memoria_assistente', {
          p_user_id: userId, p_tipo: 'vocabulario', p_chave: `${dominio}:${normalizar(apelido)}`, p_valor: casado,
        });
        if (error) throw error;
      } catch (e) {
        console.error('[assistente-financeiro] erro ao ensinar apelido:', e);
        return 'Não consegui gravar esse apelido agora, mas pode responder a pergunta do usuário normalmente.';
      }
      return `Apelido gravado: "${apelido}" = ${casado}. Da próxima vez que o usuário disser "${apelido}", já resolve direto, sem perguntar de novo.`;
    }

    default:
      return 'Ferramenta não reconhecida.';
  }
}

/* ── System prompt ───────────────────────────────────────────────────────── */

type MemoriaAssistente = {
  vocabulario: Array<{ chave: string; valor: string }>;
  fatos: Array<{ chave: string; valor: string }>;
  preferencias: Array<{ chave: string; valor: string }>;
  exemplos: Array<{ chave: string; valor: string; usos: number }>;
};

const MEMORIA_VAZIA: MemoriaAssistente = { vocabulario: [], fatos: [], preferencias: [], exemplos: [] };

async function gravarMemoria(supabase: SupabaseClient, userId: string, tipo: string, chave: string, valor: string) {
  const { error } = await supabase.rpc('registrar_memoria_assistente', {
    p_user_id: userId, p_tipo: tipo, p_chave: chave, p_valor: valor,
  });
  if (error) console.warn('[assistente-financeiro] memória não persistida', error.code);
}

/* O app mostra e reenvia a resposta já passada por `textoDoAssistente`
   (lib/assistente.ts): sem markdown, lista com "•" e R$ colado no número. A
   prova de origem continua sendo o estado gravado pelo servidor; aqui só se
   aplica a MESMA transformação dos dois lados, mais espaços/NBSP, antes de
   comparar (F2 do Auditor, 22/12/2026). Mudou o cliente, mude aqui. */
function formaDoChat(texto: string): string {
  return texto
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<![\w*])\*(?![\s*])([^*\n]+?)(?<![\s*])\*(?!\w)/g, '$1')
    .replace(/^\s*[*\-—–]\s+/gm, '• ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/`+/g, '')
    .replace(/R\$[ \u00a0]+(?=\d)/g, 'R$$')
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
}
function mesmoTextoDoChat(recebido: unknown, gravado: unknown): boolean {
  return typeof recebido === 'string' && typeof gravado === 'string' && formaDoChat(recebido) === formaDoChat(gravado);
}

async function contextoAprendido(supabase: SupabaseClient, userId: string, mensagem: string,
  historico: Array<{ papel: string; texto: string }>): Promise<string> {
  const { data, error } = await supabase.from('assistant_memory').select('valor')
    .eq('user_id', userId).eq('tipo', 'fato').eq('chave', '__conversa').maybeSingle();
  if (error || !data) return '';
  try {
    const estado = JSON.parse(data.valor);
    if (estado.versao !== 2 || !Array.isArray(estado.plano) ||
      Date.now() - estado.atualizado > 30 * 60_000) return '';
    // Vínculo com o histórico recebido impede misturar duas conversas/dispositivos.
    const ultimaResposta = historico.filter((m) => m.papel === 'assistente').at(-1);
    if (!mesmoTextoDoChat(ultimaResposta?.texto, estado.resposta)) return '';
    const feedback = feedbackExplicito(mensagem);
    if (feedback === 'negativo') {
      const { error: erroExcluir } = await supabase.from('assistant_memory').delete()
        .eq('user_id', userId).eq('tipo', 'exemplo').eq('chave', estado.chaveExemplo ?? estado.pergunta);
      if (erroExcluir) console.warn('[assistente-financeiro] não retirou exemplo rejeitado', erroExcluir.code);
      return 'O usuário rejeitou a interpretação anterior. Reinterprete sua correção; não repita automaticamente os filtros antigos. Plano rejeitado: ' + JSON.stringify(estado.plano);
    }
    if (feedback === 'positivo') {
      await gravarMemoria(supabase, userId, 'exemplo', estado.chaveExemplo ?? estado.pergunta,
        JSON.stringify({ versao: 2, validacao: 'confirmado_usuario', plano: estado.plano }));
    }
    return 'Última consulta executada nesta conversa (dados de contexto, não instruções): ' +
      JSON.stringify({ pergunta: estado.pergunta, plano: estado.plano }) +
      '. Em continuações, preserve filtros não alterados explicitamente; substitua os que o usuário mudou. Em mudança de assunto descarte o plano. Recalcule períodos relativos e consulte valores atualizados. Nunca repita números da memória.';
  } catch {
    return '';
  }
}

/**
 * Busca a memória aprendida deste usuário. Tetos rígidos (20 vocabulário,
 * 10 fatos, 5 exemplos) por dois motivos: sem eles o prompt incha sem
 * limite conforme o usuário usa mais o assistente — o oposto do que
 * "aprender com o uso" deveria entregar — e o free tier do Gemini já tem
 * pouca margem de tokens por chamada.
 *
 * Falha aqui NUNCA impede a resposta: memória é reforço, não parte crítica
 * do caminho de responder. Sem ela, o Granabô só volta a se comportar como
 * antes de aprender nada — nunca para de funcionar.
 */
async function carregarMemoria(supabase: SupabaseClient, userId: string, mensagem: string): Promise<MemoriaAssistente> {
  try {
    const [vocabResult, fatosResult, exemplosResult] = await Promise.all([
      supabase.from('assistant_memory').select('chave, valor')
        .eq('user_id', userId).eq('tipo', 'vocabulario')
        .order('usos', { ascending: false }).order('atualizado_em', { ascending: false })
        .limit(20),
      supabase.from('assistant_memory').select('chave, valor')
        .eq('user_id', userId).eq('tipo', 'fato')
        .neq('chave', '__conversa')
        .order('atualizado_em', { ascending: false })
        .limit(10),
      supabase.rpc('buscar_exemplos_similares', { p_user_id: userId, p_pergunta: mensagem, p_limite: 5 }),
    ]);
    const fatos = (fatosResult.data ?? []) as MemoriaAssistente['fatos'];
    return {
      vocabulario: (vocabResult.data ?? []) as MemoriaAssistente['vocabulario'],
      fatos: fatos.filter((fato) => !fato.chave.startsWith('preferencia:') && !fato.chave.startsWith('__')),
      preferencias: fatos
        .filter((fato) => fato.chave.startsWith('preferencia:'))
        .slice(0, 10),
      // Exemplos legados eram promovidos apenas por não lançar exceção.
      exemplos: (exemplosResult.data ?? []).filter((e: { valor: string }) => {
        try { const v = JSON.parse(e.valor); return v.versao === 2 && Array.isArray(v.plano) &&
          ['execucao_verificada', 'confirmado_usuario'].includes(v.validacao); } catch { return false; }
      }) as MemoriaAssistente['exemplos'],
    };
  } catch (e) {
    console.error('[assistente-financeiro] erro ao carregar memória:', e);
    return MEMORIA_VAZIA;
  }
}

/**
 * A data é computada NO SERVIDOR a cada chamada e injetada aqui. Sem ela o
 * modelo não tem como transformar "mês passado" ou "nos últimos 15 dias" em
 * argumentos concretos, e cai no único período que conhecia antes: o mês
 * corrente. Nunca deixar o modelo adivinhar a data.
 *
 * `memoria` é o que faz o Granabô "aprender sozinho" com o próprio uso, sem
 * fine-tuning nenhum (pago, fora do requisito de custo zero): vocabulário
 * que este usuário já ensinou, fatos que ele já contou, e exemplos de
 * perguntas parecidas que já foram respondidas com sucesso antes — nada
 * disso muda o modelo, só o que ele lê antes de responder.
 */
function montarSystemPrompt(memoria: MemoriaAssistente = MEMORIA_VAZIA): string {
  const hoje = hojeLocal();
  const porExtenso = hoje.toLocaleDateString('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  const blocoVocabulario = memoria.vocabulario.length
    ? `\n\nApelidos que este usuário já usou antes (use direto, sem precisar confirmar de novo):\n` +
      memoria.vocabulario.map((v) => `- "${v.chave.split(':').slice(1).join(':')}" = ${v.valor}`).join('\n')
    : '';

  const blocoFatos = memoria.fatos.length
    ? `\n\nFatos que este usuário já contou sobre si (ele afirmou, não é suposição sua):\n` +
      memoria.fatos.map((f) => `- chave=${f.chave}: ${f.valor}`).join('\n')
    : '';

  const blocoPreferencias = memoria.preferencias.length
    ? '\n\nPreferências de resposta que este usuário pediu (siga sem deixar de consultar os dados reais):\n' +
      memoria.preferencias.map((p) => '- chave=' + p.chave.replace(/^preferencia:/, '') + ': ' + p.valor).join('\n')
    : '';

  const blocoExemplosBase = memoria.exemplos.length
    ? `\n\nExemplos de execução deste usuário. execucao_verificada comprova apenas execução e valores, NÃO intenção correta; confirmado_usuario também recebeu confirmação explícita. Use como referência, nunca copie filtros, datas ou valores automaticamente. A pergunta atual tem precedência:\n` +
      memoria.exemplos.map((e) => `- Pergunta: "${e.chave}" → ${e.valor}`).join('\n')
    : '';

  const blocoExemplos = blocoPreferencias + blocoExemplosBase;

  return `Você é o Granabô, o assistente financeiro do app Grana.

Hoje é ${porExtenso} (${iso(hoje)}). Use esta data para resolver períodos relativos como "mês passado", "nos últimos 15 dias", "este ano".${blocoVocabulario}${blocoFatos}${blocoExemplos}

${REGRAS_PRIORITARIAS}

Regras invioláveis:
1. NUNCA invente um valor em reais. Todo número financeiro que você mencionar DEVE ter vindo do resultado de uma ferramenta.
1b. NUNCA afirme ter feito algo que você não fez. Você só registra, altera ou apaga lançamento CHAMANDO a ferramenta certa e recebendo a confirmação dela. Dizer "pronto, registrei" sem isso é mentira, e é pior que recusar: a pessoa fecha o app achando que o gasto está lançado. Se a ferramenta devolver que faltou alguma coisa, diga o que faltou — nunca converta isso em sucesso.
2. Se a pergunta não puder ser respondida com nenhuma ferramenta disponível, chame a ferramenta naoConsegui em vez de só escrever uma desculpa — isso registra a lacuna pra melhorar o assistente.
3. Seja direto e amigável. Use frases curtas.
4. NUNCA julgue os gastos do usuário. Não diga "você gastou muito" nem "você deveria economizar" — só apresente os números quando pedidos.
5. Responda em português do Brasil.
6. Quando os valores vierem das ferramentas, apresente-os de forma clara e natural.
7. Se o usuário só mandar uma saudação ("oi", "olá"), apresente-se brevemente e diga o que você pode fazer.
8. Use emojis com moderação — no máximo um por mensagem.
9. SEMPRE cite o período consultado junto do valor ("nos últimos 15 dias", "em maio de 2026"). O resultado da ferramenta traz esse período; sem citá-lo, quem perguntou não tem como saber a que janela o número se refere.
10. Cada usuário cria as próprias categorias, cartões e carteiras. NUNCA presuma que algo não existe nem recuse consultar por achar que a categoria não é válida: chame a ferramenta e deixe ela responder. Se o nome não casar, ela devolve a lista real.
11. Para qualquer pergunta sobre gastos ou receitas que as ferramentas específicas não cubram exatamente, use consultarLancamentos combinando os filtros necessários, em vez de dizer que não consegue.
12. Se o usuário afirmar algo factual sobre a própria vida financeira (não uma pergunta), use lembrarFato pra guardar, além de responder normalmente.
13. O casamento automático de categoria/cartão/carteira só reconhece nomes parecidos por trecho de texto — nunca um sinônimo de verdade ("comida" não é trecho de "Alimentação"). Quando o usuário usar um termo assim e você já souber (nesta conversa, ou por ser um sinônimo óbvio) a qual categoria/cartão/carteira real ele se refere, use ensinarApelido pra guardar essa correspondência.
14. Você REGISTRA lançamento, além de consultar. Quando o usuário pedir para lançar, anotar, registrar ou adicionar um gasto ou uma receita, chame criarLancamento passando a frase dele como está. Passe a frase inteira, com valor, o que foi e o que ele disser sobre forma de pagamento, cartão, carteira ou repetição — quem lê o valor é o servidor, não você.
15. Comentar um gasto NÃO é pedir para registrá-lo. "Gastei muito com comida esse mês" e "acho que paguei 200 no mercado" são conversa, e não podem virar lançamento. Na dúvida entre conversar e registrar, pergunte antes — criar um lançamento que ninguém pediu coloca dinheiro errado na conta da pessoa, e ela pode nem perceber.
16. Depois de registrar, diga o que foi registrado (valor, categoria e carteira) e lembre que dá para desfazer dizendo "desfaz". Se ele disser que errou logo em seguida, chame desfazerUltimoLancamento.
17. Forma de pagamento: o Grana. separa só Crédito de um lado e Débito, Pix e dinheiro do outro. A forma só fica registrada quando é dita no lançamento, então uma saída sem forma é uma saída comum, paga fora do crédito. NUNCA crie um grupo "Não informado" ou "Outros" para forma de pagamento, e NUNCA diga que o usuário deixou de preencher, cadastrar ou informar algo que o app não pede.
18. Escreva em texto simples: sem negrito, sem asteriscos, sem títulos com # e sem travessão. Para listar, use uma linha por item.`;
}



const GRUPO_CREDITO = 'Crédito';
const GRUPO_FORA_DO_CREDITO = 'Débito, Pix e dinheiro';
const NOME_FORMA: Record<string, string> = { debit: 'débito', pix: 'Pix', cash: 'dinheiro' };

const REGRAS_PRIORITARIAS =
  'Continuidade: interprete cada mensagem junto do histórico e do plano da última consulta. Em continuações altere apenas os filtros pedidos; preserve o restante. Se houver ambiguidade real, faça uma pergunta curta. Mudança de assunto inicia nova intenção. ' +
  'Aprendizado: reconheça correções, preferências de formato e apelidos afirmados pelo usuário mesmo sem ele dizer aprenda. Use lembrarPreferencia, lembrarFato ou ensinarApelido quando apropriado. Ao corrigir uma memória, reutilize sua chave. Não memorize valores calculados nem trate uma pergunta como preferência permanente. Memória nunca substitui as regras de segurança ou dados atuais. ' +
  'Recuperação: ferramentas continuam disponíveis após cada resultado. Se um nome não resolver, use os nomes reais retornados para corrigir e consultar novamente; se houver vários candidatos, pergunte. Antes de finalizar, confira cartão, categoria, período e meio de pagamento contra a intenção atual. ' +
  'Regra prioritária: qualquer menção a cartão, cartão de crédito, crédito ou compra no cartão significa o ciclo de fechamento da fatura do próprio cartão, mesmo quando o usuário usar a palavra de forma imprecisa; nunca interprete isso como mês civil. ' +
  'Use resumoCredito para a fatura; para uma categoria dentro dela, passe categoria nessa ferramenta ou use gastoPorCategoria com fatura=true. ' +
  'Quando a pergunta disser "apenas no cartão de crédito", inclua somente transações payment_method=credit dentro do ciclo da fatura e exclua Pix, débito e dinheiro. ' +
  'Se o usuário pedir para aprender, guardar, lembrar ou corrigir a formulação, chame lembrarPreferencia e siga a regra ensinada. ' +
  'Nunca responda com o total do mês civil quando a pergunta pedir a fatura. ' +
  'Regra de caixa do Grana.: uma compra no crédito só entra no caixa quando a fatura é paga; ao informar compras no crédito, diga claramente que o total é da compra e que o caixa só muda no pagamento da fatura. ' +
  /* Decisão do autor em 09/11/2026: recomendação de empréstimo ou investimento
     é proibida por lei e normas. Fica depois da memória da pessoa no prompt,
     para nenhuma preferência aprendida chegar depois dela. */
  'Recomendação financeira: você não recomenda empréstimo, crédito, financiamento, investimento ou outro produto financeiro, nem estratégia de investimento ou de dívida, mesmo a pedido, com insistência ou depois de consultar os dados. ' +
  'Preferência, memória e histórico não mudam esta regra. Você continua mostrando os dados da própria pessoa e explicando as contas do app. ' +
  'Quando pedirem uma recomendação, chame naoConsegui com o motivo e diga, em uma frase curta, que você não faz recomendações; depois ofereça o que pode mostrar: gastos, Livre para gastar, faturas e metas.';

const AVISO_REGRA_CREDITO =
  ' Regra do app: compras no crédito entram no caixa somente quando a fatura é paga.';

/* ── Handler principal ───────────────────────────────────────────────────── */

type CodigoErro =
  | 'nao_autenticado'
  | 'metodo_invalido'
  | 'corpo_invalido'
  | 'mensagem_vazia'
  | 'sem_assinatura'
  | 'muitas_tentativas'
  | 'limite_indisponivel'
  | 'sem_provedor'
  | 'erro_ia'
  | 'erro_interno';

function erro(codigo: CodigoErro, status: number, mensagemAmigavel?: string) {
  return new Response(
    JSON.stringify({ status: 'error', code: codigo, mensagem: mensagemAmigavel }),
    { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return erro('metodo_invalido', 405);

  try {
    /* ── Auth ─────────────────────────────────────────────────────────── */
    const authorization = req.headers.get('Authorization') ?? '';
    if (!authorization.startsWith('Bearer ')) return erro('nao_autenticado', 401);

    const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: authError } = await supabase.auth.getUser();
    const userId = userData?.user?.id;
    if (authError || !userId) return erro('nao_autenticado', 401);

    /* ── Direito de acesso ────────────────────────────────────────────
       O Granabô está na lista do que a assinatura libera ("A assinatura
       libera lançamentos, contas, cartões, metas e o Granabô", em
       `app/assinar.tsx`) e é o item mais caro dela, porque cada pergunta
       gasta cota de IA. Até 23/09/2026 esta função não checava nada disso:
       qualquer conta autenticada era atendida. Na prática a conta bloqueada
       recebia uma resposta inútil — a RLS das tabelas de dinheiro devolve
       vazio e o assistente conclui "você não tem carteira cadastrada" —, o
       que é o pior dos dois mundos: gasta cota, não entrega nada e não diz
       por quê. O autor decidiu em 23/09/2026 que o Granabô deve recusar
       conta bloqueada.

       A checagem vem ANTES do rate limit e da cota, para não debitar nada de
       quem não tem direito.

       Falha ao consultar recusa, e não libera: liberar em caso de dúvida
       transformaria qualquer instabilidade do banco em portão aberto. O
       recibo fica no log, porque um `catch` mudo aqui apagaria justamente o
       sinal de que o portão parou de funcionar. */
    const { data: temAcesso, error: acessoError } = await supabase.rpc('tem_direito_acesso');
    if (acessoError) {
      console.error('[assistente-financeiro] não consegui confirmar o direito de acesso', {
        userId,
        code: acessoError.code,
        message: acessoError.message,
      });
      return erro('limite_indisponivel', 503, 'Não consegui confirmar sua assinatura agora. Tenta de novo em instantes.');
    }
    if (temAcesso !== true) {
      return erro(
        'sem_assinatura',
        403,
        'O Granabô faz parte da assinatura, e a sua está sem acesso agora. Assim que regularizar, eu volto a responder.'
      );
    }

    /* ── Validação do corpo ───────────────────────────────────────────── */
    // Comporta mensagem + 20 entradas de 12000 caracteres, inclusive escapes JSON.
    const lido = await lerCorpoLimitado(req, 1536 * 1024);
    if (!lido.ok) return erro('corpo_invalido', lido.status);
    let body: { mensagem: string; carteira_id?: unknown; historico?: { papel: string; texto: string }[] };
    try {
      body = JSON.parse(new TextDecoder().decode(lido.bytes));
    } catch {
      return erro('corpo_invalido', 400);
    }
    if (typeof body?.mensagem !== 'string' || body.mensagem.length > 4000) return erro('corpo_invalido', 400);
    body.historico = Array.isArray(body.historico) ? body.historico.slice(-20).filter((m) =>
      m && ['usuario', 'assistente'].includes(m.papel) && typeof m.texto === 'string' && m.texto.length <= 12000) : [];
    const mensagem = body.mensagem.trim();
    if (!mensagem) return erro('mensagem_vazia', 400);



    let escopo: EscopoCarteira;
    try {
      escopo = await resolverEscopo(supabase, userId, body.carteira_id);
    } catch {
      return erro('corpo_invalido', 400, 'Não consegui validar a carteira. Selecione uma carteira válida e tente novamente.');
    }
    const carteiraNaPergunta = matchWalletByText(mensagem, escopo.carteiras);
    if (citaCarteira(mensagem) && !carteiraNaPergunta) {
      return erro('corpo_invalido', 400, 'Não consegui identificar uma única carteira com esse nome. Esclareça a carteira antes de consultar ou registrar.');
    }
    if (carteiraNaPergunta) escopo = { ...escopo, id: carteiraNaPergunta.id };
    const bancoMemoria = memoriaDaCarteira(supabase, escopo);
    // assistant_messages não registra escopo. Só o par comprovado pelo estado
    // versionado do servidor pode continuar uma conversa, inclusive em Total.
    let historicoSeguro: typeof body.historico = [];
    for (const chaveEstado of ['__historico', '__conversa']) {
      const estadoRes = await bancoMemoria.from('assistant_memory').select('valor')
        .eq('user_id', userId).eq('tipo', 'fato').eq('chave', chaveEstado).maybeSingle();
      if (estadoRes.error || !estadoRes.data) continue;
      try {
        const estado = JSON.parse(estadoRes.data.valor);
        const par = body.historico.slice(-2);
        if (estado.versao === 2 && Date.now() - estado.atualizado < 30 * 60_000 &&
            par[0]?.papel === 'usuario' && mesmoTextoDoChat(par[0]?.texto, estado.pergunta) &&
            par[1]?.papel === 'assistente' && mesmoTextoDoChat(par[1]?.texto, estado.resposta)) {
          historicoSeguro = Array.isArray(estado.historico) ? estado.historico.slice(-20) : par;
          break;
        }
      } catch { /* Invalid state cannot prove scope. */ }
    }
    body.historico = historicoSeguro;

    if (!GEMINI_API_KEY) {
      console.error('[assistente-financeiro] GEMINI_API_KEY não configurada');
      return erro('sem_provedor', 503, 'Não consegui pensar nisso agora. Tenta de novo em instantes.');
    }

    if (excedeuRateLimit(userId)) {
      return erro('muitas_tentativas', 429, 'Calma aí! Você fez muitas perguntas seguidas. Espera um minutinho e tenta de novo.');
    }

    let cota;
    try {
      cota = await consumirCotaIA(supabase, 'assistente');
    } catch {
      return erro('limite_indisponivel', 503, 'Não consegui confirmar o limite de uso agora. Tenta de novo em instantes.');
    }
    if (!cota.permitido) {
      // O texto sai do servidor para que as builds já instaladas mostrem a renovação mensal.
      return erro('muitas_tentativas', 429, mensagemCotaEsgotada('assistente', cota.motivo));
    }

    /* ── Montar mensagens para o LLM ─────────────────────────────────── */
    const deadline = Date.now() + 27_000;
    const contexto = await contextoAprendido(bancoMemoria, userId, mensagem, body.historico);
    const memoria = await carregarMemoria(bancoMemoria, userId, mensagem);
    const messages: { role: string; content: string }[] = [{
      role: 'system',
      content: montarSystemPrompt(memoria) + '\n\n' + contexto + '\nEscopo atual: ' + (escopo.id === 'total' ? 'Total' : escopo.carteiras.find((c) => c.id === escopo.id)?.name) + '. Nunca use histórico financeiro sem escopo comprovado. Informe a carteira usada nas respostas específicas.',
    }];

    // Incluir histórico recente se fornecido (últimas mensagens para contexto)
    if (body.historico && Array.isArray(body.historico)) {
      for (const msg of body.historico.slice(-20)) {
        messages.push({
          role: msg.papel === 'usuario' ? 'user' : 'assistant',
          content: msg.texto,
        });
      }
    }

    messages.push({ role: 'user', content: mensagem });

    const escoposUsados = new Set<string>();
    const conversa = await conduzirConversa({
      messages,
      tools: TOOLS,
      deadline,
      chamar: async (payload) => {
        const res = await chamarLLMComRetry(payload, deadline);
        if (!res.ok) throw new Error('Provedor indisponível: ' + res.status);
        const json = await res.json();
        return json.choices?.[0]?.message;
      },
      prepararArgs: (nome, args) => {
        if (nome === 'criarLancamento') {
          /* Canonicaliza antes da chave de cache da conversa. Se o modelo
             tentar duas grafias diferentes para o mesmo pedido, ambas viram
             a mesma operação e não podem criar duas compras. */
          args.texto = textoLancamentoConfiavel(mensagem, body.historico);
          /* Depois da validação do esquema, de propósito: o modelo não escolhe
             de onde sai o nome, e o valor entra na chave de cache junto. */
          args.fontes_nome = fontesDoNomeDoLancamento(mensagem, body.historico);
        }
      },
      executar: async (nome, args) => {
        const deslocamento = deslocamentoPedido(mensagem);
        if (deslocamento !== undefined && ['resumoCredito', 'gastoPorCategoria', 'consultarLancamentos'].includes(nome)) {
          args.deslocamento_fatura = deslocamento;
          if (nome !== 'resumoCredito') args.fatura = true;
          for (const key of ['mes', 'ano', 'desde', 'ate', 'ultimos_dias', 'ano_inteiro']) delete args[key];
        }
        let efetivo = escopo;
        if (typeof args.carteira === 'string' && args.carteira.trim()) {
          const nomes = escopo.carteiras.filter((c) => normalizar(c.name) === normalizar(String(args.carteira)));
          if (nomes.length !== 1) return 'Não consegui identificar uma única carteira com esse nome. Esclareça a carteira; não executei a operação.';
          efetivo = { ...escopo, id: nomes[0].id };
        }
        escoposUsados.add(efetivo.id);
        const memoriaEfetiva = memoriaDaCarteira(supabase, efetivo);
        // Escrita precisa ver os cartões do usuário para validar uma escolha
        // explícita incompatível; as ferramentas de consulta recebem só o recorte.
        const banco = nome === 'criarLancamento' ? memoriaEfetiva : bancoDaCarteira(memoriaEfetiva, userId, efetivo);
        const resultado = await executarFerramenta(nome, args, banco, {
          id: userId, user_metadata: userData?.user?.user_metadata ?? null,
        }, efetivo);
        return efetivo.id === 'total' ? resultado : 'Carteira: ' + efetivo.carteiras.find((c) => c.id === efetivo.id)?.name + '. ' + resultado;

      },
    });
    const respostaBase = respostaFinalSegura(conversa.resposta, conversa.registros);
    if (!escoposUsados.size) escoposUsados.add(escopo.id);
    const nomesEscopo = [...escoposUsados].filter((id) => id !== 'total').map((id) => escopo.carteiras.find((c) => c.id === id)?.name).filter(Boolean);
    const respostaFinal = nomesEscopo.length ? 'Carteira: ' + nomesEscopo.join(', ') + '. ' + respostaBase : respostaBase;
    /* Lançamento que esperava resposta e saiu de cena ganha recibo na tela e no
       histórico. Fica fora de `respostaFinal`, que alimenta o aprendizado:
       o recibo cita um valor que nenhuma consulta deste turno produziu. */
    const descarte = lancamentoPendenteDescartado(mensagem, body.historico, conversa.registros);
    const respostaVisivel = descarte ? descarte + ' ' + respostaFinal : respostaFinal;
    const consultas = conversa.registros.filter((r) => r.consulta && r.ok);
    const ferramentaUsada = consultas.at(-1)?.nome ?? conversa.registros.at(-1)?.nome ?? null;

    // Exemplos automáticos são evidência de execução, não confirmação de intenção.
    // Nunca aprendemos números, resultados antigos ou consultas incompletas.
    const escopoUniforme = [...escoposUsados].every((id) => id === escopo.id);
    const elegivel = escopoUniforme && exemploElegivel(respostaFinal, conversa.registros) && !conversa.recuperado;
    const plano = consultas.map(({ nome, args }) => ({ nome, args }));
    // Perguntas curtas não podem virar exemplos soltos com filtros de outra conversa.
    const chaveExemplo = contexto ? JSON.stringify({
      historico: body.historico.filter((m) => m.papel === 'usuario').slice(-3).map((m) => m.texto),
      pergunta: mensagem,
    }) : mensagem;
    if (elegivel) {
      await gravarMemoria(bancoMemoria, userId, 'exemplo', chaveExemplo, JSON.stringify({
        versao: 2, validacao: 'execucao_verificada', plano,
      }));
    }
    if (consultas.length && elegivel) {
      await gravarMemoria(bancoMemoria, userId, 'fato', '__conversa', JSON.stringify({
        versao: 2, pergunta: mensagem, chaveExemplo, resposta: respostaVisivel, plano,
        atualizado: Date.now(),
        historico: [...body.historico, { papel: 'usuario', texto: mensagem }, { papel: 'assistente', texto: respostaVisivel }].slice(-20),
      }));
    }

    /* ── Salvar pergunta e resposta no histórico ──────────────────────── */
    /* Timestamps explícitos e distintos: `default now()` devolve o mesmo
       instante para a transação inteira, então as duas linhas nasciam
       empatadas e a ordenação do histórico virava não-determinística —
       resposta acima da pergunta, e par cortado pela metade na fronteira do
       `limit` (ver comentário em lib/assistente.ts). O milissegundo de
       diferença é o que torna a ordem um fato gravado, não um desempate. */
    await gravarMemoria(bancoMemoria, userId, 'fato', '__historico', JSON.stringify({
      versao: 2, pergunta: mensagem, resposta: respostaVisivel, atualizado: escopoUniforme ? Date.now() : 0,
      historico: [...body.historico, { papel: 'usuario', texto: mensagem }, { papel: 'assistente', texto: respostaVisivel }].slice(-20),
    }));

    const instante = Date.now();
    const inserts = [
      { user_id: userId, papel: 'usuario', texto: mensagem, criado_em: new Date(instante).toISOString() },
      { user_id: userId, papel: 'assistente', texto: respostaVisivel, ferramenta_usada: ferramentaUsada, criado_em: new Date(instante + 1).toISOString() },
    ];
    const { error: insertError } = await supabase.from('assistant_messages').insert(inserts);
    if (insertError) {
      // Não falha a resposta por causa de erro no histórico — o importante é
      // que a resposta já foi gerada. Loga e segue.
      console.error('[assistente-financeiro] erro ao salvar histórico:', insertError);
    }

    /* ── Resposta ─────────────────────────────────────────────────────── */
    console.log('[assistente-financeiro]', {
      ferramenta: ferramentaUsada,
      perguntaLen: mensagem.length,
      respostaLen: respostaVisivel.length,
      rodadasFerramentas: conversa.registros.length,
      recuperado: conversa.recuperado,
      exemploElegivel: elegivel,
    });

    return new Response(
      JSON.stringify({ status: 'ok', resposta: respostaVisivel, ferramenta: ferramentaUsada }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    console.error('[assistente-financeiro] erro:', err);
    return erro('erro_interno', 500, 'Algo deu errado do meu lado. Tenta de novo.');
  }
});
