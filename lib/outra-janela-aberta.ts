import { haJanelaModalAberta } from '@/lib/modal-accessibility';

/** Outra janela aberta na web (folha, seletor de mês, confirmação): o registro
 *  do hook de acessibilidade ou qualquer `role="dialog"` visível no documento. */
export function outraJanelaAberta(): boolean {
  if (haJanelaModalAberta()) return true;
  return Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'))
    .some(el => el.getClientRects().length > 0);
}
