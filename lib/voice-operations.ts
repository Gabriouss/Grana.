import { supabase } from './supabase';
import { idDoUsuarioLocal } from './sessao-offline';
import { notificarDadosDosWidgetsAlterados } from './widgets-home-events';
import { lancamentoGravado } from './cache-de-tela';
import { ITENS_POR_RODADA, ehErroPermanente } from './fila-pendente';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ControleRetomadaVoz } from './voz-retomada';

const enviosEmCurso = new Set<string>();

export const chaveDaIntencaoVoz = (dono: string, requestId: string) => `grana:voz:operacao:${dono}:${requestId}`;

type IntencaoVoz = {
  requestId: string;
  source: 'app' | 'widget';
  payload: PayloadOperacaoVoz;
  transcricao?: string;
  tituloRevisao?: string;
  criadoEm?: string;
};

/** Erros lançados antes de a chamada financeira começar: nada pode ter chegado ao servidor. */
const errosAntesDoEnvio = new WeakSet<object>();
function antesDoEnvio(erro: unknown): unknown {
  if (erro && typeof erro === 'object') errosAntesDoEnvio.add(erro);
  return erro;
}
export function falhouAntesDoEnvioVoz(erro: unknown): boolean {
  return erro instanceof IntencaoVozNaoGuardada || (!!erro && typeof erro === 'object' && errosAntesDoEnvio.has(erro));
}

/** Não existe intenção durável e nenhuma chamada financeira foi iniciada. */
export class IntencaoVozNaoGuardada extends Error {
  constructor() { super('Não consegui guardar a intenção de lançamento neste aparelho.'); }
}

type BaseFinanceira = {
  description: string;
  amount: number;
  category: string;
  color: string;
  recurring?: boolean;
  wallet_id: string;
};

export type FaturaPagaPorVoz = { year: number; month: number; balance: number };

export type PayloadOperacaoVoz =
  | (BaseFinanceira & {
      kind: 'invoice_payment';
      card_id: string;
      occurred_on: string;
      year?: number;
      month?: number;
    })
  | (BaseFinanceira & {
      kind: 'bill';
      due_date: string;
    })
  | (BaseFinanceira & {
      kind: 'transaction';
      type: 'in' | 'out';
      occurred_on: string;
      payment_method?: string | null;
      card_id?: string | null;
    })
  | (BaseFinanceira & {
      kind: 'installment';
      type: 'out';
      occurred_on: string;
      installments: number;
      payment_method: 'credit';
      card_id: string;
    });

export type ResultadoOperacaoVoz = {
  status: 'committed' | 'undone' | 'pending';
  operationId: string;
  kind: PayloadOperacaoVoz['kind'];
  ids: string[];
  /** Nada foi gravado agora: a fala já tinha uma operação (replay do
      servidor, ou 22023). Nunca o recibo de lançamento novo (regra 13). */
  replayed: boolean;
  /** O servidor recusou com 22023: este `request_id` já tem uma operação com
      OUTRO conteúdo, e ele não diz se ela está ativa ou foi desfeita. O
      recibo não pode afirmar nenhum dos dois (achado C3 do Lynx, 30/09/2026). */
  conflito?: boolean;
  fatura?: FaturaPagaPorVoz;
};

/**
 * O que a pessoa fica sabendo depois de uma gravação por voz. Uma decisão só,
 * lida pelas três telas de revisão e pela tarefa da voz (regra 13; achado B1
 * do Lynx, 29/09/2026, em que as telas olhavam só `replayed`):
 *   - 'pendente': guardado no aparelho, sobe quando houver rede;
 *   - 'desfeita': o servidor já tinha esta operação e ela foi desfeita pelo
 *     "Desfazer". Nada existe e nada foi gravado: recibo "Fala já desfeita"
 *     (achado C2 do Lynx, 30/09/2026: o silêncio era indistinguível de "nada
 *     aconteceu"). Dizer "Fala já lançada" aqui seria falso;
 *   - 'ja_lancada': o servidor confirma que a operação existe (replay):
 *     recibo "Fala já lançada", nunca o de lançamento novo;
 *   - 'ja_usada': 22023, a fala já teve uma operação com outro conteúdo, que
 *     pode ter sido desfeita depois: recibo "Fala já usada", que não afirma
 *     nenhum dos dois (achado C3 do Lynx, 30/09/2026);
 *   - 'nova': lançamento novo.
 */
export type DesfechoOperacaoVoz = 'nova' | 'pendente' | 'desfeita' | 'ja_lancada' | 'ja_usada';

