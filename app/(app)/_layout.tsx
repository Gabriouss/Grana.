import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { Animated, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import TabBlurTarget, { type RegisterTabBlur, type TabBlurRef } from '@/components/TabBlurTarget';
import { BlurDasAbas } from '@/components/TabBarBlur';
import CamadaVidro from '@/components/CamadaVidro';
import IconeGrana, { type NomeIconeGrana } from '@/components/IconeGrana';
import CenaAnimada from '@/components/CenaAnimada';
import { acaoInicialPendente, acaoParaParams, parseDeepLink, type AcaoDeepLink } from '@/lib/deep-links';
import { theme, spacing, sombras } from '@/lib/theme';
import { ReservaDaBarra, useTabBarInset } from '@/lib/tab-bar';
import { useKeyboardHeight } from '@/lib/teclado';
import { useBreakpoint } from '@/lib/breakpoints';
import { ALTURA_FAIXA_TOPO, larguraDoPainel, PainelLateral, RESPIRO_MOLDURA } from '@/lib/painel-lateral';
import { pedirTopoDaInicio } from '@/lib/topo-da-inicio';
import { ABA_INICIO, nomeDaAba, ROTA_INICIO } from '@/lib/rota-inicio';
import { WalletProvider } from '@/lib/wallet-context';
import AppPressable from '@/components/AppPressable';
import Granabo3D from '@/components/Granabo3D';
import GranaboFlutuante from '@/components/GranaboFlutuante';
import SideNav, { type ItemNav } from '@/components/SideNav';
import Granachat from '@/components/Granachat';
import { BlocosEmDestaque } from '@/components/SuperficieVidro';
import { ABA_ATIVA, UI_OUT_CSS, useReducedMotion } from '@/lib/motion';

/* expo-router não reexporta o tipo de `tabBar` publicamente (ele vive numa
   cópia interna do react-navigation dentro do próprio pacote) — em vez de um
   import profundo e frágil, o tipo é extraído da própria prop do `<Tabs>`. */
type TabBarProps = NonNullable<ComponentProps<typeof Tabs>['tabBar']> extends (props: infer P) => any ? P : never;

/* As SEIS rotas principais da barra. O par outline/preenchido existe porque o estado
   ativo não pode depender só de cor: preenchimento é a segunda pista, e é a
   que continua legível pra quem não distingue bem menta de cinza-esverdeado.
    O Granachat não está aqui de propósito — ele não é rota, é uma janela
    flutuante, e o botão dele entra injetado no meio da fileira (ver o
    `destaque`, no índice 3).
   Nomenclatura: **Granabô** é o assistente (o personagem, e o que a copy
   mostra); **Granachat** é a janela de conversa com ele. */
/* Ordem das abas na barra. Serve só pra decidir a DIREÇÃO da entrada da cena
   (ir pra uma aba à direita traz a tela da direita) — a navegação em si
   continua vindo do `state.routes`. Telas fora da barra (perfil) caem no -1 e
   entram sem direção, que é o correto: elas não têm posição na fileira. */
const ORDEM_ABAS = ['index', 'lancamentos', 'credito', 'contas', 'graficos', 'desafios'];

const ICONS: Record<string, NomeIconeGrana> = {
  index: 'inicio',
  lancamentos: 'carteira',
  credito: 'credito',
  contas: 'boleto',
  graficos: 'grafico',
  desafios: 'trofeu',
};

/* `index` e `inicio` são a mesma tela: só a que vale nesta plataforma vira aba. */
const ROTA_SEM_ABA = ABA_INICIO === 'index' ? 'inicio' : 'index';
const ehAbaDaBarra = (rota: string) => rota !== ROTA_SEM_ABA && !!ICONS[nomeDaAba(rota)];

/* Preenchimento do ícone ativo, igual ao da prévia 2.2.1 aprovada: o traço
   fica menta cheio e o miolo ganha um véu menta. É a segunda pista do estado
   ativo, além da cor e da pílula. */
const PREENCHIMENTO_ATIVO = 'rgba(174,255,227,0.20)';


/**
 * Barra flutuante "vidro líquido", 100% customizada em vez de estilizar a
 * BottomTabBar padrão do React Navigation via tabBarStyle/tabBarItemStyle.
 * A versão anterior (só com tabBarStyle) ficava com os ícones em alturas
 * levemente diferentes entre si — a barra padrão reserva espaço para rótulo
 * mesmo com tabBarShowLabel:false, e cada plataforma resolve esse espaço
 * residual de um jeito, o que "desalinha" os ícones. Desenhando a barra do
 * zero (uma `View` em linha, todos os itens com a mesma altura fixa e
 * `alignItems:'center'`), o alinhamento deixa de depender de nenhum cálculo
 * interno de terceiros.
 */
function FloatingTabBar({ state, descriptors, navigation, alvosDoBlur, sinalDoChat, onAlternarChat, onMedirReserva }:
  TabBarProps & {
    alvosDoBlur: Record<string, TabBlurRef>;
    sinalDoChat: SinalDoChat;
    onAlternarChat: () => void;
    onMedirReserva: (reserva: number) => void;
  }) {
  const { margem } = useTabBarInset();
  const { width: larguraJanela, height: alturaJanela } = useWindowDimensions();
  /* Com o teclado aberto, a barra sai de cena, como faz o `tabBarHideOnKeyboard`
     do navegador, que não vale para esta barra própria. No Android a janela
     encolhe para o teclado e a barra, presa à base, subia junto: na busca de
     Lançamentos ela e o Granabô cobriam o resultado que a pessoa acabou de
     buscar (achado W3, 18/09/2026). Fica montada, só invisível, para o vidro
     não ser recriado a cada tecla; a medição abaixo ignora altura zero, então a
     reserva do Granachat continua a da barra visível. */
  const alturaTeclado = useKeyboardHeight();
  const tecladoAberto = Platform.OS !== 'web' && alturaTeclado > 0;

  /* Quanto a barra ocupa, medido do ponto mais alto dela (o disco do Granabô
     passa da pílula) até a base da tela. O Granachat usa isso para parar acima
     da barra com o teclado fechado, em vez de repetir aqui a altura da barra
     e a margem na mão. É uma DISTÂNCIA até a base, e não uma posição, porque
     ela não muda quando o sistema encolhe a tela para o teclado: a barra
     acompanha a base. */
  const envoltorioRef = useRef<View | null>(null);
  const pilulaRef = useRef<View | null>(null);
  const discoRef = useRef<View | null>(null);
  const medirReserva = useCallback(() => {
    const medir = (ref: RefObject<View | null>) =>
      new Promise<{ y: number; altura: number } | null>((resolver) => {
        if (!ref.current) return resolver(null);
        ref.current.measureInWindow((_x, y, _largura, altura) =>
          resolver(altura > 0 ? { y, altura } : null)
        );
      });
    Promise.all([medir(envoltorioRef), medir(pilulaRef), medir(discoRef)]).then(
      ([envoltorio, pilula, disco]) => {
        if (!envoltorio) return;
        const topos = [pilula?.y, disco?.y].filter((y): y is number => typeof y === 'number');
        const topo = topos.length ? Math.min(...topos) : envoltorio.y;
        onMedirReserva(Math.max(envoltorio.y + envoltorio.altura - topo, 0));
      }
    );
  }, [onMedirReserva]);
  useEffect(() => {
    medirReserva();
  }, [larguraJanela, alturaJanela, margem, medirReserva]);

  return (
    <View
      ref={envoltorioRef}
      onLayout={medirReserva}
      style={[styles.floatWrap, { pointerEvents: 'box-none' }, tecladoAberto && { display: 'none' }]}
    >
      <View ref={pilulaRef} style={[styles.tabBar, { marginBottom: margem }]}>
        {/* O vidro (Vidro B, Design System 2.2.1) mora numa camada própria,
            recortada na pílula, em vez de ser o fundo do container. Duas razões, as duas visíveis: (1) o container
            tinha `backgroundColor` semiopaco E a camada de vidro repetia o mesmo
            tom por cima — somadas davam ~88% de opacidade, e o desfoque existia
            mas não tinha o que mostrar, que era o sintoma de "o blur não borra
            nada"; agora o tom sai só daqui, uma vez. (2) recortar aqui deixa o
            container com `overflow: visible`, sem o qual o botão central
            elevado seria cortado pela borda da pílula. */}
        <CamadaVidro raio={999} nativo="tinta" recuoEspecular={28}>
          {/* No nativo o desfoque é o do BlurView, com a tela ativa como alvo.
              O véu `tinta` da camada devolve a cor petróleo da marca sem fechar
              o desfoque. Com transparência reduzida a camada não monta isto e
              fica no petróleo sólido. */}
          {Platform.OS !== 'web' && <BlurDasAbas alvos={alvosDoBlur} ativa={state.routes[state.index].key} />}
        </CamadaVidro>

        {/* O botão do Granabô é o único item que NÃO é rota: ele abre o
            Granachat por cima da tela atual. Fica sobre a barra, fora da divisão
            dos seis destinos, para preservar o contexto e os alvos de toque. */}
        {state.routes
          .filter((route) => ehAbaDaBarra(route.name))
          .flatMap((route, posicao) => {
            const index = state.routes.indexOf(route);
            const { options } = descriptors[route.key];
            const focused = state.index === index;
            const label = options.title ?? route.name;

            function onPress() {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }

            /* O Granabô é injetado no MEIO da fileira, no índice 3, e não
               posicionado por cima dela. Ficar por fora exigiria casar a
               posição absoluta com a altura da barra na mão, e foi assim que
               ele apareceu solto acima da barra, com um vão no meio. Dentro da
               fileira, o próprio flex resolve em qualquer altura de barra. */
            const destaque =
              posicao === 3 ? (
                <BotaoGranabo key="granabo" sinal={sinalDoChat} onPress={onAlternarChat} discoRef={discoRef} />
              ) : null;

            return [
              destaque,
              <TabButton
                key={route.key}
                icone={ICONS[nomeDaAba(route.name)]}
                focused={focused}
                label={label}
                onPress={onPress}
              />,
            ];
          })}
      </View>
    </View>
  );
}

/**
 * Um botão de aba, com a pílula ativa animada (fade + escala) em vez de
 * aparecer/sumir de uma vez, e o ripple do Android desligado — sem isso o
 * Pressable desenha um destaque retangular padrão do sistema por cima da
 * pílula circular, que é o "quadrado grosseiro" visto ao trocar de aba.
 */
function TabButton({
  icone,
  focused,
  label,
  onPress,
}: {
  icone: NomeIconeGrana;
  focused: boolean;
  label: string;
  onPress: () => void;
}) {
  const anterior = useRef(focused);
  const ultimoToque = useRef(0);
  const progress = useRef(new Animated.Value(focused ? 1 : 0)).current;
  const reduzirMovimento = useReducedMotion();

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const mudou = anterior.current !== focused;
    anterior.current = focused;
    if (reduzirMovimento) {
      progress.stopAnimation();
      progress.setValue(focused ? 1 : 0);
      return;
    }
    /* Criticamente amortecida (`bounciness: 0`): a troca de aba não é um gesto
       com inércia, é um toque discreto — sobressalto aqui vira ruído. O quique
       fica reservado pro que o dedo de fato arremessa. */
    if (!mudou) return;
    Animated.spring(progress, {
      toValue: focused ? 1 : 0,
      useNativeDriver: true,
      isInteraction: false,
      speed: 48,
      bounciness: 0,
    }).start();
  }, [focused, progress, reduzirMovimento]);

  const web = Platform.OS === 'web';
  const transicao = web && !reduzirMovimento ? {
    transitionProperty: 'transform, opacity',
    transitionDuration: `${ABA_ATIVA.ms}ms`,
    transitionTimingFunction: UI_OUT_CSS,
  } as any : null;
  const color = focused ? theme.accent2 : theme.inkFaint;

  return (
    <AppPressable
      onPressIn={() => {
        if (Platform.OS !== 'web' && !focused) {
          ultimoToque.current = Date.now();
          onPress();
        }
      }}
      onPress={() => {
        if (Date.now() - ultimoToque.current < 450) {
          ultimoToque.current = 0;
          return;
        }
        onPress();
      }}
      accessibilityRole="tab"
      accessibilityState={focused ? { selected: true } : {}}
      accessibilityLabel={label}
      tatil="toque"
      style={styles.tabItem}
      scaleOnPress={false}
      /* O ripple era `transparent` — o retângulo padrão do sistema vazava por
         cima da pílula circular ativa (o "quadrado grosseiro" ao trocar de
         aba). Zerar resolvia o visual removendo o retorno tátil que todo
         usuário de Android espera de um toque. `borderless` + `radius` recorta
         o ripple no mesmo círculo da pílula: some o vazamento E o feedback
         volta. */
      android_ripple={{ color: theme.hover, borderless: true, radius: 20 }}
    >
      <View style={styles.iconWrap}>
        <Animated.View
          style={[
            styles.iconWrapActive,
            transicao,
            web ? { opacity: focused ? 1 : 0, transform: [{ scale: focused ? 1 : 0.7 }] } :
            { opacity: progress, transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] },
          ]}
        />
        <Animated.View style={[transicao, { transform: [{ translateY: web
          ? (focused ? ABA_ATIVA.y : 0)
          : progress.interpolate({ inputRange: [0, 1], outputRange: [0, ABA_ATIVA.y] }) }] }]}>
          <IconeGrana nome={icone} tamanho={21} cor={color} preenchimento={focused ? PREENCHIMENTO_ATIVO : 'none'} />
        </Animated.View>
      </View>
    </AppPressable>
  );
}

