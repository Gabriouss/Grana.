import { useCallback, useRef, useSyncExternalStore, type ReactElement } from 'react';

type Ajuste<V> = V | ((antes: V) => V);

export type Estado<T extends object> = {
  ler: () => T;
  assinar: (avisar: () => void) => () => void;
  /** Mesma assinatura do `set` de um `useState`, e estável entre desenhos. */
  campo: <K extends keyof T>(chave: K) => (valor: Ajuste<T[K]>) => void;
};

function criarEstado<T extends object>(inicial: T): Estado<T> {
  let atual = inicial;
  const ouvintes = new Set<() => void>();
  const campos = new Map<keyof T, (valor: any) => void>();
  return {
    ler: () => atual,
    assinar(avisar) {
      ouvintes.add(avisar);
      return () => { ouvintes.delete(avisar); };
    },
    campo(chave) {
      let ajustar = campos.get(chave);
      if (!ajustar) {
        ajustar = (valor) => {
          const novo = typeof valor === 'function' ? valor(atual[chave]) : valor;
          if (Object.is(novo, atual[chave])) return;
          atual = { ...atual, [chave]: novo };
          ouvintes.forEach((avisar) => avisar());
        };
        campos.set(chave, ajustar);
      }
      return ajustar;
    },
  };
}

/**
 * Estado que mora na tela mas não a redesenha (22/12/2026).
 *
 * "Janela aberta" e o rascunho do formulário eram `useState` das telas grandes:
 * cada toque desenhava a Início, o Crédito ou os Lançamentos por inteiro antes
 * de a janela aparecer. Aqui os ajustes têm o mesmo formato do `useState`, e só
 * o trecho dentro de `<EstadoIsolado de={...}>` desenha de novo.
 */
export function useEstadoIsolado<T extends object>(inicial: () => T): Estado<T> {
  const estado = useRef<Estado<T> | null>(null);
  estado.current ??= criarEstado(inicial());
  return estado.current;
}

/**
 * Aviso rápido (`Toast`) da tela: mostrar e sumir não redesenham a tela.
 * Pinte com `<EstadoIsolado de={toast}>{(t) => <Toast {...t} onHide={esconderToast} />}</EstadoIsolado>`.
 */
export function useToastIsolado() {
  const toast = useEstadoIsolado(() => ({ message: '', visible: false }));
  const triggerToast = useCallback((mensagem: string) => {
    toast.campo('message')(mensagem);
    toast.campo('visible')(true);
  }, [toast]);
  const esconderToast = useCallback(() => toast.campo('visible')(false), [toast]);
  return { toast, triggerToast, esconderToast };
}

export default function EstadoIsolado<T extends object>({ de, children }: {
  de: Estado<T>;
  children: (valor: T) => ReactElement | null;
}) {
  return children(useSyncExternalStore(de.assinar, de.ler, de.ler));
}
