import { useSyncExternalStore } from 'react';
import { assinarIconesCategoria, lerIconesCategoria } from './categorias-icones';

/** Ícones escolhidos na conta, por nome de categoria. Redesenha só quando muda. */
export function useIconesCategoria(): ReadonlyMap<string, string> {
  return useSyncExternalStore(assinarIconesCategoria, lerIconesCategoria, lerIconesCategoria);
}