/**
 * O botão do Granabô: o único destino que não é uma aba comum.
 *
 * Ele é a ação primária da barra, então segue a regra que o resto do produto
 * já usa pra ação primária (menta sólida, tinta petróleo por cima) em vez de
 * inventar um tratamento próprio. O que o diferencia é a elevação: o disco
 * ultrapassa a aresta superior da pílula, e é essa saliência — não a cor
 * sozinha — que o marca como "o de fora da fileira" mesmo pra quem vê a barra
 * em escala de cinza.
 */
/** Liga o "conversa aberta" ao botão central sem passar pela barra de abas. */
type SinalDoChat = RefObject<{ aberto: boolean; avisar?: (aberto: boolean) => void }>;

function BotaoGranabo({
  sinal,
  onPress,
  discoRef,
}: {
  sinal: SinalDoChat;
  onPress: () => void;
  discoRef: RefObject<View | null>;
}) {
  /* Só o botão desenha quando a conversa abre ou fecha. Antes o estado passava
     pela barra inteira, e com ela o navegador e as telas (22/12/2026). */
  const [ativo, setAtivo] = useState(sinal.current.aberto);
  useEffect(() => {
    const canal = sinal.current;
    canal.avisar = setAtivo;
    setAtivo(canal.aberto);
    return () => { if (canal.avisar === setAtivo) canal.avisar = undefined; };
  }, [sinal]);
  const pressao = useRef(new Animated.Value(0)).current;
  const reduzirMovimento = useReducedMotion();

  const animarPara = (valor: number) => {
    if (reduzirMovimento) {
      pressao.setValue(valor);
      return;
    }
    Animated.spring(pressao, {
      toValue: valor,
      useNativeDriver: Platform.OS !== 'web',
      speed: 44,
      bounciness: 0,
    }).start();
  };

  return (
    <AppPressable
      onPress={onPress}
      tatil="toque"
      acaoNoToque
      /* Resposta no toque, não na soltura: a escala começa a ceder no
         `pressIn`. Esperar o `onPress` pra dar sinal é o que faz um botão
         parecer morto por 100ms. */
      onPressIn={() => animarPara(1)}
      onPressOut={() => animarPara(0)}
      /* `button`, não `tab`: ele não leva a uma tela, abre uma janela sobre a
         atual. `expanded` é o que conta pro leitor de tela que a conversa
         está aberta — e que tocar de novo fecha. */
      accessibilityRole="button"
      accessibilityState={{ expanded: ativo }}
      accessibilityLabel={ativo ? 'Fechar conversa com o Granabô' : 'Abrir conversa com o Granabô'}
      style={styles.destaqueSlot}
      scaleOnPress={false}
      android_ripple={{ color: 'rgba(5,34,41,0.16)', borderless: true, radius: 37 }}
    >
      <Animated.View
        ref={discoRef}
        style={[
          styles.destaqueDisco,
          { transform: [{ scale: pressao.interpolate({ inputRange: [0, 1], outputRange: [1, 0.94] }) }] },
        ]}
      >
        <Granabo3D tamanho={74} variante="botao" estado={ativo ? 'feliz' : 'repouso'} />
      </Animated.View>
    </AppPressable>
  );
}