export function desfechoDaOperacaoVoz(resultado: Pick<ResultadoOperacaoVoz, 'status' | 'replayed' | 'conflito'>): DesfechoOperacaoVoz {
  if (resultado.status === 'pending') return 'pendente';
  if (resultado.status === 'undone') return 'desfeita';
  if (resultado.conflito) return 'ja_usada';
  return resultado.replayed ? 'ja_lancada' : 'nova';
}

/** O 22023 visto como resultado: nada gravado agora, e a operação existente
    pode estar ativa ou desfeita. A revisão (em `registrarOperacaoVoz`) e o
    `catch` da tarefa da voz partem daqui, para as duas entradas dizerem a
    mesma coisa. */
const RESULTADO_DO_CONFLITO = { status: 'committed', replayed: true, conflito: true } as const;

/** O desfecho de um ERRO da gravação por voz, ou `null` se o erro não for um
    desfecho (é falha de verdade, e segue o caminho de falha de quem chamou). */
export function desfechoDoErroVoz(erro: unknown): DesfechoOperacaoVoz | null {
  return ehOperacaoJaRegistrada(erro) ? desfechoDaOperacaoVoz(RESULTADO_DO_CONFLITO) : null;
}

/**
 * Recusa do servidor para crédito sem cartão (contrato do Harbor, 23/09/2026:
 * `registrar_operacao_voz` levanta 23514 com hint `cartao_obrigatorio`).
 * O cliente já não manda crédito sem cartão; isto é a rede de proteção. A
 * fala vai para REVISÃO, onde a pessoa escolhe o cartão e o reenvio sai com
 * outro request_id (o payload muda, e o id antigo seria um replay).
 */
/**
 * O servidor já tem uma operação com este `request_id` e outro conteúdo
 * (`registrar_operacao_voz` levanta 22023). Acontece quando a fala guardada
 * já foi lançada pela revisão, que grava com o id da própria fala, e depois
 * volta pelo "Tentar de novo" com outra interpretação: não é recusa do
 * lançamento, é a prova de que ele já existe.
 */
export function ehOperacaoJaRegistrada(erro: unknown): boolean {
  const e = erro as { code?: unknown; message?: unknown } | null;
  return String(e?.code ?? '') === '22023' && /request_id ja pertence a outra operacao/i.test(String(e?.message ?? ''));
}

export function ehRecusaCartaoObrigatorio(erro: unknown): boolean {
  const e = erro as { code?: unknown; hint?: unknown } | null;
  return String(e?.code ?? '') === '23514' && e?.hint === 'cartao_obrigatorio';
}

export async function listarOperacoesVozLocais(): Promise<{ requestId: string; payload: PayloadOperacaoVoz }[]> {
  const userId = await idDoUsuarioLocal();
  if (!userId) return [];
  const prefixo = `grana:voz:operacao:${userId}:`;
  const chaves = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefixo));
  const itens = await AsyncStorage.multiGet(chaves);
  return itens.filter(([, raw]) => !!raw).map(([, raw]) => JSON.parse(raw!));
}

function textoObrigatorio(valor: unknown, campo: string): string {
  if (typeof valor !== 'string' || !valor) throw new Error(`Resposta invalida: ${campo}`);
  return valor;
}

/**
 * Persiste a fala e o recibo na mesma transacao do banco. Repetir requestId
 * devolve o primeiro resultado; inclusive depois de desfazer, quando o
 * tombstone `undone` impede a fala antiga de reaparecer.
 */
/**
 * `falaGuardada`: o `requestId` da fala da fila de áudios que esta operação
 * REVISA (o "Revisar" do aviso de fala guardada). Achado do Watchtower de
 * 27/09/2026: salvar pela revisão deixava a fala na fila, e "Tentar de novo"
 * depois gravava de novo. Duas travas:
 *   1. a revisão grava com o id DA FALA, e não com o da tela. Se a limpeza
 *      local falhar e a fala voltar depois de reabrir o app, o "Tentar de
 *      novo" usa o mesmo id: o servidor devolve a operação que já existe
 *      (mesmo conteúdo) ou recusa com 22023 (`ehOperacaoJaRegistrada`), e
 *      nunca cria a segunda. Vale sem depender de nada gravado no aparelho;
 *   2. a fala sai da fila, com o áudio, só DEPOIS de o lançamento estar
 *      gravado ou guardado na fila de operações; se a gravação falhar, a
 *      fala continua lá.
 */
