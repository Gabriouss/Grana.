import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { Asset } from 'expo-asset';
import { Image as ImagemAnimada, type ImageStyle } from 'expo-image';

/* Animação 3D contínua do Granachat (24/12/2026). Todos os filmes têm 30
   quadros por segundo e o mesmo enquadramento; chegada, laço e toque começam e
   terminam no mesmo quadro neutro, por isso trocam sem fundido. */
const QUADRO_MS = 1000 / 30;
const FILMES = {
  chegada: { fonte: require('@/assets/granabo/v3/fluido/granabo-chegada.webp'), quadros: 43 },
  parado: { fonte: require('@/assets/granabo/v3/fluido/granabo-parado.webp'), quadros: 157 },
  toque: { fonte: require('@/assets/granabo/v3/fluido/granabo-toque.webp'), quadros: 34 },
  /* Pontes: levam da pose do laço naquele quadro até a neutra, onde o toque começa. */
  ponte12: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-012.webp'), quadros: 4 },
  ponte21: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-021.webp'), quadros: 6 },
  ponte30: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-030.webp'), quadros: 6 },
  ponte39: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-039.webp'), quadros: 6 },
  ponte48: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-048.webp'), quadros: 6 },
  ponte57: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-057.webp'), quadros: 6 },
  ponte66: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-066.webp'), quadros: 6 },
  ponte75: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-075.webp'), quadros: 3 },
  ponte84: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-084.webp'), quadros: 3 },
  ponte93: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-093.webp'), quadros: 4 },
  ponte102: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-102.webp'), quadros: 6 },
  ponte111: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-111.webp'), quadros: 6 },
  ponte120: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-120.webp'), quadros: 6 },
  ponte129: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-129.webp'), quadros: 4 },
  ponte138: { fonte: require('@/assets/granabo/v3/fluido/granabo-ponte-138.webp'), quadros: 3 },
} as const;
type Filme = keyof typeof FILMES;

const CAPA = require('@/assets/granabo/v3/granabo-frente.png');
const SAIDAS = [12, 21, 30, 39, 48, 57, 66, 75, 84, 93, 102, 111, 120, 129, 138];
/** Nestas pontas o laço já está na pose neutra: vai direto ao toque. */
const NEUTRO_ATE = 4;
const NEUTRO_DESDE = 147;
/** Filme que não carregar neste prazo é pulado; o que está na tela continua. */
const LIMITE_CARGA_MS = 1500;

/** Tela dos filmes: 456 x 540, com o corpo na escala da pose de 432 px. */
const LARGURA = 456 / 432;
const ALTURA = 540 / 432;

/* Altura da base do corpo em pixels do filme (altura.json do Editor), para a
   sombra acompanhar. O laço é uma senoide pura de dois ciclos. */
const SUBIDA_LACO = 7.4;
const ALTURAS: Partial<Record<Filme, [quadro: number, altura: number][]>> = {
  chegada: [[0, -55], [6, -21], [9, 5], [13, 21], [16, 14], [19, 1], [23, -7], [29, 0], [33, 3.5], [42, 0]],
  toque: [[0, 0], [6, -7.4], [8, 0], [14, 30.7], [21, 0], [24, -5.3], [29, 0.8], [33, 0]],
};

/** De onde o laço sai para o toque: quanto falta e por qual ponte. */
export function saidaDoLaco(passadosMs: number): { esperaMs: number; proximo: Filme } {
  const total = FILMES.parado.quadros;
  const posicao = Math.max(0, passadosMs) / QUADRO_MS % total;
  const quadro = Math.floor(posicao);
  if (quadro <= NEUTRO_ATE || quadro >= NEUTRO_DESDE) return { esperaMs: 0, proximo: 'toque' };
  const saida = SAIDAS.find((s) => s >= quadro);
  // O quadro de saída fica inteiro na tela: a ponte já começa no seguinte.
  const troca = saida === undefined ? NEUTRO_DESDE : saida + 1;
  return { esperaMs: (troca - posicao) * QUADRO_MS, proximo: saida === undefined ? 'toque' : `ponte${saida}` as Filme };
}

let filmesPreparados = false;
/** Só na web: o conteúdo de cada filme, para tocar de novo desde o começo. */
const naMemoria: Partial<Record<Filme, Blob>> = {};
/** Toque e pontes entram na memória depois que o laço já está na tela. */
function prepararFilmes() {
  if (filmesPreparados) return;
  filmesPreparados = true;
  (Object.keys(FILMES) as Filme[]).forEach(async (nome) => {
    try {
      const arquivo = Asset.fromModule(FILMES[nome].fonte as number);
      if (Platform.OS !== 'web') {
        await arquivo.downloadAsync();
        return;
      }
      const resposta = await fetch(arquivo.uri);
      if (resposta.ok) naMemoria[nome] = await resposta.blob();
    } catch {
      /* sem preparo o filme carrega na hora */
    }
  });
}

interface FilmeNaTelaProps { filme: Filme; aoCarregar: () => void; style: ImageStyle }

/* O Safari trata o mesmo endereço como a mesma imagem: um filme já tocado
   voltava parado no último quadro. Por isso cada exibição tem endereço próprio. */
function FilmeNaTela({ filme, aoCarregar, style }: FilmeNaTelaProps) {
  const [endereco] = useState(() => {
    const conteudo = naMemoria[filme];
    return conteudo ? URL.createObjectURL(conteudo) : null;
  });
  useEffect(() => () => {
    if (endereco) URL.revokeObjectURL(endereco);
  }, [endereco]);
  return (
    <ImagemAnimada
      source={endereco ? { uri: endereco } : FILMES[filme].fonte}
      contentFit="contain"
      transition={0}
      onLoad={aoCarregar}
      style={style}
      accessible={false}
    />
  );
}

