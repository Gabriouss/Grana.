// Módulo de dados do assistente Granabô.
//
// Duas operações: buscar histórico (assistant_messages) e enviar uma pergunta
// (chama a Edge Function `assistente-financeiro`). A tela de chat consome
// estas funções; nenhum outro arquivo do app precisa saber que por trás tem
// Groq, tool calling ou tabela nova.

import { MODO_TESTE } from './modo-teste';
import { respostaDoTeste } from './assistente-teste';
import { supabase } from './supabase';

/* ── Prazo da conversa ────────────────────────────────────────────────────
   Decisão do autor em 15/10/2026: a conversa com o Granabô não fica para
   sempre na tela. Passadas 12 horas, a mensagem some do Granachat, porque
   saldo e "Livre para gastar" citados numa resposta antiga viram informação
   desatualizada. O autor citou de 5 a 12 horas e pode ajustar: é só mudar
   esta constante.

   É um corte do LADO DO APP. O banco guarda tudo como antes (decisão do autor:
   "banco fica como está, só o front limpo"); nada aqui apaga linha. O mesmo
   filtro vale para o que é exibido E para o histórico enviado ao Granabô, para
   a resposta nova não se apoiar em conversa que a pessoa já não vê. */
export const PRAZO_CONVERSA_MS = 12 * 60 * 60 * 1000;

/** Verdadeiro se a mensagem ainda está dentro do prazo de 12 h. Data ilegível
    conta como vencida: melhor sumir do que mostrar o que não se sabe datar. */
export function dentroDoPrazo(criadoEm: string, agora: number = Date.now()): boolean {
  const quando = Date.parse(criadoEm);
  return Number.isFinite(quando) && agora - quando <= PRAZO_CONVERSA_MS;
}

/* ── Tipos ────────────────────────────────────────────────────────────────── */

export type PapelMensagem = 'usuario' | 'assistente';

export type MensagemAssistente = {
  id: string;
  papel: PapelMensagem;
  texto: string;
  ferramenta_usada: string | null;
  criado_em: string;
};

/** Estado de uma mensagem enquanto está sendo enviada/recebida. */
export type MensagemLocal = {
  /** ID local temporário (gerado no cliente). */
  id: string;
  papel: PapelMensagem;
  texto: string;
  ferramenta_usada: string | null;
  criado_em: string;
  /** true enquanto a resposta do Granabô não chegou. */
  carregando?: boolean;
  /** A consulta passou do tempo normal, mas continua em andamento. */
  demorando?: boolean;
  /** Mensagem de erro se a chamada falhou. */
  erro?: string;
};

/* ── Buscar histórico ─────────────────────────────────────────────────────── */

/* O chat usa Text puro: a resposta do assistente traz **negrito** em markdown,
   que apareceria com os asteriscos literais. Tira pares fechados de ** e de *
   (negrito, itálico), títulos `#` e crases; item de lista (`*`, `-`, ou travessão
   que o modelo usa como marcador) vira "•". Um * solto
   ou de multiplicação ("R$ 20 * 2", "20*2 + 10*3") fica: o par só vale se
   nenhum asterisco encosta em letra ou número por fora. Por último, o R$ que o
   modelo escreve com espaço (simples ou inquebrável) cola no número, como no
   resto do app; depois do negrito, para valer também em "R$ **500**". */
export function textoDoAssistente(texto: string): string {
  return texto
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<![\w*])\*(?![\s*])([^*\n]+?)(?<![\s*])\*(?!\w)/g, '$1')
    .replace(/^\s*[*\-—–]\s+/gm, '• ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/`+/g, '')
    .replace(/R\$[ \u00a0]+(?=\d)/g, 'R$$');
}

/**
 * Busca as últimas mensagens do histórico do assistente. Ordena do mais
 * antigo para o mais recente (a FlatList invertida cuida de exibir na ordem
 * certa de chat). `limit` é 50 por padrão — suficiente para scroll sem ser
 * pesado.
 *
 * Se a leitura falhar, LANÇA `historico_indisponivel`: devolver `[]` aqui faria
 * a tela de chat esvaziar a conversa que já mostra. Único chamador:
 * `components/Granachat.tsx`.
 */
