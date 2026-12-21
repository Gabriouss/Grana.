import { memo, type Ref, type ReactNode } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import CamadaVidro from './CamadaVidro';
import TabBarBlur from './TabBarBlur';
import { useFundoDosBlocos } from './FundoDosBlocos';
import { card, radius, sombras } from '@/lib/theme';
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
  /** Sobrescreve o raio padrão da variante (18 dp em cartão/flutuante, 22 dp em herói). */
  raio?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

function VidroFlutuante({ raio, alvoBlurNativo, reduzirTransparencia }: Pick<SuperficieVidroProps, 'alvoBlurNativo'> & { raio: number; reduzirTransparencia: boolean }) {
  const fundo = useFundoDosBlocos();
  const alvo = alvoBlurNativo ?? (fundo || null);
  /* Só a flutuante desfoca no nativo. O bloco pinta o petróleo com o degradê
     (CamadaVidro): atrás dele só há o fundo liso, e o desfoque devolvia cinza. */
  const capturar = fundo !== false && !reduzirTransparencia &&
    (Platform.OS === 'ios' || (Platform.OS === 'android' && !!alvo?.current));
  return (
    <CamadaVidro raio={raio} testID="superficie-vidro-fundo" variante="flutuante" nativo={capturar ? 'tinta' : 'solido'}>
      {capturar && <TabBarBlur target={alvo} />}
    </CamadaVidro>
  );
}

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
  return (
    <View
      {...resto}
      style={[
        styles.container,
        !semPadding && styles.comPadding,
        { borderRadius: raioFinal },
        Platform.OS !== 'web' && !reduzirTransparencia && variante !== 'flutuante' && {
          boxShadow: variante === 'heroi' ? sombras.heroiNativo : sombras.cartaoNativo,
        },
        style,
        // Os cartões antigos já reservam a borda. Só a camada interna deve pintá-la.
        styles.integrado,
      ]}
    >
      {variante === 'flutuante' ? (
        <VidroFlutuante raio={raioFinal} alvoBlurNativo={alvoBlurNativo} reduzirTransparencia={reduzirTransparencia} />
      ) : (
        <CamadaVidro raio={raioFinal} testID="superficie-vidro-fundo" variante={variante} nativo="solido" />
      )}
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
});

const SuperficieVidro = memo(SuperficieVidroBase);
export default SuperficieVidro;
