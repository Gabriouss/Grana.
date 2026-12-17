import { memo, type Ref, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { card, radius, sombras, vidro } from '@/lib/theme';
import { usePrefersReducedTransparency } from '@/lib/motion';
import type { TabBlurRef } from './TabBlurTarget';

export type VarianteSuperficieVidro = 'cartao' | 'heroi' | 'flutuante';

export interface SuperficieVidroProps extends ViewProps {
  ref?: Ref<View>;
  /** Nível da superfície: cartão rolável, destaque herói ou camada flutuante. */
  variante?: VarianteSuperficieVidro;
  /** Alvo nativo opcional para desfoque real no Android em superfícies flutuantes. */
  alvoBlurNativo?: TabBlurRef | null;
  /** Remove o preenchimento interno padrão de card (16 dp) quando o filho controla o próprio espaço. */
  semPadding?: boolean;
  /** Sobrescreve o raio padrão da variante (16 dp em cartão/flutuante, 22 dp em herói). */
  raio?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

function bordaDaVariante(variante: VarianteSuperficieVidro) {
  if (variante === 'flutuante') return vidro.bordaForte;
  if (variante === 'heroi') return vidro.bordaHeroi;
  return vidro.bordaSutil;
}

function estiloWebVidro(variante: VarianteSuperficieVidro): ViewStyle {
  const saturacao = variante === 'flutuante' ? vidro.saturacaoFlutuante : vidro.saturacaoCartao;
  const filtro = `blur(${vidro.blur}px) saturate(${saturacao}%)`;
  const gradiente =
    variante === 'flutuante'
      ? vidro.flutuanteGradiente
      : variante === 'heroi'
        ? vidro.heroGradiente
        : vidro.cartaoGradiente;
  const sombra =
    variante === 'flutuante'
      ? sombras.vidroFlutuante
      : variante === 'heroi'
        ? sombras.vidroHeroi
        : sombras.vidroCartao;

  return {
    backgroundImage: gradiente,
    backdropFilter: filtro,
    WebkitBackdropFilter: filtro,
    boxShadow: sombra,
  } as unknown as ViewStyle;
}

/**
 * Superfície Liquid Glass do Design System 2.2.1 (Vidro B aprovado).
 *
 * A camada de vidro é irmã dos filhos (posicionada ao fundo com pointerEvents="none"),
 * nunca ancestral com backdrop-filter nem overflow:hidden sobre o conteúdo.
 * Assim menus, seletores e dicas abertos dentro da superfície não ficam presos
 * em um contexto de empilhamento que apague o desfoque real sobre a tela.
 */
function SuperficieVidroBase({
  variante = 'cartao',
  alvoBlurNativo = null,
  semPadding = false,
  raio,
  style,
  children,
  ...resto
}: SuperficieVidroProps) {
  const reduzirTransparencia = usePrefersReducedTransparency();
  const raioFinal = raio ?? (variante === 'heroi' ? radius.xl : card.radius);
  const borderColor = bordaDaVariante(variante);
  const ehWeb = Platform.OS === 'web';
  const usarBlurNativo =
    !reduzirTransparencia &&
    !ehWeb &&
    variante === 'flutuante' &&
    (Platform.OS === 'ios' || !!alvoBlurNativo?.current);

  const fundoCamada: ViewStyle = reduzirTransparencia
    ? { backgroundColor: vidro.solidoFallback }
    : ehWeb
      ? estiloWebVidro(variante)
      : {
          backgroundColor:
            variante === 'flutuante'
              ? vidro.floatBot
              : variante === 'heroi'
                ? vidro.bgTop
                : vidro.bgBot,
        };

  return (
    <View
      {...resto}
      style={[
        styles.container,
        !semPadding && styles.comPadding,
        { borderRadius: raioFinal },
        style,
        // Os cartões antigos já reservam a borda. Só a camada interna deve pintá-la.
        variante === 'cartao' && semPadding && styles.integrado,
      ]}
    >
      <View
        pointerEvents="none"
        testID="superficie-vidro-fundo"
        style={[
          StyleSheet.absoluteFill,
          styles.camadaVidro,
          { borderRadius: raioFinal, borderColor },
          fundoCamada,
        ]}
      >
        {usarBlurNativo && (
          <BlurView
            intensity={vidro.blur}
            tint="dark"
            blurReductionFactor={4}
            style={StyleSheet.absoluteFill}
            blurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
            blurTarget={Platform.OS === 'android' ? alvoBlurNativo ?? undefined : undefined}
          />
        )}
        {!reduzirTransparencia && !ehWeb && (
          <View
            style={[
              styles.fioEspecular,
              {
                backgroundColor:
                  variante === 'heroi' ? vidro.especularHeroi : vidro.especular,
              },
            ]}
          />
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
  },
  integrado: { backgroundColor: 'transparent', borderColor: 'transparent' },
  comPadding: {
    padding: card.padding,
  },
  camadaVidro: {
    borderWidth: card.borderWidth,
    overflow: 'hidden',
  },
  fioEspecular: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
  },
});

const SuperficieVidro = memo(SuperficieVidroBase);
export default SuperficieVidro;