export async function registrarOperacaoVoz(
  requestId: string,
  source: 'app' | 'widget',
  payload: PayloadOperacaoVoz,
  transcricao?: string,
  falaGuardada?: string,
  donoEsperado?: string,
  controle?: ControleRetomadaVoz,
): Promise<ResultadoOperacaoVoz> {
  let resultado: ResultadoOperacaoVoz;
  try {
    controle?.conferir();
    resultado = await gravarOperacaoVoz(falaGuardada ?? requestId, source, payload, transcricao, donoEsperado, controle);
  } catch (erro) {
    /* Achado A1 do Lynx (29/09/2026): a fala revisada já tinha sido lançada
       por uma revisão anterior, voltou depois de reabrir o app, e esta
       revisão mudou o conteúdo. Nada é gravado agora, a fala sai da fila
       logo abaixo, e a tela mostra "Fala já usada" em vez de "Erro ao
       salvar". O 22023 não diz se a operação existente está ativa ou foi
       desfeita (C3): o recibo diz as duas possibilidades e pede para
       conferir antes de lançar de novo. Distinguir exigiria o servidor. */
    if (!falaGuardada || !ehOperacaoJaRegistrada(erro)) throw erro;
    // Erro virando desfecho deixa rastro (regra 9, achado B2).
    console.warn('[voz] 22023 na revisão: fala já usada', falaGuardada, (erro as { code?: unknown })?.code);
    resultado = { ...RESULTADO_DO_CONFLITO, operationId: falaGuardada, kind: payload.kind, ids: [] };
  }
  // As telas montadas (a aba Lançamentos) recarregam agora, não só no foco.
  controle?.conferir();
  if ((resultado.status === 'committed' && !resultado.replayed) || resultado.status === 'pending') lancamentoGravado();
  if (falaGuardada) {
    try {
      const { concluirVozRevisada } = await import('./widget-voz-pendentes');
      await concluirVozRevisada(falaGuardada);
    } catch (erro) {
      /* O lançamento já está salvo, e a fala já está marcada como concluída
         nesta execução (não é retomada). Mas a fila no disco pode não ter
         sido atualizada: a pessoa precisa saber, para descartar a fala se
         ela reaparecer depois de reabrir o app (regra 9). */
      console.error('[voz] fala revisada não saiu da fila', falaGuardada, erro);
      await avisarFalaNaoConcluida(falaGuardada);
    }
  }
  return resultado;
}

async function avisarFalaNaoConcluida(falaGuardada: string): Promise<void> {
  try {
    const dono = await idDoUsuarioLocal();
    if (!dono) return;
    const { guardarReciboDaFila } = await import('./voz-recibos-da-fila');
    await guardarReciboDaFila({
      id: falaGuardada, dono, tipo: 'aviso',
      titulo: 'Lançamento salvo',
      texto: 'A fala guardada que você revisou pode voltar a aparecer. Se aparecer, toque em "Descartar": ela já foi lançada.',
    });
  } catch (erro) {
    console.error('[voz] aviso da fala não concluída não foi guardado', falaGuardada, erro);
  }
}

async function gravarOperacaoVoz(
  requestId: string,
  source: 'app' | 'widget',
  payload: PayloadOperacaoVoz,
  transcricao?: string,
  donoEsperado?: string,
  controle?: ControleRetomadaVoz,
): Promise<ResultadoOperacaoVoz> {
  /* Pelo aparelho, e não pela rede. Este id só nomeia a chave local em que a
     fala fica guardada até o envio — e era aqui que a fila offline morria: com
     o token vencido, `getSession()` devolvia vazio e esta linha recusava
     GRAVAR o lançamento, exatamente na situação em que a fila existe para
     servir. O envio logo abaixo continua exigindo credencial válida. */
  /* Com prazo (07/10/2026): o dono vem do aparelho se o cliente estiver
     ocupado renovando o token. Sem isso a gravação esperava a renovação
     inteira antes mesmo de começar a contar os 15 s do envio. */
  let userId: string | null;
  let chave: string;
  try {
    userId = await idDoUsuarioLocal(PRAZO_DONO_MS);
    controle?.conferir();
    if (!userId) throw new Error('Entre na conta para salvar o lançamento.');
    if (donoEsperado && userId !== donoEsperado) throw new Error('A conta da fala mudou antes de guardar o lançamento.');
    chave = chaveDaIntencaoVoz(userId, requestId);
    if (enviosEmCurso.has(chave)) throw new Error('O lançamento por voz já está sendo enviado.');
  } catch (erro) {
    throw antesDoEnvio(erro);
  }
  enviosEmCurso.add(chave);
  try {
    return await guardarEEnviar(chave, userId, requestId, source, payload, transcricao, controle);
  } finally {
    enviosEmCurso.delete(chave);
  }
}