/**
 * Roteia os deep links de atalho (grana://add-tx, safe-to-spend) para
 * a Home, que é quem tem os modais de lançamento.
 * Fica aqui, dentro da área logada, e não no layout raiz: um atalho só faz
 * sentido depois da sessão existir, e o layout raiz já usa o mesmo canal de
 * Linking para os links de confirmação de e-mail (parseDeepLink devolve null
 * para esses, então os dois convivem sem disputar a URL).
 */
function useAtalhosDeepLink() {
  const router = useRouter();

  useEffect(() => {
    function navegar(acao: AcaoDeepLink) {
      if (acao.tipo === 'add-credit') {
        router.push('/(app)/credito?novaCompra=1');
        return;
      }
      if (acao.tipo === 'add-bill') {
        router.push('/(app)/contas?novaConta=1');
        return;
      }
      if (acao.tipo === 'bills') {
        router.push('/(app)/contas');
        return;
      }
      router.push({ pathname: ROTA_INICIO, params: acaoParaParams(acao) });
    }

    if (Platform.OS === 'web') {
      function tratar(url: string | null) {
        const acao = url ? parseDeepLink(url) : null;
        if (acao) navegar(acao);
      }
      Linking.getInitialURL().then(tratar);
      const sub = Linking.addEventListener('url', ({ url }) => tratar(url));
      return () => sub.remove();
    }

    /* Nativo: só a URL INICIAL, e só quando o roteador a perdeu.
     *
     * O app aberto pelo widget chegava aqui sem nada: o expo-router desiste de
     * esperar a URL inicial do Android depois de 150ms e cai na rota raiz (ver
     * `acaoInicialPendente` em lib/deep-links.ts). Aqui a mesma pergunta é
     * feita sem prazo. O evento 'url' de app já aberto NÃO é escutado neste
     * lado: aquele caminho não tem prazo nenhum no roteador, e um segundo
     * ouvinte abriria o mesmo formulário duas vezes. */
    let cancelado = false;
    Linking.getInitialURL().then((url) => {
      if (cancelado) return;
      const acao = acaoInicialPendente(url);
      if (acao) navegar(acao);
    });
    return () => {
      cancelado = true;
    };
  }, [router]);
}

