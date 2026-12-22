import { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, Switch } from 'react-native';
import { theme, touchTarget } from '@/lib/theme';
import { useReducedMotion } from '@/lib/motion';
import { hapticSelection } from '@/lib/haptics';
import AppPressable from './AppPressable';

/* Medidas e cores do interruptor aprovado na 2.2.1: trilha 52x28 com recuo
   de 4, bolinha menta de 20 e curso de 24 (52 - 4 - 4 - 20). As contas fecham
   em número inteiro, então a bolinha nunca fica meio pixel fora do eixo. */
const TRILHA_LARGURA = 52;
const TRILHA_ALTURA = 28;
const RECUO = 4;
const BOLINHA = 20;
const CURSO = TRILHA_LARGURA - RECUO * 2 - BOLINHA;
const TRILHA_DESLIGADA = '#284147';
const TRILHA_LIGADA = '#1b695b';

/** Switch on/off com a bolinha deslizando em spring e a trilha esmaecendo
    de cor — em vez de trocar de posição/cor instantaneamente. */
export default function ToggleSwitch({
  value,
  onToggle,
  hitSlop = 12,
  label,
}: {
  value: boolean;
  onToggle: () => void;
  hitSlop?: number;
  /** Anunciado por leitor de tela — a maioria dos usos já tem um rótulo de texto ao lado (ex.: "Modo privacidade"), então passe o mesmo texto aqui. */
  label?: string;
}) {
  if (Platform.OS !== 'web') {
    return <NativeToggleSwitch value={value} onToggle={onToggle} label={label} />;
  }

  return <WebToggleSwitch value={value} onToggle={onToggle} hitSlop={hitSlop} label={label} />;
}

function NativeToggleSwitch({ value, onToggle, label }: { value: boolean; onToggle: () => void; label?: string }) {
  return (
    <Switch
      value={value}
      onValueChange={() => { hapticSelection(); onToggle(); }}
      accessibilityLabel={label}
      trackColor={{ false: TRILHA_DESLIGADA, true: TRILHA_LIGADA }}
      thumbColor={theme.accent2}
      ios_backgroundColor={TRILHA_DESLIGADA}
    />
  );
}

function WebToggleSwitch({
  value,
  onToggle,
  hitSlop,
  label,
}: {
  value: boolean;
  onToggle: () => void;
  hitSlop: number;
  label?: string;
}) {
  const progress = useRef(new Animated.Value(value ? 1 : 0)).current;
  const reduzirMovimento = useReducedMotion();

  useEffect(() => {
    if (reduzirMovimento) {
      progress.setValue(value ? 1 : 0);
      return;
    }
    /* Sem quique: com `bounciness` a bolinha passava do curso e encostava na
       borda da trilha, o que lia como defeito. */
    Animated.spring(progress, { toValue: value ? 1 : 0, useNativeDriver: false, speed: 48, bounciness: 0 }).start();
  }, [progress, reduzirMovimento, value]);

  const trackColor = progress.interpolate({ inputRange: [0, 1], outputRange: [TRILHA_DESLIGADA, TRILHA_LIGADA] });
  const thumbTranslate = progress.interpolate({ inputRange: [0, 1], outputRange: [0, CURSO] });

  return (
    <AppPressable
      onPress={onToggle}
      hitSlop={hitSlop}
      scaleOnPress={false}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={styles.alvo}
    >
      <Animated.View style={[styles.track, { backgroundColor: trackColor }]}>
        <Animated.View style={[styles.thumb, { transform: [{ translateX: thumbTranslate }] }]} />
      </Animated.View>
    </AppPressable>
  );
}

const styles = StyleSheet.create({
  alvo: { minWidth: TRILHA_LARGURA + RECUO * 2, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  track: {
    width: TRILHA_LARGURA,
    height: TRILHA_ALTURA,
    borderRadius: TRILHA_ALTURA / 2,
    padding: RECUO,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    flexShrink: 0,
    ...({ boxSizing: 'border-box' } as any),
  },
  thumb: { width: BOLINHA, height: BOLINHA, borderRadius: BOLINHA / 2, flexShrink: 0, backgroundColor: theme.accent2 },
});
