import { memo, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { sombras, vidro } from '@/lib/theme';
import { usePrefersReducedTransparency } from '@/lib/motion';

/** Nível do material: bloco comum, bloco herói ou superfície flutuante. */
export type VarianteVidro = 'cartao' | 'heroi' | 'flutuante';

const filtro = (saturacao: number) => `blur(${vidro.blur}px) saturate(${saturacao}%)`;

/* Receitas web da proposta 2.2.1 aprovada (`.glass`, `.glass-hero` e
   `.glass-float`). Os blocos levam a aurora do canto por cima do degradê;
   a flutuante segue como estava. */
const VIDRO_WEB: Record<VarianteVidro, ViewStyle> = {
  cartao: {
    backgroundImage: `${vidro.auroraBloco}, ${vidro.cartaoGradiente}`,
    backdropFilter: filtro(vidro.saturacaoCartao),
    WebkitBackdropFilter: filtro(vidro.saturacaoCartao),
    boxShadow: sombras.vidroCartao,
    borderColor: vidro.bordaSutil,
  } as unknown as ViewStyle,
  heroi: {
    backgroundImage: `${vidro.auroraBloco}, ${vidro.heroGradiente}`,
    backdropFilter: filtro(vidro.saturacaoCartao),
    WebkitBackdropFilter: filtro(vidro.saturacaoCartao),
    boxShadow: sombras.vidroHeroi,
    borderColor: vidro.bordaHeroi,
  } as unknown as ViewStyle,
  flutuante: {
    backgroundColor: vidro.tintaFlutuante,
    backgroundImage: vidro.flutuanteGradiente,
    backdropFilter: filtro(vidro.saturacaoFlutuante),
    WebkitBackdropFilter: filtro(vidro.saturacaoFlutuante),
    boxShadow: sombras.vidroFlutuante,
  } as unknown as ViewStyle,
};

/* Bloco sobre fundo liso: a mesma receita do herói com a cor que o filtro dava
   ao fundo já pintada. O navegador às vezes aplicava o filtro só em parte do
   bloco e deixava uma emenda vertical (Gabriel, 23/12/2026). */
const HEROI_SOBRE_LISO = {
  backgroundColor: vidro.baseBlocoSaturado,
  backgroundImage: `${vidro.auroraBloco}, ${vidro.heroGradiente}`,
  boxShadow: sombras.vidroHeroi,
  borderColor: vidro.bordaHeroi,
} as unknown as ViewStyle;

export interface CamadaVidroProps {
  /** Raio da peça que a camada veste. Precisa ser o mesmo do contêiner. */
  raio: number | { topo: number; base: number };
  /**
   * Fundo nativo. `solido` (padrão) usa o petróleo opaco do fallback, porque
   * sem desfoque real um véu translúcido sobre texto vira ruído. `tinta`
   * deixa passar o desfoque que os filhos trouxerem (a barra de abas usa).
   * `janela` veste modais, folhas e menus flutuantes sem bloco sólido opaco.
   */
  nativo?: 'solido' | 'tinta' | 'janela';
  /** Material da proposta. Padrão `flutuante`, o de barra, folha e menu. */
  variante?: VarianteVidro;
  /** Só na web, com `heroi`: base opaca no lugar do filtro, para o bloco que só tem fundo liso atrás. */
  sobreLiso?: boolean;
  /** Sobrescreve a cor da borda da camada quando a transparência está ativa. */
  borda?: string;
  /** Camadas nativas extras, como o BlurView da barra de abas. */
  children?: ReactNode;
  testID?: string;
  /** Inset do fio especular nas laterais (pílulas pedem recuo da curva). */
  recuoEspecular?: number;
  style?: StyleProp<ViewStyle>;
}

// O Grana Dev instalado antes deste pacote continua usando o SVG estático.
const GradienteExpo = Platform.OS !== 'web' && requireOptionalNativeModule('ExpoLinearGradient')
  ? (require('expo-linear-gradient') as typeof import('expo-linear-gradient')).LinearGradient
  : null;

const BlurIos = Platform.OS === 'ios' && requireOptionalNativeModule('ExpoBlur')
  ? (require('expo-blur') as typeof import('expo-blur')).BlurView
  : null;

/* Ponta a ponta de um `linear-gradient(<ângulo>deg)` do CSS em pixels da caixa:
   a linha passa pelo centro e tem o comprimento que faz os cantos tocarem 0% e
   100%, como no navegador. Em unidades da caixa o ângulo entortaria. */
function linhaDoAngulo(graus: number, w: number, h: number) {
  const rad = (graus * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const metade = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  return { x1: w / 2 - dx * metade, y1: h / 2 - dy * metade, x2: w / 2 + dx * metade, y2: h / 2 + dy * metade };
}

const DegradeBloco = memo(function DegradeBloco({
  variante,
  nativo = 'solido',
}: {
  variante: VarianteVidro;
  nativo?: 'solido' | 'tinta' | 'janela';
}) {
  const [caixa, setCaixa] = useState<{ w: number; h: number } | null>(null);
  /* A flutuante com o gradiente do Expo não desenha nada que dependa do
     tamanho além do ângulo, que é quase vertical: a caixa quadrada basta. Sem
     medir, janela e menu não redesenham o vidro logo depois de abrir. A barra
     de abas (`tinta`) é larga e nunca remonta: segue medida, sem mudar nada. */
  const semMedir = variante === 'flutuante' && nativo !== 'tinta' && !!GradienteExpo;
  const aoMedir = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const w = Math.round(width);
    const h = Math.round(height);
    setCaixa((atual) => (atual && atual.w === w && atual.h === h ? atual : { w, h }));
  };
  // A tinta e o gradiente Expo nascem juntos. Antes do layout, uma caixa
  // quadrada preserva o sentido do degradê sem dividir por zero.
  const medida = caixa && caixa.w > 0 && caixa.h > 0;
  if (!medida && !semMedir && nativo !== 'janela') {
    return <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={aoMedir} />;
  }
  const { w, h } = medida ? caixa : { w: 1, h: 1 };
  const paradas = vidro[`${variante}Paradas`];
  const angulo = variante === 'heroi' ? vidro.heroiAngulo : vidro.cartaoAngulo;
  const linha = linhaDoAngulo(angulo, w, h);
  const id = `vidro-${variante}`;
  const halo = variante !== 'flutuante';
  const temBlur = nativo === 'tinta' || (nativo === 'janela' && !!BlurIos);
  const tintaPetroleo = variante === 'flutuante'
    ? (temBlur ? vidro.tintaFlutuante : vidro.baseFlutuanteNativo)
    : vidro.baseBlocoSaturado;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={semMedir ? undefined : aoMedir}>
      {nativo === 'janela' && BlurIos && (
        <BlurIos intensity={45} tint="systemChromeMaterialDark" style={StyleSheet.absoluteFill} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: tintaPetroleo }]} />
      {GradienteExpo && (
        <GradienteExpo style={StyleSheet.absoluteFill}
          colors={paradas.map(p => p.cor) as [string, string, ...string[]]}
          locations={paradas.map(p => p.offset) as [number, number, ...number[]]}
          start={{ x: linha.x1 / w, y: linha.y1 / h }}
          end={{ x: linha.x2 / w, y: linha.y2 / h }} />
      )}
      {medida && (halo || !GradienteExpo) && (
        <Svg width={w} height={h}>
          <Defs>
            {!GradienteExpo && (
              <LinearGradient id={`${id}-l`} gradientUnits="userSpaceOnUse" {...linha}>
                {/* react-native-svg substitui o alfa da cor por stopOpacity. */}
                {paradas.map(p => (
                  <Stop key={p.offset} offset={p.offset} stopColor={p.cor}
                    stopOpacity={parseFloat(p.cor.slice(p.cor.lastIndexOf(',') + 1))} />
                ))}
              </LinearGradient>
            )}
            {halo && (
              <RadialGradient id={`${id}-a`} gradientUnits="userSpaceOnUse"
                cx={w * 0.85} cy={0} fx={w * 0.85} fy={0} rx={w * 0.8} ry={h * 0.6}>
                {vidro.auroraBlocoParadas.map(p => (
                  <Stop key={p.offset} offset={p.offset} stopColor={p.cor} stopOpacity={p.opacidade} />
                ))}
              </RadialGradient>
            )}
          </Defs>
          {!GradienteExpo && <Rect width={w} height={h} fill={`url(#${id}-l)`} />}
          {halo && <Rect width={w} height={h} fill={`url(#${id}-a)`} />}
        </Svg>
      )}
    </View>
  );
});

