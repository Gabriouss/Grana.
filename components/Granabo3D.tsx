import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, Platform, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Asset } from 'expo-asset';
import { Image as ImagemAnimada } from 'expo-image';
import { menta, sombras, theme } from '@/lib/theme';
import { useReducedMotion } from '@/lib/motion';

export type EstadoGranabo3D = 'saudacao' | 'repouso' | 'pensando' | 'feliz' | 'inclinado';
export type VarianteGranabo3D = 'hero' | 'botao' | 'avatar' | 'nav';

type PoseGranabo = 'frente' | 'piscando' | 'inclinado' | 'pensando' | 'feliz' | 'tresQuartos';
/** O que está desenhado: uma pose parada ou um dos dois filmes. */
type Quadro = PoseGranabo | 'filmeAba' | 'filmeSaudacao';

/* Pacote v3 opção B (21/12/2026): visor sem reflexo e brilho desfocado nos
   flancos. Poses a 512 px: o maior uso é 93 dp (326 px a 3,5x). Os arquivos
   antigos continuam em assets/granabo/ porque a landing ainda os usa. */
const ATIVOS_3D: Record<PoseGranabo, ImageSourcePropType> = {
  frente: require('@/assets/granabo/v3/granabo-frente.png'),
  piscando: require('@/assets/granabo/v3/granabo-piscando.png'),
  inclinado: require('@/assets/granabo/v3/granabo-inclinado.png'),
  pensando: require('@/assets/granabo/v3/granabo-pensando.png'),
  feliz: require('@/assets/granabo/v3/granabo-feliz.png'),
  tresQuartos: require('@/assets/granabo/v3/granabo-tres-quartos.png'),
};

/* Filmes em WebP animado. `Image` do React Native só anima WebP no Android com
   uma opção de build que fica desligada; `expo-image` anima nas três pontas.
   A pose parada segura o lugar enquanto o filme decodifica. */
const FILMES_3D = {
  /** Repouso na barra: 1,58 s em laço, já com flutuação e piscada. */
  filmeAba: { fonte: require('@/assets/granabo/v3/granabo-aba-loop.webp'), capa: ATIVOS_3D.frente },
  /** Giro de entrada do Granachat: toca uma vez e termina de frente. */
  filmeSaudacao: { fonte: require('@/assets/granabo/v3/granabo-saudacao.webp'), capa: ATIVOS_3D.tresQuartos },
} as const;
const SAUDACAO_MS = 1584;
/** De frente por um instante depois do giro, antes de inclinar. */
const PAUSA_APOS_SAUDACAO_MS = 400;
/** Se o filme não carregar, a saudação termina mesmo assim. */
const LIMITE_CARGA_SAUDACAO_MS = 1500;

/** Duracao do fundido entre expressoes. Piscada fica de fora: ela e um corte de ~150ms por natureza. */
const FUNDIDO_POSE_MS = 120;
/** Uma volta da dança: quatro passos, 100 batidas por minuto. */
const DANCA_MS = 2400;
const passo = (x: number, y: number, giro: number, sx = 1, sy = 1) => ({ transform: `translate(${x}%, ${y}%) rotate(${giro}deg) scale(${sx}, ${sy})` });
/** Balança para um lado e para o outro, com um pulo maior no terceiro passo. */
const PASSOS_CORPO = {
  '0%': passo(-9, 0, -11, 1.05, 0.94),
  '12.5%': passo(0, -8, 0, 0.98, 1.03),
  '25%': passo(9, 0, 11, 1.05, 0.94),
  '37.5%': passo(0, -8, 0, 0.98, 1.03),
  '50%': passo(-9, 0, -11, 1.05, 0.94),
  '62.5%': passo(0, -17, 0, 0.96, 1.05),
  '75%': passo(9, 0, 11, 1.07, 0.92),
  '87.5%': passo(0, -8, 0, 0.98, 1.03),
  '100%': passo(-9, 0, -11, 1.05, 0.94),
};
/** A sombra acompanha os pés e encolhe quando ele sai do chão. */
const PASSOS_SOMBRA = {
  '0%': passo(-14, 0, 0), '12.5%': passo(0, 0, 0, 0.84), '25%': passo(14, 0, 0), '37.5%': passo(0, 0, 0, 0.84),
  '50%': passo(-14, 0, 0), '62.5%': passo(0, 0, 0, 0.68), '75%': passo(14, 0, 0), '87.5%': passo(0, 0, 0, 0.84),
  '100%': passo(-14, 0, 0),
};
const danca = (passos: object) => ({
  animationKeyframes: passos, animationDuration: `${DANCA_MS}ms`, animationIterationCount: 'infinite',
  animationTimingFunction: 'ease-in-out', transformOrigin: '50% 100%',
}) as unknown as ViewStyle;

