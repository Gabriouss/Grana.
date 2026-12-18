import { memo } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { vidro } from '@/lib/theme';
import { usePrefersReducedTransparency } from '@/lib/motion';

/* Mesma receita da proposta 2.2.1 aprovada (`.aurora-backdrop`): um halo
   petróleo esverdeado vindo de cima e uma trama de 56 px quase invisível. É
   estática de propósito: atmosfera que se mexe disputa atenção com o dinheiro
   na tela, e por isso não há nada para `useReducedMotion` desligar. */
const AURORA_WEB = {
  backgroundImage: [
    'radial-gradient(ellipse 90% 42% at 50% -10%, rgba(25, 118, 102, 0.18) 0%, rgba(8, 48, 58, 0.08) 52%, transparent 80%)',
    'repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.015) 0 1px, transparent 1px 56px)',
    'repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.015) 0 1px, transparent 1px 56px)',
  ].join(', '),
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
