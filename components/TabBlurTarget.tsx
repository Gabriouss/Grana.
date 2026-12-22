import { useEffect, useLayoutEffect, useRef, type PropsWithChildren, type RefObject } from 'react';
import { Platform, View } from 'react-native';
import { BlurTargetView } from 'expo-blur';

export type TabBlurRef = RefObject<View | null>;
export type RegisterTabBlur = (key: string, target: TabBlurRef | null) => void;

/** Só o conteúdo da tela pertence ao alvo. A barra nunca pode ser descendente
 * do alvo que ela amostra (restrição do Dimezis BlurView 3). */
export default function TabBlurTarget({ children, routeKey, register }: PropsWithChildren<{
  routeKey: string;
  register: RegisterTabBlur;
}>) {
  const view = useRef<View | null>(null);
  /* Publica no mesmo commit em que a tela nasce, antes da pintura: esperar o
     `onLayout` deixava a barra um tempo sem alvo na primeira visita. A tela
     chega ao nativo antes do novo alvo, porque as transações são em ordem. */
  useLayoutEffect(() => {
    if (view.current) register(routeKey, { current: view.current });
  }, [register, routeKey]);
  /* Despublica só ao desmontar de verdade. `freezeOnBlur` refaz os efeitos de
     layout a cada troca de aba, mas não estes: a aba congelada segue publicada. */
  useEffect(() => () => register(routeKey, null), [register, routeKey]);
  if (Platform.OS !== 'android') return <View style={{ flex: 1 }}>{children}</View>;
  return (
    <BlurTargetView ref={view} style={{ flex: 1 }} collapsable={false}>
      {children}
    </BlurTargetView>
  );
}