/** Quanto a pose "feliz" fica no ar depois de um toque no mascote. */
const FELIZ_APOS_TOQUE_MS = 900;

/**
 * Intervalo ate a proxima piscada: irregular (2,8 a 5,4s) em vez de metronomo de 3,6s,
 * e de vez em quando dupla. Piscada em intervalo fixo e o que mais denuncia "animacao em loop".
 */
function proximoIntervaloDePiscada() {
  return 2800 + Math.random() * 2600;
}

export interface Granabo3DProps {
  /** Tamanho em dp do mascote 3D (largura = altura). */
  tamanho?: number;
  /** Contexto visual onde o mascote aparece. */
  variante?: VarianteGranabo3D;
  /** Expressão/comportamento atual do mascote. */
  estado?: EstadoGranabo3D;
  /** Contador incremental para disparar um pulinho de reação (ex.: toque no mascote). */
  pulsoInteracao?: number;
  /** Parado em repouso: sem piscada nem flutuação, só reage a `estado` e a
      `pulsoInteracao`. Para onde o mascote fica sempre na tela. */
  quieto?: boolean;
  /** Dança em laço, no palco do chat fixo da web. Sem efeito no app instalado
      e com movimento reduzido; para sozinha com a aba fora de vista. */
  dancando?: boolean;
  style?: StyleProp<ViewStyle>;
}

// Uma vez por sessão basta: refazer a cada montagem pesava na abertura da conversa.
let posesPreparadas = false;

/**
 * Mascote Granabô 3D oficial (modelo Blender W3 + boca L3 em Cycles).
 *
 * Sustenta tanto a entrada animada 3D na tela vazia do Granachat quanto as
 * expressões reativas durante a conversa (repouso com piscadas naturais,
 * pensando ao consultar lançamentos e feliz ao responder ou ser acionado),
 * além do botão central elevado da barra de abas e dos avatares de navegação.
 */
