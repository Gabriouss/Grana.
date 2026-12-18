import { memo, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { sombras, vidro } from '@/lib/theme';
import { usePrefersReducedTransparency } from '@/lib/motion';

const FILTRO_FLUTUANTE = `blur(${vidro.blur}px) saturate(${vidro.saturacaoFlutuante}%)`;

const VIDRO_WEB = {
  backgroundImage: vidro.flutuanteGradiente,
  backdropFilter: FILTRO_FLUTUANTE,
  WebkitBackdropFilter: FILTRO_FLUTUANTE,
  boxShadow: sombras.vidroFlutuante,
} as unknown as ViewStyle;

export interface CamadaVidroProps {
  /** Raio da peça que a camada veste. Precisa ser o mesmo do contêiner. */
  raio: number | { topo: number; base: number };
  /**
   * Fundo nativo. `solido` (padrão) usa o petróleo opaco do fallback, porque
   * sem desfoque real um véu translúcido sobre texto vira ruído. `tinta`
   * deixa passar o desfoque que os filhos trouxerem (a barra de abas usa).
   */
  nativo?: 'solido' | 'tinta';
  /** Camadas nativas extras, como o BlurView da barra de abas. */
  children?: ReactNode;
  testID?: string;
  /** Inset do fio especular nas laterais (pílulas pedem recuo da curva). */
  recuoEspecular?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Camada de material Vidro B (Design System 2.2.1) para superfícies que
 * flutuam: barra de abas, folhas, menus, seletor, diálogo e aviso.
 *
 * Mora ATRÁS do conteúdo como irmã dele (absoluta, `pointerEvents="none"`),
 * nunca como ancestral com `backdrop-filter`. Um ancestral com filtro vira
 * raiz de recorte e de empilhamento: um seletor aberto dentro dele perde o
 * desfoque real da tela e pode ficar preso na borda. Com transparência
 * reduzida no sistema, tudo recua para o petróleo sólido `#0b2d35`.
 */
function CamadaVidroBase({ raio, testID = 'camada-vidro', nativo = 'solido', children, recuoEspecular = 0, style }: CamadaVidroProps) {
  const reduzirTransparencia = usePrefersReducedTransparency();
  const ehWeb = Platform.OS === 'web';
  const raios: ViewStyle =
    typeof raio === 'number'
      ? { borderRadius: raio }
      : {
          borderTopLeftRadius: raio.topo,
          borderTopRightRadius: raio.topo,
          borderBottomLeftRadius: raio.base,
          borderBottomRightRadius: raio.base,
        };

  const fundo: ViewStyle = reduzirTransparencia
    ? styles.solido
    : ehWeb
      ? VIDRO_WEB
      : nativo === 'tinta'
        ? styles.tinta
        : styles.solido;

  return (
    <View pointerEvents="none" testID={testID} style={[StyleSheet.absoluteFill, styles.camada, raios, fundo, style]}>
      {!reduzirTransparencia && !ehWeb ? children : null}
      {/* Fio de luz na aresta de cima. Na web ele já vem no `inset` da sombra;
          no nativo, que não tem sombra interna, é uma linha de 1 px. */}
      {!reduzirTransparencia && !ehWeb && (
        <View style={[styles.especular, { left: recuoEspecular, right: recuoEspecular }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  camada: {
    borderWidth: 1,
    borderColor: vidro.bordaForte,
    overflow: 'hidden',
  },
  solido: {
    backgroundColor: vidro.solidoFallback,
  },
  tinta: {
    backgroundColor: 'rgba(5,34,41,0.18)',
  },
  especular: {
    position: 'absolute',
    top: 0,
    height: 1,
    backgroundColor: vidro.especular,
  },
});

const CamadaVidro = memo(CamadaVidroBase);
export default CamadaVidro;
