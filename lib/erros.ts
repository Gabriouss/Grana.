import { isLikelyNetworkError } from './offline-cache';

/**
 * Traduz falha de rede pra uma mensagem que a pessoa entende, em vez do
 * "TypeError: Failed to fetch" / "Network request failed" que o fetch
 * devolve cru quando o aparelho está offline ou a conexão cai no meio da
 * requisição pro Supabase — o caso mais comum e menos "culpa do usuário"
 * de erro que este app enfrenta, e o que menos faz sentido mostrar cru.
 *
 * A detecção reaproveita `isLikelyNetworkError` (já usada em
 * `lib/offline-cache.ts`) em vez de reimplementar um terceiro critério —
 * `lib/auth-errors.ts` já tinha o seu próprio, um pouco mais estreito. Três
 * heurísticas diferentes pro mesmo tipo de erro classificavam a mesma falha
 * de jeitos diferentes dependendo de qual delas era chamada.
 *
 * Erros que não são de rede passam batidos: a mensagem do Supabase, mesmo
 * técnica, ainda diz mais que trocar por um genérico "algo deu errado" sem
 * ter evidência de que o texto trocado seria melhor.
 */
/* Teto de tamanho da mensagem que pode chegar à tela.
 *
 * Em 11/09/2026 a tela Início apareceu num aparelho despejando a LISTA
 * INTEIRA de lançamentos — ids, user_id, valores e datas — dentro da faixa
 * de erro, cobrindo o app. A causa foi uma biblioteca que devolveu o payload
 * dentro de `error.message`, e o nosso código repassou cru.
 *
 * Repassar mensagem técnica CURTA continua valendo: "duplicate key value
 * violates unique constraint" diz mais que um genérico. O que não pode é a
 * tela virar terminal. Acima deste teto, ou com cara de dado serializado, a
 * pessoa lê a frase de apoio e o detalhe vai para o log. */
const TETO_MENSAGEM = 180;

function pareceDespejoDeDados(texto: string): boolean {
  if (texto.length > TETO_MENSAGEM) return true;
  // JSON ou array de objetos: não é frase para alguém ler.
  return /[{}\[\]]/.test(texto) && /"[a-z_]+"\s*:/i.test(texto);
}

/* O erro do Supabase (PostgREST) chega como OBJETO puro, `{message, details,
 * hint, code}`, e não como instância de `Error`. `String(objeto)` dava
 * "[object Object]", e era isso que a pessoa lia ao falhar o envio de
 * feedback (auditoria web da M2, 23/09/2026). Todo `if (error) throw error`
 * do projeto passa por aqui, então a leitura do `message` vale para todos. */
function textoDoErro(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e == null) return '';
  if (typeof e === 'object') {
    const message = (e as { message?: unknown }).message;
    if (typeof message === 'string') return message;
    // Objeto sem frase: nada a mostrar, mas a falha deixa recibo.
    console.error('[erro] objeto de erro sem message', e);
    return '';
  }
  return String(e);
}

/* O banco recusa nome acima do teto com o nome cru da constraint
   ("wallets_name_len"), que a pessoa não entende. Os campos já cortam no
   digitar (LIMITS), então isto só aparece para quem chega por outro caminho
   (build antiga, importação). Os números espelham supabase/schema.sql. */
const NOMES_LONGOS: Record<string, string> = {
  wallets_name_len: 'O nome da carteira aceita até 60 caracteres.',
  credit_cards_name_len: 'O nome do cartão aceita até 100 caracteres.',
  categories_name_len: 'O nome da categoria aceita até 60 caracteres.',
  goals_title_len: 'O nome da meta aceita até 100 caracteres.',
};

export function mensagemErro(e: unknown, apoio = 'Tente novamente.'): string {
  if (isLikelyNetworkError(e)) {
    return 'Sem conexão com a internet. Verifique e tente de novo.';
  }
  /* `functions.invoke` que não chega à Edge Function devolve, em inglês,
     "Failed to send a request to the Edge Function". Em 24/10/2026 foi isso
     que a pessoa leu ao excluir a conta pelo site (a função não respondia ao
     preflight do navegador). Não entra em `isLikelyNetworkError` porque a
     fila offline usa aquele critério para guardar e tentar depois. */
  if ((e as { name?: unknown } | null)?.name === 'FunctionsFetchError') {
    return 'Não foi possível falar com o servidor. Verifique a internet e tente de novo.';
  }
  /* A função respondeu recusando: o SDK só diz, em inglês, "Edge Function
     returned a non-2xx status code". A frase de apoio da tela diz mais. */
  if (['FunctionsHttpError', 'FunctionsRelayError'].includes(String((e as { name?: unknown } | null)?.name))) {
    console.error('[erro] a função do servidor recusou o pedido', (e as { context?: { status?: number } }).context?.status);
    return apoio;
  }
  const bruta = textoDoErro(e);
  for (const [constraint, frase] of Object.entries(NOMES_LONGOS)) {
    if (bruta.includes(constraint)) return frase;
  }
  if (pareceDespejoDeDados(bruta)) {
    /* Recibo no log, nunca na tela: sem isto a falha vira silêncio, que a
       regra 9 do AGENTS.md trata como o pior desfecho. Truncado porque o
       objetivo é identificar a origem, não repetir o payload inteiro. */
    console.error('[erro] mensagem longa demais para a tela', {
      tamanho: bruta.length,
      inicio: bruta.slice(0, 300),
    });
    return apoio;
  }
  return bruta || apoio;
}