/* Destinos da barra lateral, na mesma ordem da barra do celular — trocar de
   formato de navegação não deveria trocar a ordem mental dos destinos.
   "Perfil" continua no rodapé, separado, porque é configuração e não um
   destino de uso diário. */
const ITENS_LATERAIS: ItemNav[] = [
  { rota: 'index', rotulo: 'Início', icone: 'inicio' },
  { rota: 'lancamentos', rotulo: 'Débito e Pix', icone: 'carteira' },
  { rota: 'credito', rotulo: 'Crédito', icone: 'credito' },
  { rota: 'assistente', rotulo: 'Granabô', icone: 'chat' },
  { rota: 'contas', rotulo: 'Boletos', icone: 'boleto' },
  { rota: 'graficos', rotulo: 'Gráficos', icone: 'grafico' },
  { rota: 'desafios', rotulo: 'Desafios', icone: 'trofeu' },
];

const RODAPE_LATERAL: ItemNav[] = [{ rota: 'perfil', rotulo: 'Perfil', icone: 'perfil' }];

const OPCOES_ABAS_FUNDO = {
  headerShown: false,
  freezeOnBlur: true,
  lazy: true,
  tabBarPosition: 'bottom',
} as const;

const OPCOES_ABAS_LATERAL = {
  headerShown: false,
  freezeOnBlur: true,
  lazy: true,
  tabBarPosition: 'left',
} as const;

