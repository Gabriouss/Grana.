import { createContext, memo, useContext, type Ref, type ReactNode } from 'react';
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
import { card, radius, sombras, spacing } from '@/lib/theme';
import { usePrefersReducedTransparency } from '@/lib/motion';
import type { TabBlurRef } from './TabBlurTarget';

export type VarianteSuperficieVidro = 'cartao' | 'heroi' | 'flutuante';

/**
 * Regra única do acabamento dos blocos (Gabriel, 23/12/2026): nas telas depois
 * do login, na web, todo bloco `cartao` veste o material `heroi`, o mesmo do
 * Livre para gastar. Quem liga é o layout `(app)`; Entrar, criar conta,
 * assinatura, painel admin e o app instalado seguem com o `cartao` de sempre.
 * Só o material troca: raio e folga continuam os do cartão. Atrás desses blocos
 * só há o fundo liso da tela, então a base é opaca, sem filtro (`sobreLiso`).
 */
export const BlocosEmDestaque = createContext<boolean | 'folgado'>(false);

/**
 * Folga entre o conteúdo e a borda do bloco na web larga (Gabriel, 23/12/2026:
 * "está tudo muito colado na borda"). Um número só para todos os blocos: quem
 * já reserva menos que isso sobe para cá; quem não reserva nada (a peça cuida
 * do próprio espaço) segue como está.
 */
const FOLGA_WEB = spacing.xl;
function folgaDaWeb(style: StyleProp<ViewStyle>, semPadding: boolean): ViewStyle | null {
  const s = { ...(!semPadding && { padding: card.padding }), ...StyleSheet.flatten(style) };
  const subir = (v: unknown) => (typeof v === 'number' ? Math.max(v, FOLGA_WEB) : undefined);
  const paddingHorizontal = subir(s.paddingHorizontal ?? s.padding);
  const paddingVertical = subir(s.paddingVertical ?? s.padding);
  return { ...(paddingHorizontal !== undefined && { paddingHorizontal }), ...(paddingVertical !== undefined && { paddingVertical }) };
}

export interface SuperficieVidroProps extends ViewProps {
  ref?: Ref<View>;
  /** Nível da superfície: cartão rolável, destaque herói ou camada flutuante. */
  variante?: VarianteSuperficieVidro;
  /** Alvo nativo opcional para desfoque real no Android em superfícies flutuantes. */
  alvoBlurNativo?: TabBlurRef | null;
  /** Remove o preenchimento interno padrão de card (16 dp) quando o filho controla o próprio espaço. */
  semPadding?: boolean;
  /** Peça dentro de um bloco ou de uma janela: fica no `cartao`, sem destaque dentro de destaque. */
  interno?: boolean;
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
  interno = false,
  raio,
  style,
  children,
  ...resto
}: SuperficieVidroProps) {
  const reduzirTransparencia = usePrefersReducedTransparency();
  const emDestaque = useContext(BlocosEmDestaque);
  const destacado = !!emDestaque && !interno;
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
        emDestaque === 'folgado' && !interno && variante !== 'flutuante' && folgaDaWeb(style, semPadding),
        // Os cartões antigos já reservam a borda. Só a camada interna deve pintá-la.
        styles.integrado,
      ]}
    >
      {variante === 'flutuante' ? (
        <VidroFlutuante raio={raioFinal} alvoBlurNativo={alvoBlurNativo} reduzirTransparencia={reduzirTransparencia} />
      ) : (
        <CamadaVidro raio={raioFinal} testID="superficie-vidro-fundo" variante={destacado ? 'heroi' : variante} sobreLiso={destacado} nativo="solido" />
      )}
      {children}
    </View>
  );
}

/** Bloco que no app instalado é uma caixa lisa: na web veste o acabamento dos blocos, no nativo segue igual. */
export function BlocoDaWeb({ raio, style, children }: Pick<SuperficieVidroProps, 'raio' | 'style' | 'children'>) {
  if (Platform.OS !== 'web') return <View style={style}>{children}</View>;
  return <SuperficieVidro semPadding variante="cartao" raio={raio} style={style}>{children}</SuperficieVidro>;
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