export async function fetchMensagens(limit = 50): Promise<MensagemAssistente[]> {
  // Teste da landing: sem servidor, a conversa começa vazia (lib/assistente-teste.ts).
  if (MODO_TESTE) return [];
  /* `papel` é desempate obrigatório, não refinamento: até 07/09/2026 a Edge
     Function gravava pergunta e resposta numa única instrução, e `now()` no
     Postgres devolve o MESMO instante para a transação inteira — as duas
     linhas nasciam com `criado_em` idêntico ao microssegundo (medido: 100
     linhas para 50 instantes distintos). Ordenar só por `criado_em` com
     `limit` é não-determinístico quando há empate: a resposta aparecia acima
     da pergunta, e um par cortado na fronteira do limite voltava pela metade,
     ora um membro ora outro — as "mensagens que somem" relatadas pelo autor.
     Como 'assistente' < 'usuario', o desempate ascendente coloca a resposta
     antes na ordem decrescente e, depois do `reverse()`, a pergunta vem
     primeiro. Vale também para as linhas antigas, que continuam empatadas. */
  const agora = Date.now();
  const { data, error } = await supabase
    .from('assistant_messages')
    .select('id, papel, texto, ferramenta_usada, criado_em')
    .gte('criado_em', new Date(agora - PRAZO_CONVERSA_MS).toISOString())
    .order('criado_em', { ascending: false })
    .order('papel', { ascending: true })
    .limit(limit);

  if (error) {
    /* Falha NÃO vira lista vazia: `[]` é "a conversa está vazia", e a tela
       trocaria o que já mostra por nada (V20, 16/10/2026). O erro sobe para
       quem chama decidir o que preservar. O log leva só código e mensagem do
       erro de transporte, nunca texto de conversa. */
    console.error('[assistente] erro ao buscar mensagens:', { codigo: error.code, mensagem: error.message });
    throw Object.assign(new Error('historico_indisponivel'), { cause: error });
  }

  // A query vem desc (mais recente primeiro) para o limit pegar as últimas.
  // Revertemos para asc para a exibição na tela.
  return ((data ?? []).reverse() as MensagemAssistente[])
    .filter((m) => dentroDoPrazo(m.criado_em, agora))
    .map((m) =>
    m.papel === 'assistente' ? { ...m, texto: textoDoAssistente(m.texto) } : m
  );
}

/* ── Enviar pergunta ──────────────────────────────────────────────────────── */

export type RespostaAssistente = {
  resposta: string;
  ferramenta: string | null;
};

/** Um único orçamento inclui sessão, cabeçalhos e leitura do corpo. */
export const PRAZO_PERGUNTA_MS = 35_000;
export const AVISO_RESPOSTA_INCERTA = 'Não foi possível confirmar a resposta. O pedido pode ter sido recebido. Confira seus lançamentos antes de enviar novamente.';

/**
 * Envia a pergunta do usuário para a Edge Function e devolve a resposta.
 * Inclui as últimas mensagens como histórico para contexto da conversa.
 * Os três argumentos originais continuam válidos; o chat também fixa o dono
 * conhecido antes de esperar a sessão, sem incluir esse dado no payload.
 *
 * `carteiraId` é a carteira ativa no momento do envio e vai como `carteira_id`.
 * Total (null, ausente ou 'total') não manda o campo: o corpo fica igual ao de
 * antes. As carteiras do modo de exemplo não têm UUID e também ficam de fora,
 * porque não existem no servidor.
 */