export default function AppTabsLayout() {
  useAtalhosDeepLink();

  return (
    <WalletProvider>
      <AbasEmJavaScript />
    </WalletProvider>
  );
}

/**
 * Navegação desenhada em JavaScript — barra flutuante no compacto, trilho
 * lateral a partir de 768px.
 *
 * Já existiu uma variante com `expo-router/unstable-native-tabs` (abas de
 * verdade do sistema, UIKit/Navigation Bar) em builds reais, com esta barra
 * reservada só pra web e Expo Go. Foi abandonada: a API é experimental (o
 * próprio nome já avisa) e, quando o componente Fabric falha ao (re)montar,
 * NADA renderiza e NENHUM erro sobe pro JavaScript — tela branca muda. Já
 * aconteceu duas vezes, a segunda numa build de release de verdade, bem no
 * momento em que o Android recria a Activity ao voltar do desbloqueio por
 * digital. Preferível perder um pouco do acabamento nativo (ripple/Material
 * puro) a correr esse risco de novo — esta barra em JS agora é usada em
 * QUALQUER runtime não-web: build de release, dev build e Expo Go. */
function AbasEmJavaScript() {
  const [targets, setTargets] = useState<Record<string, TabBlurRef>>({});
  const register = useCallback<RegisterTabBlur>((key, target) => {
    setTargets(previous => {
      if (previous[key]?.current === target?.current) return previous;
      const next = { ...previous };
      if (target) next[key] = target;
      else delete next[key];
      return next;
    });
  }, []);
  const { temBarraLateral, ehAmplo, largura } = useBreakpoint();
  const [chatAberto, setChatAberto] = useState(false);
  /* Granachat parado à direita quando a janela tem largura de sobra. Ele cobre
     a área das abas (não entra na linha delas) para a faixa do topo atravessar
     a janela inteira; quem abre o espaço são as réguas das telas, que leem a
     mesma largura pelo `PainelLateral`. */
  const painel = Platform.OS === 'web' && temBarraLateral ? larguraDoPainel(largura) : 0;
  const lugarFixo = useMemo(
    () => (painel > 0 ? { largura: painel, topo: ALTURA_FAIXA_TOPO + RESPIRO_MOLDURA, margem: RESPIRO_MOLDURA } : null),
    [painel]
  );
  /* Ao cruzar a largura limite a conversa é a mesma. A janela só fica aberta
     se houver resposta em andamento, para não derrubar o pedido no meio. */
  const respostaEmAndamento = useRef(false);
  const [eraFixo, setEraFixo] = useState(painel > 0);
  if (eraFixo !== painel > 0) {
    setEraFixo(painel > 0);
    setChatAberto(painel === 0 && respostaEmAndamento.current);
  }
  const alternarChat = useCallback(() => setChatAberto((v) => !v), []);
  const sinalDoChat = useRef<{ aberto: boolean; avisar?: (aberto: boolean) => void }>({ aberto: false });
  useEffect(() => {
    sinalDoChat.current.aberto = chatAberto;
    sinalDoChat.current.avisar?.(chatAberto);
  }, [chatAberto]);
  /* A barra inferior não depende da conversa; só a lateral marca o item. */
  const assistenteNaLateral = temBarraLateral && chatAberto;
  const [reservaDaBarra, setReservaDaBarra] = useState(0);
  const aoMedirReserva = useCallback((reserva: number) => {
    setReservaDaBarra((atual) => (Math.abs(atual - reserva) < 0.5 ? atual : reserva));
  }, []);

  const screenLayout = useCallback<NonNullable<ComponentProps<typeof Tabs>['screenLayout']>>(({ children, route }) => (
    <ReservaDaBarra.Provider value={reservaDaBarra}>
      <TabBlurTarget routeKey={route.key} register={register}>
        <CenaAnimada indice={ORDEM_ABAS.indexOf(nomeDaAba(route.name))}>{children}</CenaAnimada>
      </TabBlurTarget>
    </ReservaDaBarra.Provider>
  ), [reservaDaBarra, register]);
  const tabBar = useCallback<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>((props) =>
    temBarraLateral ? (
      <SideNav
        itens={Platform.OS === 'web' ? ITENS_LATERAIS.filter(item => item.rota !== 'assistente') : ITENS_LATERAIS}
        rodape={RODAPE_LATERAL}
        rotaAtiva={nomeDaAba(props.state.routes[props.state.index]?.name ?? 'index')}
        assistenteAtivo={assistenteNaLateral}
        onMarca={() => (props.state.routes[props.state.index]?.name === ABA_INICIO ? pedirTopoDaInicio() : props.navigation.navigate(ABA_INICIO as never))}
        onNavegar={(rota) =>
          rota === 'assistente'
            ? alternarChat()
            : props.navigation.navigate((rota === 'index' ? ABA_INICIO : rota) as never)
        }
      />
    ) : (
      <FloatingTabBar
        {...props}
        alvosDoBlur={targets}
        sinalDoChat={sinalDoChat}
        onAlternarChat={alternarChat}
        onMedirReserva={aoMedirReserva}
      />
    ), [temBarraLateral, assistenteNaLateral, targets, alternarChat, aoMedirReserva]);
  const screenOptions = temBarraLateral ? OPCOES_ABAS_LATERAL : OPCOES_ABAS_FUNDO;

  /* Elemento guardado: abrir ou fechar a conversa redesenha só o Granachat, e
     não o navegador com as sete telas. */
  /* `tabBarPosition: 'left'` faz o próprio BottomTabView virar a orientação
     do container para linha e renderizar a barra ANTES das telas — ou seja,
     a lateral entra no fluxo normal e as telas ocupam o que sobra, sem
     posicionamento absoluto nem cálculo de margem manual. */
  const abas = useMemo(() => (
    <Tabs
      screenLayout={screenLayout}
      /* O app usa uma barra de abas em JavaScript, mas o navigator ainda
         pode destacar e reciclar as telas nativas inativas. No Fabric do
         RN 0.86 isso abriu uma corrida na primeira montagem após o login:
         o SurfaceMountingManager tentou inserir uma tela no índice 1 de
         um pai vazio e o processo Android caiu. Manter as telas montadas
         custa memória, mas evita que a árvore nativa fique fora de
         sincronia — integridade vence essa otimização. */
      detachInactiveScreens={false}
      tabBar={tabBar}
      screenOptions={screenOptions}
    >
      {/* A ordem aqui é a ordem da barra: `state.routes` sai na sequência
          em que as seis telas principais são declaradas. O Granabô é
          inserido entre a terceira e a quarta, no centro visual. */}
      <Tabs.Screen name={ABA_INICIO} options={{ title: 'Início' }} />
      <Tabs.Screen name="lancamentos" options={{ title: 'Débito e Pix' }} />
      <Tabs.Screen name="credito" options={{ title: 'Crédito' }} />
      <Tabs.Screen name="contas" options={{ title: 'Boletos' }} />
      <Tabs.Screen name="graficos" options={{ title: 'Gráficos' }} />
      <Tabs.Screen name="desafios" options={{ title: 'Desafios' }} />
      {/* href: null tira da barra inferior. Perfil continua acessível pelo
          avatar do cabeçalho da Início e pela lateral do desktop. */}
      <Tabs.Screen name="perfil" options={{ href: null }} />
      <Tabs.Screen name={ROTA_SEM_ABA} options={{ href: null }} />
    </Tabs>
  ), [screenLayout, tabBar, screenOptions]);

  return (
    <BlocosEmDestaque.Provider value={Platform.OS === 'web' && (ehAmplo ? 'folgado' : true)}>
    <PainelLateral.Provider value={painel}>
    <View style={{ flex: 1 }}>
        {abas}


        {/* Irmão das abas, não filho de nenhuma tela: assim o Granachat
            sobrevive à troca de aba por baixo dele e some junto com o layout
            no logout, sem cada tela precisar saber que ele existe. */}
        {Platform.OS === 'web' && temBarraLateral && !lugarFixo && (
          <GranaboFlutuante ativo={chatAberto} onPress={() => setChatAberto(v => !v)} />
        )}
        <Granachat
          visivel={chatAberto}
          onFechar={() => setChatAberto(false)}
          /* Na navegação lateral não há barra no rodapé para desviar. */
          reservaDaBarra={temBarraLateral ? 0 : reservaDaBarra}
          fixo={lugarFixo}
          ocupadoRef={respostaEmAndamento}
        />
    </View>
    </PainelLateral.Provider>
    </BlocosEmDestaque.Provider>
  );
}

