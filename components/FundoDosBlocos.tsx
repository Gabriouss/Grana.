import { createContext, useContext, useRef, useState, type PropsWithChildren } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { usePrefersReducedTransparency } from '@/lib/motion';
import { theme, vidro } from '@/lib/theme';
import { useColunaLateral } from '@/lib/breakpoints';
import AuroraCalma from './AuroraCalma';
import type { TabBlurRef } from './TabBlurTarget';

const Fundo = createContext<TabBlurRef | null | false>(null);
export const useFundoDosBlocos = () => useContext(Fundo);

// A barra amostra a cena inteira. Um bloco só pode amostrar o fundo irmão,
// nunca a cena que contém o próprio BlurView.
function FundoAndroid({ children, ativa, reduzir }: PropsWithChildren<{ ativa: boolean; reduzir: boolean }>) {
  const ref = useRef<View | null>(null);
  const [alvo, publicar] = useState<TabBlurRef | null>(null);
  return (
    <>
      {!reduzir && <BlurTargetView ref={ref} collapsable={false} pointerEvents="none"
        style={StyleSheet.absoluteFill}
        onLayout={() => {
          const view = ref.current;
          if (view) publicar(atual => atual?.current === view ? atual : { current: view });
        }}>
        <Halo />
      </BlurTargetView>}
      <Fundo.Provider value={ativa && !reduzir && alvo?.current === ref.current ? alvo : false}>{children}</Fundo.Provider>
    </>
  );
}

function Halo() {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: theme.paper }]}>
      <Svg width="100%" height="100%" opacity={vidro.auroraOpacidade}>
        <Defs>
          <RadialGradient id="halo" cx="50%" cy="-10%" rx="90%" ry="42%">
            <Stop offset="0" stopColor="#197666" stopOpacity={0.18} />
            <Stop offset="0.52" stopColor="#08303a" stopOpacity={0.08} />
            <Stop offset="0.8" stopColor="#08303a" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {/* Só o halo: sem trama quadriculada, decisão do Gabriel (21/12/2026). */}
        <Rect width="100%" height="100%" fill="url(#halo)" />
      </Svg>
    </View>
  );
}

export default function FundoDosBlocos({ ativa, children }: PropsWithChildren<{ ativa: boolean }>) {
  const reduzir = usePrefersReducedTransparency();
  const coluna = useColunaLateral();
  if (Platform.OS === 'web') return <><AuroraCalma daJanela={coluna || undefined} />{children}</>;
  if (Platform.OS === 'android') return <FundoAndroid ativa={ativa} reduzir={reduzir}>{children}</FundoAndroid>;
  return (
    <>
      {!reduzir && <Halo />}
      <Fundo.Provider value={ativa ? null : false}>{children}</Fundo.Provider>
    </>
  );
}