export async function enviarPergunta(
  mensagem: string,
  historico: { papel: string; texto: string }[] = [],
  signal?: AbortSignal,
  donoEsperado?: string | null,
  carteiraId?: string | null,
): Promise<RespostaAssistente> {
  const fim = Date.now() + PRAZO_PERGUNTA_MS;
  const controle = new AbortController();
  let enviou = false;
  let origem = donoEsperado;
  let falhaInterrupcao: Error | undefined;
  let rejeitar!: (erro: Error) => void;
  let inscricao: { unsubscribe: () => void } | undefined;
  let atrasoTeste: ReturnType<typeof setTimeout> | undefined;
  const interrompida = new Promise<never>((_, reject) => { rejeitar = reject; });
  // O cancelamento pode chegar antes da primeira espera (signal já abortado).
  interrompida.catch(() => {});
  const interromper = (motivo: 'cancelada' | 'prazo' | 'conta') => {
    if (falhaInterrupcao) return;
    const texto = enviou ? AVISO_RESPOSTA_INCERTA
      : motivo === 'conta' ? 'A conta mudou. A consulta não foi enviada.'
      : motivo === 'prazo' ? 'A consulta demorou demais e não foi enviada.'
      : 'Consulta cancelada antes do envio.';
    falhaInterrupcao = Object.assign(new Error(texto), {
      name: motivo === 'prazo' ? 'TimeoutError' : 'AbortError',
      codigo: `chat_${motivo}`, resultadoRemotoIncerto: enviou,
    });
    controle.abort();
    rejeitar(falhaInterrupcao);
  };
  const verificar = () => {
    if (signal?.aborted) interromper('cancelada');
    if (Date.now() >= fim) interromper('prazo');
    if (falhaInterrupcao) throw falhaInterrupcao;
  };
  const aguardar = async <T,>(operacao: () => PromiseLike<T> | T): Promise<T> => {
    verificar();
    const valor = await Promise.race([
      Promise.resolve().then(() => { verificar(); return operacao(); }), interrompida,
    ]);
    verificar();
    return valor;
  };
  const cancelar = () => interromper('cancelada');
  const prazo = setTimeout(() => interromper('prazo'), Math.max(0, fim - Date.now()));
  signal?.addEventListener('abort', cancelar, { once: true });
  try {
    verificar();
    if (MODO_TESTE) {
      await aguardar(() => new Promise<void>(resolve => { atrasoTeste = setTimeout(resolve, 600); }));
      return { resposta: respostaDoTeste(mensagem), ferramenta: null };
    }
    // O evento do SDK invalida o ciclo antes da próxima renderização React.
    inscricao = supabase.auth.onAuthStateChange((evento, sessao) => {
      if (evento === 'SIGNED_OUT' ||
          (origem !== undefined && sessao?.user?.id !== origem) ||
          (origem === undefined && evento === 'SIGNED_IN')) interromper('conta');
    }).data.subscription;
    const { data: { session } } = await aguardar(() => supabase.auth.getSession());
    if (!session?.access_token) throw new Error('Usuário não autenticado');
    if (donoEsperado !== undefined && (!donoEsperado || session.user?.id !== donoEsperado)) {
      interromper('conta');
      verificar();
    }
    origem = session.user?.id;
    const token = session.access_token;
    const url = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/assistente-financeiro`;
    const res = await aguardar(() => {
      enviou = true;
      return fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mensagem, historico,
          ...(carteiraId && UUID.test(carteiraId) ? { carteira_id: carteiraId } : {}),
        }), signal: controle.signal,
      });
    });
    // Também protegido quando o fetch já entregou os cabeçalhos e o corpo trava.
    /* Recusa com corpo que não é JSON (página de erro do servidor) continua
       sendo recusa: quem decide é o status. Só o 200 ilegível fica incerto. */
    const body = await aguardar(() => res.ok ? res.json() : res.json().catch(() => null));
    if (!res.ok) {
      throw Object.assign(new Error(body?.mensagem ?? (res.status === 429
        ? 'Muitas perguntas seguidas. Espera um minutinho.'
        : 'Não consegui pensar nisso agora. Tenta de novo.')), {
        codigo: 'chat_http', resultadoRemotoIncerto: res.status >= 500,
      });
    }
    return { resposta: textoDoAssistente(body.resposta ?? 'Desculpa, não entendi.'), ferramenta: body.ferramenta ?? null };
  } catch (erro) {
    console.warn('[assistente] consulta interrompida', {
      codigo: falhaInterrupcao ? 'interrupcao' : 'falha', envioIniciado: enviou,
    });
    if (falhaInterrupcao) throw falhaInterrupcao;
    if (enviou && (erro as { codigo?: string })?.codigo !== 'chat_http') {
      throw Object.assign(new Error(AVISO_RESPOSTA_INCERTA), { resultadoRemotoIncerto: true });
    }
    throw erro;
  } finally {
    clearTimeout(prazo);
    clearTimeout(atrasoTeste);
    signal?.removeEventListener('abort', cancelar);
    try { inscricao?.unsubscribe(); }
    catch { console.warn('[assistente] falha ao encerrar observação da sessão'); }
  }
}

/* ── Denunciar resposta ───────────────────────────────────────────────────── */

export type MotivoDenuncia = 'incorreta' | 'improprio' | 'dado_indevido' | 'outro';

export const MOTIVOS_DENUNCIA: { valor: MotivoDenuncia; rotulo: string }[] = [
  { valor: 'incorreta', rotulo: 'Incorreta ou enganosa' },
  { valor: 'improprio', rotulo: 'Ofensiva ou imprópria' },
  { valor: 'dado_indevido', rotulo: 'Mostrou um dado que não devia' },
  { valor: 'outro', rotulo: 'Outro motivo' },
];

export const LIMITE_COMENTARIO_DENUNCIA = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Registra a denúncia de uma resposta do Granabô (política da Play para IA).
 * Grava só id da mensagem (quando for do banco), motivo, comentário e o texto
 * da resposta. LANÇA `denuncia_nao_enviada` se falhar: a tela mostra o recibo e
 * deixa tentar de novo, nunca engole o erro.
 */
export async function denunciarResposta(
  mensagem: { id: string; texto: string },
  motivo: MotivoDenuncia,
  comentario: string = '',
): Promise<void> {
  const comentarioLimpo = comentario.trim().slice(0, LIMITE_COMENTARIO_DENUNCIA);
  const texto = mensagem.texto.trim();
  if (!texto) throw new Error('denuncia_sem_texto');
  // Teste da landing: sem servidor, nada a gravar.
  if (MODO_TESTE) return;
  const { error } = await supabase.from('assistant_reports').insert({
    mensagem_id: UUID.test(mensagem.id) ? mensagem.id : null,
    motivo,
    comentario: comentarioLimpo || null,
    texto_resposta: texto.slice(0, 8000),
  });
  if (error) {
    console.error('[assistente] erro ao enviar denúncia:', { codigo: error.code, mensagem: error.message });
    throw Object.assign(new Error('denuncia_nao_enviada'), { cause: error });
  }
}
