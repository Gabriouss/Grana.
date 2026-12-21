import { memo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { vidro } from '@/lib/theme';
import { usePrefersReducedTransparency } from '@/lib/motion';

/* O halo petróleo esverdeado vindo de cima, da proposta 2.2.1 aprovada
   (`.aurora-backdrop`). A trama de 56 px da proposta saiu por decisão do
   Gabriel em 21/12/2026: o fundo do app e da web fica liso. É estática de
   propósito: atmosfera que se mexe disputa atenção com o dinheiro na tela, e
   por isso não há nada para `useReducedMotion` desligar. */
const AURORA_WEB = {
  backgroundImage: 'radial-gradient(ellipse 90% 42% at 50% -10%, rgba(25, 118, 102, 0.18) 0%, rgba(8, 48, 58, 0.08) 52%, transparent 80%)',
} as unknown as ViewStyle;

/** Fundo web da cena, atrás do conteúdo e fora dos cartões. */
function AuroraCalmaBase() {
  const reduzirTransparencia = usePrefersReducedTransparency();
  if (Platform.OS !== 'web' || reduzirTransparencia) return null;
  return (
    <View
      pointerEvents="none"
      aria-hidden
      testID="aurora-calma"
      style={[StyleSheet.absoluteFill, { opacity: vidro.auroraOpacidade }, AURORA_WEB]}
    />
  );
}

const AuroraCalma = memo(AuroraCalmaBase);
export default AuroraCalma;