async function guardarEEnviar(
  chave: string, userId: string, requestId: string, source: 'app' | 'widget',
  payload: PayloadOperacaoVoz, transcricao?: string, controle?: ControleRetomadaVoz,
): Promise<ResultadoOperacaoVoz> {
  let existente: string | null | undefined;
  let operacao: IntencaoVoz;
  /* Até `enviarOperacaoVoz`, nenhuma falha pode ter chegado ao servidor (Lynx P3 nº2). */
  try {
    existente = await AsyncStorage.getItem(chave);
    controle?.conferir();
    // A data da fala acompanha os lançamentos pendentes na lista.
    operacao = existente
      ? JSON.parse(existente)
      : { requestId, source, payload, criadoEm: new Date().toISOString(), ...(transcricao ? { transcricao } : null) };
    // Persiste antes da rede. O payload original permanece igual em toda retomada.
    await AsyncStorage.setItem(chave, JSON.stringify(operacao));
  } catch (erro) {
    console.warn('[voz] falha ao preparar a intenção de lançamento');
    if (!existente && (await AsyncStorage.getItem(chave)) === null) throw new IntencaoVozNaoGuardada();
    throw antesDoEnvio(erro);
  }
  try {
    controle?.conferir();
  } catch (erro) {
    throw antesDoEnvio(erro);
  }
  notificarDadosDosWidgetsAlterados();
  // O watchdog existe antes da rede: morte do processo não perde a retomada.
  await programarOperacao(requestId, userId, 150_000);
  try {
    const resultado = await enviarOperacaoVoz(operacao.requestId, operacao.source, operacao.payload, userId, controle);
    controle?.conferir();
    await AsyncStorage.removeItem(chave);
    notificarDadosDosWidgetsAlterados();
    return resultado;
  } catch (erro) {
    controle?.conferir();
    const codigo = String((erro as { code?: string })?.code ?? '');
    // Recusa definitiva não pode reaparecer silenciosamente numa sincronização.
    /* Objeto ausente no servidor — PGRST202, PGRST205, 42883, 42P01 — NAO
       entra aqui, e a tentativa de incluí-lo em 11/09/2026 foi revertida.
       Esses códigos dizem que a migration não foi aplicada: problema de
       deploy, não recusa do lançamento. Descartar ali apagaria a fala da
       pessoa por um erro nosso, e contradiz o que `explicarFalhaDeEnvio`
       promete na tela: "Nada foi perdido". Eles seguem pendentes, com a
       mensagem dizendo que não se resolve sozinho. */
    if (/^(22|23|42501)/.test(codigo)) {
      await AsyncStorage.removeItem(chave);
      throw erro;
    }
    console.warn('[voz] operação permanece no aparelho para retomada', requestId, codigo || 'temporaria');
    await programarOperacao(requestId, userId);
    return { status: 'pending', operationId: requestId, kind: payload.kind, ids: [], replayed: false };
  }
}

/**
 * Traduz a falha de envio na frase que a pessoa lê.
 *
 * A distinção que importa é entre "espere" e "isto não vai se resolver
 * sozinho". Em 07/09/2026 a migration das operações de voz não estava
 * aplicada em produção: a RPC não existia, o PostgREST devolvia `PGRST202` a
 * cada tentativa, e como esse caso caía no texto genérico de "continua salvo
 * no aparelho", uma feature inteira fora do ar ficou dois dias parecendo
 * instabilidade de rede. Objeto ausente no servidor não é fila de espera — é
 * chamado para o suporte.
 */
function explicarFalhaDeEnvio(erro: unknown): string {
  if (ehRecusaCartaoObrigatorio(erro)) {
    return 'Um lançamento no crédito ficou sem cartão e não foi salvo. Abra a revisão para escolher o cartão.';
  }
  const codigo = String((erro as { code?: string })?.code ?? '');
  const texto = String((erro as { message?: string })?.message ?? erro);
  // PGRST202/PGRST205: função ou tabela fora do cache de esquema.
  // 42883/42P01: os equivalentes do próprio Postgres.
  if (/^(PGRST202|PGRST205|42883|42P01)/.test(codigo)) {
    return 'O serviço não reconhece o lançamento por voz. Nada foi perdido, mas isso não se resolve sozinho: avise o suporte.';
  }
  if (/^(42501|PGRST30)/.test(codigo)) {
    return 'Não foi possível autorizar o envio. Confira sua sessão e o acesso à conta.';
  }
  if (/network|failed to fetch|fetch failed|socket|dns/i.test(texto)) {
    return 'Sem conexão com o serviço. O lançamento continua salvo no aparelho.';
  }
  return 'O serviço não confirmou o lançamento. Ele continua salvo no aparelho.';
}

