import type { ReactNode } from 'react';
import { usePrivacy } from '@/lib/privacy-context';

/**
 * Só o pedaço que depende do olho acompanha o olho (22/12/2026). Um gráfico
 * inteiro se redesenhava para trocar cinco rótulos do eixo.
 */
export default function ComPrivacidade({ children }: { children: (oculto: boolean) => ReactNode }) {
  return children(usePrivacy().hidden);
}