const styles = StyleSheet.create({
  floatWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    /* Sem alignItems:'center' de propósito: o padrão (stretch) faz a barra
       ocupar a largura toda deste wrapper, e o marginHorizontal abaixo
       recorta exatamente a mesma margem lateral usada pelo conteúdo das
       telas (spacing.xl) — mesma largura dos cards, não uma pílula
       pequena centralizada por porcentagem arbitrária. */
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    /* A barra reserva largura para seis alvos de toque. A margem menor é
       intencional: os cards continuam usando `spacing.xl`, mas a navegação
       precisa preservar 48dp por item no Android compacto. */
    marginHorizontal: spacing.sm,
    /* marginBottom vem do useTabBarInset() — depende da navegação do sistema
       (gesture bar vs. 3 botões), então não pode ser fixo aqui. */
    height: 68,
    borderRadius: 999,
    /* Sem `backgroundColor` e sem `overflow: hidden` de propósito: o tom mora
       na camada `vidro` (senão soma duas vezes e mata o desfoque) e o recorte
       mora nela também (senão o disco elevado do Granabô é cortado). */
    /* Na web a sombra vem com a camada de vidro (com o fio interno de luz).
       No nativo a camada não tem sombra, então ela fica aqui. */
    ...(Platform.OS === 'web' ? null : ({ boxShadow: sombras.barraAbas } as any)),
  },
  tabItem: {
    flex: 1,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
    backgroundColor: 'rgba(174,255,227,0.14)',
  },
  /* O botão do Granabô fica fora da divisão horizontal dos destinos. Assim os
     seis itens continuam com pelo menos 48dp em telefones compactos. */
  destaqueSlot: {
    width: 78,
    height: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  destaqueDisco: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