type ResumoSync = { sincronizadas: number; falhas: number; mensagem?: string; problemaServico?: boolean };
let sincronizacao: Promise<ResumoSync> | null = null;
export function sincronizarOperacoesVoz(): Promise<ResumoSync> {
  if (!sincronizacao) sincronizacao = executarSincronizacao().finally(() => { sincronizacao = null; });
  return sincronizacao;
}
type ConfirmarRetomada = (payload: PayloadOperacaoVoz, resultado: ResultadoOperacaoVoz) => Promise<void>;

/** Uma intenção por Worker, usando a mesma sincronização do app e seu limite. */
export async function retomarOperacaoVoz(requestId: string, userId: string, confirmar: ConfirmarRetomada, controle?: ControleRetomadaVoz, avisarProblema?: (mensagem: string) => Promise<void>): Promise<'ausente' | 'concluida' | 'tentar_novamente' | 'aguardar_usuario' | 'problema_servico'> {
  controle?.conferir();
  if ((await idDoUsuarioLocal(PRAZO_DONO_MS)) !== userId) return 'aguardar_usuario';
  controle?.conferir();
  const chave = chaveDaIntencaoVoz(userId, requestId);
  if (!(await AsyncStorage.getItem(chave))) return 'ausente';
  controle?.conferir();
  const resumo = await executarSincronizacao({ requestId, userId, confirmar, controle });
  controle?.conferir();
  if (resumo.problemaServico) {
    await avisarProblema?.(resumo.mensagem!);
    controle?.conferir();
    return 'problema_servico';
  }
  if (resumo.sincronizadas) return 'concluida';
  return (await AsyncStorage.getItem(chave)) ? 'tentar_novamente' : 'aguardar_usuario';
}

/**
 * Prazo de cada leitura ANTES do envio (item 30, achado S5 do Sentinel). A
 * sincronização em curso é entregue a todo disparo; uma leitura do aparelho
 * pendurada a prendia para sempre, sem recibo. Estourado, a passada termina
 * com falha e libera o trinco. O envio mora depois do `await` que lançou, então
 * a resposta tardia da leitura abandonada não envia nada.
 */
const PRAZO_ETAPA_SYNC_MS = 10_000;
class EtapaSemResposta extends Error {}
function etapa<T>(trabalho: Promise<T>, nome: string): Promise<T> {
  let corte: ReturnType<typeof setTimeout> | undefined;
  trabalho.catch(() => {});
  const estouro = new Promise<never>((_, rejeitar) => {
    corte = setTimeout(() => rejeitar(new EtapaSemResposta(`a etapa "${nome}" da sincronização de voz não respondeu no prazo`)), PRAZO_ETAPA_SYNC_MS);
  });
  return Promise.race([trabalho, estouro]).finally(() => clearTimeout(corte));
}

