import { InteractionManager } from 'react-native';

/** Atraso de segurança depois que as interações iniciais terminam. */
const ATRASO_PADRAO_MS = 1200;

/**
 * Roda `tarefa` só depois da primeira pintura e das interações de abertura.
 * Serve para trabalho de segundo plano da abertura (sincronizar fila, lembretes,
 * push) que antes brigava com a Início pela thread do JavaScript e pela rede.
 * Devolve a função que cancela, para o `return` do `useEffect`.
 */
export function depoisDaPrimeiraPintura(tarefa: () => void, atrasoMs: number = ATRASO_PADRAO_MS): () => void {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let cancelado = false;
  const interacao = InteractionManager.runAfterInteractions(() => {
    if (cancelado) return;
    temporizador = setTimeout(() => { if (!cancelado) tarefa(); }, atrasoMs);
  });
  return () => {
    cancelado = true;
    interacao.cancel();
    if (temporizador) clearTimeout(temporizador);
  };
}
