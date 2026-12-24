import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Platform, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Asset } from 'expo-asset';
import { Image as ImagemAnimada } from 'expo-image';
import { menta, sombras, theme } from '@/lib/theme';
import { useReducedMotion } from '@/lib/motion';
import GranaboFluido from './GranaboFluido';

export type EstadoGranabo3D = 'saudacao' | 'repouso' | 'pensando' | 'feliz' | 'inclinado';
export type VarianteGranabo3D = 'hero' | 'botao' | 'avatar' | 'nav';

type PoseGranabo = 'frente' | 'inclinado' | 'pensando' | 'feliz';
/** O que está desenhado: uma pose parada ou o filme da barra. */
type Quadro = PoseGranabo | 'filmeAba';

/* Pacote v3 opção B (21/12/2026): visor sem reflexo e brilho desfocado nos
   flancos. Poses a 512 px: o maior uso é 93 dp (326 px a 3,5x). Os arquivos
   antigos continuam em assets/granabo/ porque a landing ainda os usa. */
const ATIVOS_3D: Record<PoseGranabo, ImageSourcePropType> = {
  frente: require('@/assets/granabo/v3/granabo-frente.png'),
  inclinado: require('@/assets/granabo/v3/granabo-inclinado.png'),
  pensando: require('@/assets/granabo/v3/granabo-pensando.png'),
  feliz: require('@/assets/granabo/v3/granabo-feliz.png'),
};

/* Filmes em WebP animado. `Image` do React Native só anima WebP no Android com
   uma opção de build que fica desligada; `expo-image` anima nas três pontas.
   A pose parada segura o lugar enquanto o filme decodifica. */
const FILMES_3D = {
  /** Repouso na barra: 1,58 s em laço, já com flutuação e piscada. */
  filmeAba: { fonte: require('@/assets/granabo/v3/granabo-aba-loop.webp'), capa: ATIVOS_3D.frente },
} as const;

/** Duracao do fundido entre expressoes. */
const FUNDIDO_POSE_MS = 120;
/** Quanto a pose "feliz" fica no ar depois de um toque no mascote. */
const FELIZ_APOS_TOQUE_MS = 900;

export interface Granabo3DProps {
  /** Tamanho em dp do mascote 3D (largura = altura). */
  tamanho?: number;
  /** Contexto visual onde o mascote aparece. */
  variante?: VarianteGranabo3D;
  /** Expressão/comportamento atual do mascote. */
  estado?: EstadoGranabo3D;
  /** Contador incremental para disparar um pulinho de reação (ex.: toque no mascote). */
  pulsoInteracao?: number;
  style?: StyleProp<ViewStyle>;
}

// Uma vez por sessão basta: refazer a cada montagem pesava na abertura da conversa.
let posesPreparadas = false;

/**
 * Mascote Granabô 3D oficial (modelo Blender W3 + boca L3 em Cycles).
 *
 * Na tela vazia do Granachat (`hero`) é a animação contínua de `GranaboFluido`:
 * chega, respira, olha em volta e reage ao toque. Na conversa mostra expressões
 * (pensando ao consultar lançamentos, feliz ao responder ou ser acionado), e
 * serve ainda ao botão central da barra de abas e aos avatares de navegação.
 */