async function executarSincronizacao(alvo?: { requestId: string; userId: string; confirmar: ConfirmarRetomada; controle?: ControleRetomadaVoz }): Promise<ResumoSync> {
  let sincronizadas = 0;
  let falhas = 0;
  let mensagem: string | undefined;
  let problemaServico = false;
  const conferir = () => alvo?.controle?.conferir();
  try {
    conferir();
    const userId = await etapa(idDoUsuarioLocal(), 'dono');
    conferir();
    if (!userId) return { sincronizadas, falhas: 1 };
    if (alvo && alvo.userId !== userId) return { sincronizadas, falhas: 1 };
    /* No máximo `ITENS_POR_RODADA` por sincronização (parecer do Harbor,
       24/09/2026): o resto fica para a próxima. */
    const chaves = (await etapa(AsyncStorage.getAllKeys(), 'chaves'))
      .filter((key) => key.startsWith(`grana:voz:operacao:${userId}:`))
      .filter((key) => !alvo || key === `grana:voz:operacao:${userId}:${alvo.requestId}`)
      .slice(0, ITENS_POR_RODADA);
    conferir();
    for (const chave of chaves) {
      if (enviosEmCurso.has(chave)) continue;
      enviosEmCurso.add(chave);
      try {
        const raw = await etapa(AsyncStorage.getItem(chave), 'leitura');
        conferir();
        if (!raw) continue;
        let item: IntencaoVoz;
        try {
          item = JSON.parse(raw);
        } catch (erro) {
          // Item ilegível no aparelho: não impede os demais de serem tentados.
          console.error('[voz] item da fila ilegível', erro);
          falhas++;
          mensagem = explicarFalhaDeEnvio(erro);
          continue;
        }
        /* Guarda de troca de conta no meio da fila: se o dono mudou, para. Lê
           pelo aparelho para não confundir "trocou de conta" com "o token
           venceu e não há rede" — o segundo caso deve seguir tentando. */
        if ((await etapa(idDoUsuarioLocal(), 'dono do item')) !== userId) break;
        conferir();
        const caixa = await import('./avisos-banco/caixa-voz');
        const destino = { dono: userId, requestId: item.requestId };
        const escopo = caixa.escopoDaRevisaoVoz(userId, caixa.geracaoDaCaixa(userId), alvo?.controle);
        const guardaDoEnvio: ControleRetomadaVoz = {
          userId, signal: alvo?.controle?.signal ?? new AbortController().signal,
          fim: alvo?.controle?.fim ?? Infinity, conferir: escopo.conferir,
        };
        const aceitaEnvio = await etapa(caixa.aceitaReenvioDeOperacao(destino, escopo), 'estado da revisão');
        if (!aceitaEnvio) {
          await AsyncStorage.removeItem(chave);
          notificarDadosDosWidgetsAlterados();
          continue;
        }
        // A confirmação pode ter limpado uma intenção antiga enquanto a caixa era lida.
        if ((await etapa(AsyncStorage.getItem(chave), 'intenção vigente')) !== raw) continue;
        if (item.tituloRevisao) {
          await encaminharRecusaParaOSino(chave, item, item.tituloRevisao, destino, caixa, escopo);
          continue;
        }
        try {
          let resultado: ResultadoOperacaoVoz;
          try {
            resultado = await enviarOperacaoVoz(item.requestId, item.source, item.payload, userId, guardaDoEnvio);
          } catch (erro) {
            if (!ehOperacaoJaRegistrada(erro)) throw erro;
            resultado = { ...RESULTADO_DO_CONFLITO, kind: item.payload.kind, operationId: item.requestId, ids: [] };
          }
          await escopo.conferirDono();
          await caixa.concluirRevisaoDeOperacao(destino, resultado, escopo);
          if (alvo) await alvo.confirmar(item.payload, resultado);
          else {
            const { confirmarOperacaoVozSincronizada } = await import('./widget-voz-task');
            await confirmarOperacaoVozSincronizada(item.requestId, userId, item.payload, resultado, undefined, true);
          }
          conferir();
        } catch (erro) {
          conferir();
          console.error('[voz] sincronização não concluiu o envio ou recibo', item.requestId, erro);
          falhas++;
          mensagem = explicarFalhaDeEnvio(erro);
          if (alvo && /^(PGRST202|PGRST205|42883|42P01|42501|PGRST30)/.test(String((erro as { code?: unknown })?.code ?? ''))) {
            problemaServico = true;
            break; // Intenção preservada; o Worker publica diagnóstico, sem repetir o gasto.
          }
          if (!ehRecusaCartaoObrigatorio(erro) && !ehErroPermanente(erro)) {
            /* Temporário (rede, prazo, servidor): para aqui. Até 24/09/2026 a
               sincronização seguia pela fila inteira, e sem rede cada item virava
               um pedido; se o primeiro não saiu, os outros também não saem. */
            await programarOperacao(item.requestId, userId);
            break;
          }
          const titulo = ehRecusaCartaoObrigatorio(erro) ? 'Qual cartão?' : 'Não consegui salvar';
          // Uma recusa definitiva vira tarefa de publicar, mesmo após reinício.
          try {
            await AsyncStorage.setItem(chave, JSON.stringify({ ...item, tituloRevisao: titulo }));
          } catch {
            console.warn('[voz:sino] falha ao marcar a recusa na fila; tentando guardar na caixa');
          }
          await encaminharRecusaParaOSino(chave, item, titulo, destino, caixa, escopo);
          continue;
        }
        conferir();
        await AsyncStorage.removeItem(chave);
        notificarDadosDosWidgetsAlterados();
        sincronizadas++;
        if (!alvo) {
          try {
            const { reconciliarVozConcluida } = await import('./voz-retomada');
            if ((await idDoUsuarioLocal()) === userId) await reconciliarVozConcluida(item.requestId, userId);
          } catch (erro) {
            console.error('[voz] operação sincronizada; widget não foi reconciliado, Worker tentará novamente', item.requestId, erro);
          }
        }
      } finally {
        enviosEmCurso.delete(chave);
      }
    }
  } catch (erro) {
    if (!(erro instanceof EtapaSemResposta)) throw erro;
    console.error('[voz] sincronização de voz parou numa leitura do aparelho; a fila fica para a próxima', erro);
    falhas++;
    mensagem = explicarFalhaDeEnvio(erro);
  }
  return { sincronizadas, falhas, mensagem, ...(problemaServico ? { problemaServico } : null) };
}