interface Cena { filme: Filme; vez: number }

interface GranaboFluidoProps {
  /** Lado, em dp, da pose parada que o filme substitui. */
  lado: number;
  /** Começa pela chegada; sem isso, começa direto no laço. */
  chegar: boolean;
  /** Contador: cada aumento toca a reação ao toque. */
  toques: number;
  /** Altura do corpo em pixels do filme, para quem desenha a sombra. */
  altura: Animated.Value;
}

export default function GranaboFluido({ lado, chegar, toques, altura }: GranaboFluidoProps) {
  /* A última cena é a atual. A anterior fica embaixo só até a nova carregar,
     para nunca haver um quadro vazio. */
  const [cenas, setCenas] = useState<Cena[]>([{ filme: chegar ? 'chegada' : 'parado', vez: 0 }]);
  const [carregada, setCarregada] = useState(-1);
  const atual = cenas[cenas.length - 1];
  const rodando = carregada === atual.vez;
  const inicioRef = useRef(0);
  const toquePendente = useRef(false);
  const esperaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const ir = useCallback((filme: Filme) => {
    setCenas((antes) => {
      const ultima = antes[antes.length - 1];
      return [ultima, { filme, vez: ultima.vez + 1 }];
    });
  }, []);

  const aoCarregar = (cena: Cena) => {
    if (cena.vez !== atual.vez || rodando) return;
    inicioRef.current = Date.now();
    setCarregada(cena.vez);
    setCenas([cena]);
  };

  /* Filme que não abre: a chegada, a ponte e o toque cedem lugar ao laço. Se
     nem o laço abrir, fica o que já estava na tela, ou a pose parada. */
  useEffect(() => {
    if (rodando || atual.filme === 'parado') return;
    const t = setTimeout(() => {
      // Com o laço ainda rodando embaixo, basta desistir do filme novo.
      if (cenas[0].filme === 'parado') setCenas([cenas[0]]);
      else ir('parado');
    }, LIMITE_CARGA_MS);
    return () => clearTimeout(t);
  }, [atual, cenas, rodando, ir]);

  // Antes de ele aparecer, a sombra também não aparece.
  useEffect(() => {
    if (chegar) altura.setValue(ALTURAS.chegada![0][1]);
    // Só na montagem: depois disso quem manda é o filme.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sairDoLaco = useCallback(() => {
    if (esperaRef.current) return;
    const { esperaMs, proximo } = saidaDoLaco(Date.now() - inicioRef.current);
    esperaRef.current = setTimeout(() => {
      esperaRef.current = null;
      ir(proximo);
    }, esperaMs);
  }, [ir]);
  useEffect(() => () => {
    if (esperaRef.current) clearTimeout(esperaRef.current);
  }, []);

  useEffect(() => {
    if (!rodando) return;
    const { filme } = atual;
    const nativo = { useNativeDriver: Platform.OS !== 'web' };
    const duracao = FILMES[filme].quadros * QUADRO_MS;

    let movimento: Animated.CompositeAnimation;
    if (filme === 'parado') {
      const meioCiclo = { duration: duracao / 4, easing: Easing.inOut(Easing.sin), ...nativo };
      altura.setValue(0);
      movimento = Animated.loop(Animated.sequence([
        Animated.timing(altura, { toValue: SUBIDA_LACO, ...meioCiclo }),
        Animated.timing(altura, { toValue: 0, ...meioCiclo }),
      ]));
    } else {
      const marcos = ALTURAS[filme];
      const passo = (toValue: number, duration: number) => Animated.timing(altura, { toValue, duration, easing: Easing.inOut(Easing.sin), ...nativo });
      if (marcos) {
        altura.setValue(marcos[0][1]);
        movimento = Animated.sequence(marcos.slice(1).map(([quadro, valor], i) => passo(valor, (quadro - marcos[i][0]) * QUADRO_MS)));
      } else {
        movimento = passo(0, duracao);
      }
    }
    movimento.start();

    if (filme === 'parado') {
      prepararFilmes();
      if (toquePendente.current) {
        toquePendente.current = false;
        sairDoLaco();
      }
      return () => movimento.stop();
    }
    const t = setTimeout(() => {
      const toca = filme.startsWith('ponte') || toquePendente.current;
      toquePendente.current = false;
      ir(toca ? 'toque' : 'parado');
    }, duracao);
    return () => {
      clearTimeout(t);
      movimento.stop();
    };
  }, [altura, atual, ir, rodando, sairDoLaco]);

  /* Toque: durante a chegada, espera ela assentar; durante a própria reação,
     não empilha outra. */
  const toquesVistos = useRef(toques);
  useEffect(() => {
    if (toques === toquesVistos.current) return;
    toquesVistos.current = toques;
    if (atual.filme === 'parado' && rodando) sairDoLaco();
    else if (atual.filme === 'chegada' || atual.filme === 'parado') toquePendente.current = true;
  }, [atual, rodando, sairDoLaco, toques]);

  const largura = lado * LARGURA;
  const alturaTela = lado * ALTURA;
  return (
    <View style={{ width: lado, height: lado }}>
      {/* A chegada nasce do transparente; só o laço precisa da pose de espera. */}
      {carregada < 0 && atual.filme === 'parado' && (
        <Image source={CAPA} style={[StyleSheet.absoluteFill, styles.cheio]} resizeMode="contain" fadeDuration={0} accessible={false} />
      )}
      {cenas.map((cena) => (
        <FilmeNaTela
          key={cena.vez}
          filme={cena.filme}
          aoCarregar={() => aoCarregar(cena)}
          style={{ position: 'absolute', width: largura, height: alturaTela, left: (lado - largura) / 2, top: (lado - alturaTela) / 2 }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cheio: { width: '100%', height: '100%' },
});