export default function Granabo3D({
  tamanho = 64,
  variante = 'avatar',
  estado = 'repouso',
  pulsoInteracao = 0,
  style,
}: Granabo3DProps) {
  const reduzirMovimento = useReducedMotion();

  const flutuacao = useRef(new Animated.Value(0)).current;
  const pulo = useRef(new Animated.Value(0)).current;
  const haloPulso = useRef(new Animated.Value(0)).current;
  /** Altura do corpo nos filmes do destaque: move só a sombra. */
  const alturaFluida = useRef(new Animated.Value(0)).current;

  /* ── Pausa loops contínuos quando o app vai para segundo plano ────────── */
  const [appAtivo, setAppAtivo] = useState(() => !AppState?.currentState || AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState?.addEventListener?.('change', (s) => setAppAtivo(s === 'active'));
    return () => sub?.remove?.();
  }, []);

  /* ── Destaque do Granachat: animação contínua no lugar das poses ──────── */
  const fluido = variante === 'hero' && appAtivo && !reduzirMovimento && estado !== 'pensando' && estado !== 'inclinado';
  // A chegada toca uma vez por montagem: voltar ao app retoma direto do laço.
  const jaChegou = useRef(false);
  useEffect(() => {
    if (fluido) jaChegou.current = true;
  }, [fluido]);

  /* ── Flutuação enquanto consulta. No destaque e na barra ela já vem no
     filme em laço; somar as duas dobraria o balanço ────────────────────── */
  useEffect(() => {
    if (!appAtivo || reduzirMovimento) {
      flutuacao.setValue(0);
      haloPulso.setValue(0);
      return;
    }

    if (estado !== 'pensando') {
      flutuacao.setValue(0);
      return;
    }

    const duracaoCiclo = 900;
    const loopFlutuacao = Animated.loop(
      Animated.sequence([
        Animated.timing(flutuacao, {
          toValue: 1,
          duration: duracaoCiclo,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(flutuacao, {
          toValue: 0,
          duration: duracaoCiclo,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loopFlutuacao.start();

    return () => loopFlutuacao.stop();
  }, [appAtivo, estado, flutuacao, haloPulso, reduzirMovimento]);

  /* ── Pulinho quando fica feliz ou recebe toque interativo ───────────────
     Nao pula na montagem: item de navegacao que ja nasce ativo (estado feliz)
     pulava a cada troca de tela, sem ninguem ter feito nada. */
  const primeiraRodadaPulo = useRef(true);
  useEffect(() => {
    const montagem = primeiraRodadaPulo.current;
    primeiraRodadaPulo.current = false;
    // No destaque, o pulo já está no filme do toque.
    if (reduzirMovimento || fluido) {
      pulo.setValue(0);
      return;
    }
    if (montagem && pulsoInteracao === 0) return;
    if (estado !== 'feliz' && pulsoInteracao === 0) return;

    pulo.setValue(0);
    Animated.sequence([
      Animated.timing(pulo, {
        toValue: 1,
        duration: 160,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.spring(pulo, {
        toValue: 0,
        speed: 16,
        bounciness: 8,
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();
  }, [estado, fluido, pulo, pulsoInteracao, reduzirMovimento]);

  /* ── Feliz por um instante depois do toque ──────────────────────────────
     Antes a pose "feliz" do toque so aparecia se ele estivesse piscando, ou
     seja, quase nunca: o pulo acontecia com a cara de repouso. */
  const [felizPorToque, setFelizPorToque] = useState(false);
  useEffect(() => {
    if (pulsoInteracao === 0 || reduzirMovimento) return;
    setFelizPorToque(true);
    const t = setTimeout(() => setFelizPorToque(false), FELIZ_APOS_TOQUE_MS);
    return () => clearTimeout(t);
  }, [pulsoInteracao, reduzirMovimento]);

  /* ── Escolha da pose 3D do Blender ────────────────────────────────────── */
  const pose: Quadro = (() => {
    if (estado === 'pensando') return 'pensando';
    if (estado === 'feliz' || felizPorToque) return 'feliz';
    if (estado === 'inclinado') return 'inclinado';
    if (estado === 'saudacao') return 'inclinado';
    // Fora de foco ou com movimento reduzido, a barra fica na pose parada.
    if (variante === 'botao' && appAtivo && !reduzirMovimento) return 'filmeAba';
    return 'frente';
  })();

  /* Fundido curto entre expressoes: a pose anterior fica por baixo enquanto a
     nova sobe. Trocar a fonte direto era um corte seco. */
  const [poseExibida, setPoseExibida] = useState<Quadro>(pose);
  const [poseAnterior, setPoseAnterior] = useState<Quadro | null>(null);
  const fundido = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (pose === poseExibida) return;
    if (reduzirMovimento) {
      fundido.stopAnimation();
      fundido.setValue(1);
      setPoseAnterior(null);
      setPoseExibida(pose);
      return;
    }
    setPoseAnterior(poseExibida);
    setPoseExibida(pose);
    fundido.setValue(0);
    Animated.timing(fundido, {
      toValue: 1,
      duration: FUNDIDO_POSE_MS,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => {
      if (finished) setPoseAnterior(null);
    });
  }, [pose, poseExibida, reduzirMovimento, fundido]);

  /* Poses decodificadas antes de precisarem: a primeira troca nao
     pisca. Falha de prefetch nao muda nada, a pose carrega na hora. */
  useEffect(() => {
    if (posesPreparadas) return;
    posesPreparadas = true;
    (Object.keys(ATIVOS_3D) as PoseGranabo[]).forEach((chave) => {
      try {
        Asset.fromModule(ATIVOS_3D[chave] as number).downloadAsync().catch(() => {});
      } catch {
        /* sem prefetch a pose carrega na hora, como antes */
      }
    });
  }, []);

  /* Mantém os nós nativos `Animated.add` e `interpolate` estáveis entre
     renders: recriá-los a cada troca de pose descartava o nó de entrada no
     meio do quadro e lançava `Illegal node ID set as an input for Animated.Add`
     no `NativeAnimatedNodesManager` do Android. */
  const nosAnimadosRef = useRef<{
    variante: VarianteGranabo3D;
    deslocamentoY: ReturnType<typeof Animated.add>;
    escala: Animated.AnimatedInterpolation<number>;
    escalaSombra: Animated.AnimatedInterpolation<number>;
    opacidadeSombra: Animated.AnimatedInterpolation<number>;
    escalaSombraFluida: Animated.AnimatedInterpolation<number>;
    opacidadeSombraFluida: Animated.AnimatedInterpolation<number>;
  } | null>(null);
  if (nosAnimadosRef.current?.variante !== variante) {
    const amplitudeY = variante === 'hero' ? -6 : variante === 'botao' ? -2.5 : -2;
    nosAnimadosRef.current = {
      variante,
      deslocamentoY: Animated.add(
        flutuacao.interpolate({ inputRange: [0, 1], outputRange: [0, amplitudeY] }),
        pulo.interpolate({ inputRange: [0, 1], outputRange: [0, variante === 'hero' ? -10 : -5] })
      ),
      escala: pulo.interpolate({
        inputRange: [0, 0.5, 1],
        outputRange: [1, 1.06, 1.03],
      }),
      escalaSombra: flutuacao.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 0.82],
      }),
      opacidadeSombra: flutuacao.interpolate({
        inputRange: [0, 1],
        outputRange: [0.55, 0.28],
      }),
      // Pixels do filme: abaixo do repouso ele ainda está chegando; acima, pulando.
      escalaSombraFluida: alturaFluida.interpolate({
        inputRange: [-55, -8, 0, 31],
        outputRange: [0.7, 1.04, 1, 0.78],
        extrapolate: 'clamp',
      }),
      opacidadeSombraFluida: alturaFluida.interpolate({
        inputRange: [-55, -8, 0, 31],
        outputRange: [0, 0.55, 0.55, 0.26],
        extrapolate: 'clamp',
      }),
    };
  }
  const { deslocamentoY, escala, escalaSombra, opacidadeSombra, escalaSombraFluida, opacidadeSombraFluida } = nosAnimadosRef.current;

  const diametroEsfera = variante === 'botao' ? tamanho : tamanho;
  const raio = diametroEsfera / 2;

  return (
    <View
      style={[
        styles.container,
        { width: tamanho, height: variante === 'hero' ? tamanho + 18 : tamanho },
        style,
      ]}
      pointerEvents="none"
    >
      {/* Esfera 3D com núcleo escuro e iluminação Cycles */}
      <Animated.View
        style={[
          styles.esferaWrap,
          {
            width: diametroEsfera,
            height: diametroEsfera,
            borderRadius: raio,
            transform: reduzirMovimento
              ? []
              : [{ translateY: deslocamentoY }, { scale: escala }],
          },
          variante === 'botao' && styles.esferaBotao,
          variante === 'avatar' && styles.esferaAvatar,
        ]}
      >
        {fluido ? (
          <GranaboFluido
            lado={diametroEsfera * 1.06}
            chegar={estado === 'saudacao' && !jaChegou.current}
            toques={pulsoInteracao}
            altura={alturaFluida}
          />
        ) : (
          <>
            {/* Pedestal esférico escuro interno: impede vazamento da linha da barra
                pelos recortes laterais do G e realça o vidro escuro 3D do núcleo */}
            <View
              style={[
                styles.nucleoFundo,
                {
                  width: diametroEsfera * 0.86,
                  height: diametroEsfera * 0.86,
                  borderRadius: (diametroEsfera * 0.86) / 2,
                },
                variante === 'botao' && styles.nucleoFundoBotao,
              ]}
            />
            <View style={{ width: diametroEsfera * 1.06, height: diametroEsfera * 1.06 }}>
              {/* Chave por quadro: ao virar "anterior", a camada continua montada,
                  e o filme não recomeça no meio do fundido. */}
              {(poseAnterior ? [poseAnterior, poseExibida] : [poseExibida]).map((quadro) => {
                const opacidade = quadro === poseExibida && poseAnterior ? fundido : 1;
                if (quadro === 'filmeAba') {
                  return (
                    <Animated.View key={quadro} style={[StyleSheet.absoluteFill, { opacity: opacidade }]}>
                      <ImagemAnimada
                        source={FILMES_3D[quadro].fonte}
                        placeholder={FILMES_3D[quadro].capa}
                        placeholderContentFit="contain"
                        contentFit="contain"
                        transition={0}
                        style={styles.filme}
                        accessible={false}
                      />
                    </Animated.View>
                  );
                }
                return (
                  <Animated.Image
                    key={quadro}
                    source={ATIVOS_3D[quadro]}
                    style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: opacidade }]}
                    resizeMode="contain"
                    fadeDuration={0}
                    accessible={false}
                  />
                );
              })}
            </View>
          </>
        )}
      </Animated.View>

      {/* Sombra projetada no chão para o palco 3D do modo hero */}
      {variante === 'hero' && (
        <Animated.View
          style={[
            styles.sombraChao,
            {
              width: tamanho * 0.58,
              height: Math.max(8, Math.round(tamanho * 0.09)),
              borderRadius: tamanho * 0.3,
              opacity: reduzirMovimento ? 0.45 : fluido ? opacidadeSombraFluida : opacidadeSombra,
              transform: reduzirMovimento ? [] : [{ scaleX: fluido ? escalaSombraFluida : escalaSombra }],
            },
          ]}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  esferaWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  esferaBotao: {
    borderRadius: 999,
    ...({ boxShadow: sombras.abaCentral } as any),
  },
  esferaAvatar: {
    borderRadius: 999,
  },
  nucleoFundo: {
    position: 'absolute',
    backgroundColor: theme.paper,
  },
  nucleoFundoBotao: {
    backgroundColor: '#041c22',
    borderWidth: 1,
    borderColor: menta(0.28),
  },
  filme: {
    width: '100%',
    height: '100%',
  },
  sombraChao: {
    marginTop: 4,
    backgroundColor: 'rgba(2, 12, 15, 0.72)',
  },
});