async function encaminharRecusaParaOSino(
  chave: string,
  item: IntencaoVoz,
  titulo: string,
  destino: import('./avisos-banco/caixa-voz').DestinoRevisaoVoz,
  caixa: typeof import('./avisos-banco/caixa-voz'),
  escopo: ReturnType<typeof caixa.escopoDaRevisaoVoz>,
): Promise<void> {
  const { payload } = item;
  if (payload.kind === 'invoice_payment') {
    // A revisão genérica salvaria uma despesa. A fatura se confere em Crédito.
    const { reciboDaFilaNaTela } = await import('./voz-recibos-da-fila');
    await escopo.conferirDono();
    await reciboDaFilaNaTela(destino.dono, item.requestId).notificarFalha('fatura_conferir');
    const avisos = await import('./widget-voz-notificacoes');
    try {
      if (await avisos.podeNotificar()) {
        await escopo.conferirDono();
        await avisos.notificarFalha('fatura_conferir', item.requestId);
      }
    } catch {
      console.warn('[voz] aviso de fatura ficou nos recibos locais');
    }
    escopo.conferir();
    await AsyncStorage.removeItem(chave);
    notificarDadosDosWidgetsAlterados();
    return;
  }
  const credito = payload.kind === 'installment' || (payload.kind === 'transaction' && payload.payment_method === 'credit');
  /* Fila antiga sem transcrição: a revisão mostra a fala montada do payload, como antes de 50bf909e. */
  const transcricao = item.transcricao
    || `${payload.description} ${String(payload.amount).replace('.', ',')}${titulo === 'Qual cartão?' ? ' reais no crédito' : ''}`;
  let nova: boolean;
  try {
    nova = await caixa.publicarRevisaoDeOperacao({
      ...destino, origem: 'voz', fonte: item.source, quando: Date.now(), titulo, transcricao,
      rascunho: {
        modo: payload.kind === 'bill' ? 'boleto' : credito ? 'credito' : 'carteira',
        tipo: payload.kind === 'bill' ? 'out' : payload.type,
        descricao: payload.description, valor: payload.amount,
        categoria: { nome: payload.category, cor: payload.color },
        carteiraId: payload.wallet_id,
        cartaoId: titulo !== 'Qual cartão?' && 'card_id' in payload ? payload.card_id ?? undefined : undefined,
        data: 'occurred_on' in payload ? payload.occurred_on : undefined,
        vencimento: 'due_date' in payload ? payload.due_date : undefined,
        parcelas: payload.kind === 'installment' ? payload.installments : undefined,
        forma: 'payment_method' in payload ? payload.payment_method ?? undefined : undefined,
      },
    }, escopo);
  } catch {
    console.error('[voz:sino] não consegui guardar a revisão da operação; a intenção continua na fila');
    return;
  }
  /* A fila sincroniza fora da fala ao vivo: nenhuma janela do app está aberta, então avisa as duas origens. */
  if (nova) {
    try {
      const avisos = await import('./widget-voz-notificacoes');
      if (await avisos.podeNotificar()) {
        await escopo.conferirDono();
        await avisos.notificarConferenciaVoz(titulo, transcricao, destino, escopo.conferirDono);
      }
    } catch {
      console.warn('[voz:sino] a revisão da operação foi guardada e o aviso do Android falhou');
    }
  }
  escopo.conferir();
  await AsyncStorage.removeItem(chave);
  notificarDadosDosWidgetsAlterados();
}

/** Quanto a gravação espera o cliente dizer quem é o dono antes de ler o aparelho. */
const PRAZO_DONO_MS = 3_000;
/** Prazo do envio de uma operação de voz, de ponta a ponta. */
const PRAZO_ENVIO_MS = 15_000;