export default function Granabo3D({
  tamanho = 64,
  variante = 'avatar',
  estado = 'repouso',
  pulsoInteracao = 0,
  quieto = false,
  dancando = false,
  style,
}: Granabo3DProps) {
  const reduzirMovimento = useReducedMotion();
  const [piscando, setPiscando] = useState(false);
  const [inclinadoRepouso, setInclinadoRepouso] = useState(false);
  const [saudacaoEmCurso, setSaudacaoEmCurso] = useState(estado === 'saudacao' && !reduzirMovimento);
  const [giroCarregado, setGiroCarregado] = useState(false);
  const [giroTerminou, setGiroTerminou] = useState(false);

  const flutuacao = useRef(new Animated.Value(0)).current;
  const pulo = useRef(new Animated.Value(0)).current;
  const haloPulso = useRef(new Animated.Value(0)).current;

  /* ── Saudação: o giro toca uma vez, para de frente e assenta inclinado ── */
  useEffect(() => {
    const vai = estado === 'saudacao' && !reduzirMovimento;
    setSaudacaoEmCurso(vai);
    setGiroCarregado(false);
    setGiroTerminou(false);
  }, [estado, reduzirMovimento]);
  useEffect(() => {
    if (!saudacaoEmCurso) return;
    const inicio = giroCarregado ? 0 : LIMITE_CARGA_SAUDACAO_MS;
    const tGiro = setTimeout(() => setGiroTerminou(true), inicio + SAUDACAO_MS);
    const tFim = setTimeout(() => setSaudacaoEmCurso(false), inicio + SAUDACAO_MS + PAUSA_APOS_SAUDACAO_MS);
    return () => {
      clearTimeout(tGiro);
      clearTimeout(tFim);
    };
  }, [saudacaoEmCurso, giroCarregado]);

  /* ── Pausa loops contínuos quando o app vai para segundo plano ────────── */
  const [appAtivo, setAppAtivo] = useState(() => !AppState?.currentState || AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState?.addEventListener?.('change', (s) => setAppAtivo(s === 'active'));
    return () => sub?.remove?.();
  }, []);

  /* ── Dança: começa quando o giro de entrada termina. O corpo é CSS (não gasta
     quadro de JS); a cara alterna entre feliz e de frente a cada volta ───── */
  const emDanca = Platform.OS === 'web' && dancando && appAtivo && !reduzirMovimento && !saudacaoEmCurso && estado !== 'pensando';
  const [caraFeliz, setCaraFeliz] = useState(true);
  useEffect(() => {
    if (!emDanca) return;
    setCaraFeliz(true);
    const t = setInterval(() => setCaraFeliz((v) => !v), DANCA_MS);
    return () => clearInterval(t);
  }, [emDanca]);

  /* ── Piscadas naturais e leve inclinação simpática em repouso ─────────── */
  useEffect(() => {
    if (!appAtivo || reduzirMovimento || saudacaoEmCurso || (estado !== 'repouso' && estado !== 'saudacao')) {
      setPiscando(false);
      setInclinadoRepouso(false);
      return;
    }
    // Piscada curta, em intervalo irregular, no destaque (hero). Na barra ela
    // já vem no filme em laço.
    if (variante !== 'hero' || quieto) return;

    let cancelado = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const agenda = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        if (!cancelado) fn();
      }, ms);
      timers.add(t);
    };
    let passo = 0;

    const piscar = (dupla: boolean) => {
      setPiscando(true);
      agenda(() => {
        setPiscando(false);
        if (dupla) {
          agenda(() => {
            setPiscando(true);
            agenda(() => setPiscando(false), 130);
          }, 170);
        }
      }, 150);
    };

    const proxima = () => {
      agenda(() => {
        passo += 1;
        piscar(Math.random() < 0.18);
        if (passo % 2 === 1) {
          agenda(() => {
            setInclinadoRepouso(true);
            agenda(() => setInclinadoRepouso(false), 1200);
          }, 150);
        }
        proxima();
      }, proximoIntervaloDePiscada());
    };
    proxima();

    return () => {
      cancelado = true;
      timers.forEach(clearTimeout);
      timers.clear();
    };
  }, [appAtivo, estado, quieto, reduzirMovimento, saudacaoEmCurso, variante]);

  /* ── Flutuação 3D contínua (hero) e pulso de consulta. Na barra ela já vem
     no filme em laço; somar as duas dobraria o balanço ─────────────────── */
  useEffect(() => {
    if (!appAtivo || reduzirMovimento) {
      flutuacao.setValue(0);
      haloPulso.setValue(0);
      return;
    }

    const deveFlutuar = (variante === 'hero' && !quieto) || estado === 'pensando';
    if (!deveFlutuar) {
      flutuacao.setValue(0);
      return;
    }

    const duracaoCiclo = estado === 'pensando' ? 900 : 2200;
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
  }, [appAtivo, estado, flutuacao, haloPulso, quieto, reduzirMovimento, variante]);

  /* ── Pulinho quando fica feliz ou recebe toque interativo ───────────────
     Nao pula na montagem: item de navegacao que ja nasce ativo (estado feliz)
     pulava a cada troca de tela, sem ninguem ter feito nada. */
  const primeiraRodadaPulo = useRef(true);
  useEffect(() => {
    const montagem = primeiraRodadaPulo.current;
    primeiraRodadaPulo.current = false;
    if (reduzirMovimento) {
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
  }, [estado, pulo, pulsoInteracao, reduzirMovimento]);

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
    if (saudacaoEmCurso) return giroTerminou ? 'frente' : 'filmeSaudacao';
    if (estado === 'pensando') return 'pensando';
    if (emDanca && !felizPorToque) return caraFeliz ? 'feliz' : 'frente';
    if (estado === 'feliz' || felizPorToque) return 'feliz';
    if (estado === 'inclinado') return 'inclinado';
    if (piscando) return 'piscando';
    if (inclinadoRepouso) return 'inclinado';
    if (estado === 'saudacao') return 'inclinado';
    // Fora de foco ou com movimento reduzido, a barra fica na pose parada.
    if (variante === 'botao' && appAtivo && !reduzirMovimento) return 'filmeAba';
    return 'frente';
  })();

  /* Fundido curto entre expressoes: a pose anterior fica por baixo enquanto a
     nova sobe. Trocar a fonte direto era um corte seco. Piscada e saudacao em
     quadros ficam de fora: sao cortes por natureza. */
  const [poseExibida, setPoseExibida] = useState<Quadro>(pose);
  const [poseAnterior, setPoseAnterior] = useState<Quadro | null>(null);
  const fundido = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (pose === poseExibida) return;
    const corte = reduzirMovimento || pose === 'piscando' || poseExibida === 'piscando' || saudacaoEmCurso;
    if (corte) {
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
  }, [pose, poseExibida, reduzirMovimento, saudacaoEmCurso, fundido]);

  /* Poses decodificadas antes de precisarem: a primeira piscada ou troca nao
     pisca de verdade. Falha de prefetch nao muda nada, a pose carrega na hora. */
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
     piscadas: recriá-los a cada `setPiscando` descartava o nó de entrada no
     meio do quadro e lançava `Illegal node ID set as an input for Animated.Add`
     no `NativeAnimatedNodesManager` do Android. */
  const nosAnimadosRef = useRef<{
    variante: VarianteGranabo3D;
    deslocamentoY: ReturnType<typeof Animated.add>;
    escala: Animated.AnimatedInterpolation<number>;
    escalaSombra: Animated.AnimatedInterpolation<number>;
    opacidadeSombra: Animated.AnimatedInterpolation<number>;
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
    };
  }
  const { deslocamentoY, escala, escalaSombra, opacidadeSombra } = nosAnimadosRef.current;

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
      <View style={emDanca && styles.dancaCorpo}>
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
            if (quadro === 'filmeAba' || quadro === 'filmeSaudacao') {
              return (
                <Animated.View key={quadro} style={[StyleSheet.absoluteFill, { opacity: opacidade }]}>
                  <ImagemAnimada
                    source={FILMES_3D[quadro].fonte}
                    placeholder={FILMES_3D[quadro].capa}
                    placeholderContentFit="contain"
                    contentFit="contain"
                    transition={0}
                    style={styles.filme}
                    onLoad={quadro === 'filmeSaudacao' ? () => setGiroCarregado(true) : undefined}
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
      </Animated.View>

      </View>

      {/* Sombra projetada no chão para o palco 3D do modo hero */}
      {variante === 'hero' && (
        <View style={emDanca && styles.dancaSombra}>
        <Animated.View
          style={[
            styles.sombraChao,
            {
              width: tamanho * 0.58,
              height: Math.max(8, Math.round(tamanho * 0.09)),
              borderRadius: tamanho * 0.3,
              opacity: reduzirMovimento ? 0.45 : opacidadeSombra,
              transform: reduzirMovimento ? [] : [{ scaleX: escalaSombra }],
            },
          ]}
        />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  dancaCorpo: danca(PASSOS_CORPO),
  dancaSombra: danca(PASSOS_SOMBRA),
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
