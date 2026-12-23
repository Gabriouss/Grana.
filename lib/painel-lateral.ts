import { createContext, useContext } from 'react';

/**
 * Medidas da moldura da web com barra lateral (23/12/2026): a barra à
 * esquerda, a faixa do topo e, quando sobra largura, o Granachat parado à
 * direita. Tudo fica aqui para o cabeçalho, a barra e o painel saírem da
 * MESMA conta e nunca discordarem por um pixel.
 */

/** Respiro entre os blocos da moldura e até a borda da janela. */
export const RESPIRO_MOLDURA = 16;

/** Altura da faixa do topo, com a linha de baixo: 16 + controle de 36 + 16 + 1. */
export const ALTURA_FAIXA_TOPO = 69;

/** Largura do bloco da barra: com nomes e só com ícones. */
export const LARGURA_BARRA = { nomes: 232, icones: 76 } as const;

/** Menor largura útil dos blocos ao lado do painel (a régua de 1200 menos o recuo). */
const MIOLO_MINIMO = 1168;
const PAINEL = { minimo: 360, maximo: 560, fracao: 0.22 } as const;

/**
 * Largura do Granachat fixo, ou 0 quando ele não cabe sem apertar os blocos.
 * Cabe a partir de 16 + 232 + 16 + 1168 + 16 + 360 + 16 = 1824 px.
 */
export function larguraDoPainel(janela: number): number {
  const sobra = janela - (LARGURA_BARRA.nomes + MIOLO_MINIMO + RESPIRO_MOLDURA * 4);
  if (sobra < PAINEL.minimo) return 0;
  return Math.round(Math.min(Math.max(janela * PAINEL.fracao, PAINEL.minimo), PAINEL.maximo, sobra));
}

/** Largura do Granachat fixo ao lado das telas; 0 sem ele (celular, nativo, janela menor). */
export const PainelLateral = createContext(0);
export const usePainelLateral = () => useContext(PainelLateral);