async function enviarOperacaoVoz(requestId: string, source: 'app' | 'widget', payload: PayloadOperacaoVoz, userId: string, execucao?: ControleRetomadaVoz): Promise<ResultadoOperacaoVoz> {
  execucao?.conferir();
  if ((await idDoUsuarioLocal(PRAZO_DONO_MS)) !== userId) throw new Error('A conta da fala mudou antes do envio.');
  execucao?.conferir();
  const { kind, ...dados } = payload;
  const controle = new AbortController();
  const prazo = setTimeout(() => controle.abort(), PRAZO_ENVIO_MS);
  const cancelar = () => controle.abort();
  execucao?.signal.addEventListener('abort', cancelar, { once: true });
  /* O prazo vale para o envio INTEIRO (07/10/2026). O `abortSignal` só
     alcança o `fetch`, e o cliente espera a renovação do token ANTES de
     chamá-lo: com a renovação pendurada, os "15 s" viravam uns 40. A corrida
     contra o próprio aborto encerra a espera no prazo. Se o pedido ainda
     chegar ao servidor depois, o mesmo requestId o torna idempotente: a
     operação fica pendente no aparelho e a próxima sincronização recebe o
     resultado já gravado, sem duplicar. */
  const estouro = new Promise<never>((_, rejeitar) => {
    controle.signal.addEventListener('abort', () => rejeitar(new Error('timeout ao sincronizar lançamento')), { once: true });
  });
  estouro.catch(() => {});
  try {
  // Supabase resolve o token quando o fetch começa. Fixar o token impede que
  // uma renovação atrasada envie uma intenção de A autenticada como B.
  const { data: credenciais, error: erroSessao } = await Promise.race([supabase.auth.getSession(), estouro]);
  let sessao = credenciais.session;
  if (!sessao) {
    const { lerSessaoDoDisco } = await import('./sessao-offline');
    sessao = await Promise.race([lerSessaoDoDisco(), estouro]);
  }
  if (!sessao && erroSessao) throw erroSessao;
  if (!sessao?.access_token || sessao.user.id !== userId || (await idDoUsuarioLocal(PRAZO_DONO_MS)) !== userId) {
    throw new Error('A sessão da conta da fala não está confirmada para envio.');
  }
  if (controle.signal.aborted) throw new Error('timeout ao sincronizar lançamento');
  execucao?.conferir();
  const envio = supabase.rpc(kind === 'invoice_payment' ? 'pagar_fatura_voz' : 'registrar_operacao_voz', {
    p_request_id: requestId,
    p_source: source,
    p_kind: kind,
    p_payload: dados,
  }).setHeader('Authorization', `Bearer ${sessao.access_token}`).abortSignal(controle.signal);
  const { data, error } = await Promise.race([envio, estouro]);
  execucao?.conferir();
  if (controle.signal.aborted) throw new Error('timeout ao sincronizar lançamento');
  if (error) throw error;

  const resposta = data as Record<string, unknown> | null;
  const status = resposta?.status;
  if (status !== 'committed' && status !== 'undone') {
    throw new Error('Resposta invalida ao registrar operacao de voz');
  }
  const ids = resposta?.ids;
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) {
    throw new Error('Resposta invalida: ids');
  }

  const resultado: ResultadoOperacaoVoz = {
    status,
    operationId: textoObrigatorio(resposta?.operation_id, 'operation_id'),
    kind,
    ids,
    replayed: resposta?.replayed === true,
  };
  if (kind === 'invoice_payment') {
    const fatura = resposta?.fatura as FaturaPagaPorVoz | undefined;
    if (!fatura || !Number.isInteger(fatura.year) || !Number.isInteger(fatura.month) ||
        fatura.month < 0 || fatura.month > 11 || !Number.isFinite(fatura.balance) || fatura.balance < 0) {
      throw new Error('Resposta inválida de pagamento de fatura por voz');
    }
    resultado.fatura = fatura;
  }
  if (status === 'committed' && !resultado.replayed) notificarDadosDosWidgetsAlterados();
  return resultado;
  } finally { clearTimeout(prazo); execucao?.signal.removeEventListener('abort', cancelar); }
}

async function programarOperacao(requestId: string, userId: string, atrasoMs?: number): Promise<void> {
  try {
    const { agendarVoz } = await import('./voz-retomada');
    await agendarVoz(requestId, userId, atrasoMs);
  } catch (erro) {
    console.error('[voz] operação persistida ficou sem agendamento automático', requestId, erro);
  }
}

/** Desfaz conta, compra ou todas as parcelas de uma vez, de forma idempotente. */
export async function desfazerOperacaoVoz(operationId: string): Promise<void> {
  const { data, error } = await supabase.rpc('desfazer_operacao_voz', {
    p_operation_id: operationId,
  });
  if (error) throw error;
  if ((data as { status?: unknown } | null)?.status !== 'undone') {
    throw new Error('Resposta invalida ao desfazer operacao de voz');
  }
  notificarDadosDosWidgetsAlterados();
}