/**
 * Camada de material Vidro B (Design System 2.2.1) para superfícies que
 * flutuam: barra de abas, folhas, menus, seletor, diálogo e aviso, e para os
 * blocos (`cartao` e `heroi`), que levam o degradê e a aurora da proposta.
 *
 * Mora ATRÁS do conteúdo como irmã dele (absoluta, `pointerEvents="none"`),
 * nunca como ancestral com `backdrop-filter`. Um ancestral com filtro vira
 * raiz de recorte e de empilhamento: um seletor aberto dentro dele perde o
 * desfoque real da tela e pode ficar preso na borda. Com transparência
 * reduzida no sistema, tudo recua para o petróleo sólido `#0b2d35`.
 */
function CamadaVidroBase({ raio, testID = 'camada-vidro', nativo = 'solido', variante = 'flutuante', sobreLiso = false, borda: bordaCustom, children, recuoEspecular = 0, style }: CamadaVidroProps) {
  const reduzirTransparencia = usePrefersReducedTransparency();
  const ehWeb = Platform.OS === 'web';
  const ehBloco = variante !== 'flutuante';
  const raios: ViewStyle =
    typeof raio === 'number'
      ? { borderRadius: raio }
      : {
          borderTopLeftRadius: raio.topo,
          borderTopRightRadius: raio.topo,
          borderBottomLeftRadius: raio.base,
          borderBottomRightRadius: raio.base,
        };

  /* No nativo o bloco é o petróleo da tela com o degradê e a aurora por cima
     (ver `vidro.baseBlocoNativo`); a flutuante segue com o desfoque e a tinta. */
  const fundo: ViewStyle | null = reduzirTransparencia
    ? styles.solido
    : ehWeb
      ? sobreLiso && variante === 'heroi' ? HEROI_SOBRE_LISO : VIDRO_WEB[variante]
      : ehBloco
        ? styles.baseBloco
        : nativo === 'tinta' || nativo === 'janela'
          ? null
          : styles.solido;

  const corBorda = reduzirTransparencia
    ? null
    : bordaCustom
      ? { borderColor: bordaCustom }
      : ehWeb || !ehBloco
        ? null
        : { borderColor: variante === 'heroi' ? vidro.bordaHeroi : vidro.bordaSutil };

  return (
    <View pointerEvents="none" testID={testID} style={[StyleSheet.absoluteFill, styles.camada, raios, fundo, corBorda, style]}>
      {!reduzirTransparencia && !ehWeb ? children : null}
      {!reduzirTransparencia && !ehWeb && <DegradeBloco variante={variante} nativo={nativo} />}
      {/* Fio de luz na aresta de cima. Na web ele já vem no `inset` da sombra;
          no nativo, que não tem sombra interna, é uma linha de 1 px. */}
      {!reduzirTransparencia && !ehWeb && (
        <View style={[styles.especular, styles.superior, variante === 'heroi' && styles.especularHeroi, { left: recuoEspecular, right: recuoEspecular }]} />
      )}
      {!reduzirTransparencia && !ehWeb && (
        <View style={[styles.especular, styles.inferior, { left: recuoEspecular, right: recuoEspecular }]} />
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

  baseBloco: {
    backgroundColor: vidro.baseBlocoNativo,
  },
  especular: {
    position: 'absolute',
    height: 1,
    backgroundColor: vidro.especular,
  },
  superior: { top: 0 },
  inferior: { bottom: 0, backgroundColor: 'rgba(0, 0, 0, 0.35)' },
  especularHeroi: {
    backgroundColor: vidro.especularHeroi,
  },
});

const CamadaVidro = memo(CamadaVidroBase);
export default CamadaVidro;
