import IconeGrana from '@/components/IconeGrana';
import EntradaUI from '@/components/EntradaUI';
import CamadaVidro from '@/components/CamadaVidro';
import SuperficieVidro from '@/components/SuperficieVidro';
import { useCallback, useEffect, useRef, useState } from 'react';
import { semViuva } from '@/lib/sem-viuva';
import { useSession } from '@/lib/auth-context';
import { useWallet } from '@/lib/wallet-context';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Easing,
  FlatList,
  Keyboard,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Ionicons from '@expo/vector-icons/Ionicons';
import AppPressable from '@/components/AppPressable';
import DenunciarRespostaModal from '@/components/DenunciarRespostaModal';
import Granabo3D, { type EstadoGranabo3D } from '@/components/Granabo3D';
import { useKeyboardHeight } from '@/components/Sheet';
import { TEMPO, saida, UI_OUT, usePrefersReducedTransparency, useReducedMotion } from '@/lib/motion';
import { mensagemErro as traduzirErro } from '@/lib/erros';
import { geometriaDaConversa, type RetanguloNaJanela } from '@/lib/breakpoints';
import { useModalAccessibility } from '@/lib/modal-accessibility';
import { registrarJanelaAberta } from '@/lib/janelas-abertas';
import { outraJanelaAberta } from '@/lib/outra-janela-aberta';
import { usePrivacy } from '@/lib/privacy-context';
import { mascararValores } from '@/lib/mascarar-valores';
import { depoisDoQuadro } from '@/lib/depois-do-quadro';
import { theme, spacing, radius, fonts, type, lh, touchTarget, screenRhythm, sombras, textStyles, card, menta, tracking, vidro } from '@/lib/theme';
import {
  fetchMensagens,
  enviarPergunta,
  dentroDoPrazo,
  AVISO_RESPOSTA_INCERTA,
  type MensagemAssistente,
  type MensagemLocal,
} from '@/lib/assistente';

/* Mesma curva de entrada e saída (plano 004 e skill `animate`): forte
   desaceleração no fim, que é o que faz a janela pousar em vez de parar. */
const CURVA = Easing.bezier(...UI_OUT);
// Na web, o placeholder inteiro cabe também no celular de teste da landing.
const TAMANHO_TEXTO_CAMPO = Platform.OS === 'web' ? type.apoio : type.corpo;

/**
 * Granachat: a janela flutuante de conversa com o Granabô.
 *
 * Nomenclatura, porque as duas coisas convivem: **Granabô** é o assistente
 * (o personagem com quem a pessoa fala, e o que aparece na copy da tela);
 * **Granachat** é este recurso, a janela em si. Por isso o cabeçalho diz
 * "Granabô" e o arquivo se chama Granachat.
 *
 * Não é rota: mora no layout das abas e aparece por cima da tela em que a
 * pessoa já estava. O motivo é que perguntar "quanto gastei em Alimentação"
 * quase sempre acontece OLHANDO outra coisa — trocar de tela inteira pra
 * perguntar, e voltar depois, perde o contexto que motivou a pergunta.
 *
 * Fecha por três caminhos, porque janela flutuante que só fecha de um jeito
 * vira armadilha: o X do cabeçalho, o toque no fundo escurecido, e o próprio
 * botão do Granabô na barra (que alterna).
 *
 * ── Coluna fixa (web larga, 23/12/2026) ──
 * Quando a janela tem largura de sobra, o layout das abas passa `fixo` e a
 * MESMA conversa vira um bloco parado à direita. Aí ela não é janela: não
 * prende o foco, não escurece a tela, não fecha e não rouba o cursor ao
 * carregar. Conversa, rascunho e resposta em andamento são os mesmos dos dois
 * lados, porque o componente não desmonta ao cruzar a largura.
 *
 * A conversa passa pela Edge Function `assistente-financeiro`, que usa tool
 * calling via Groq pra consultar dados financeiros reais antes de responder.
 */
/** Onde o bloco fixo fica, em px da área das abas. */
export type LugarFixo = { largura: number; topo: number; margem: number };

/** De quanto em quanto tempo a conversa fixa confere o prazo de 12 h. */
const CONFERIR_PRAZO_MS = 10 * 60 * 1000;

export default function Granachat({
  visivel: janelaPedida,
  onFechar,
  reservaDaBarra = 0,
  fixo = null,
  ocupadoRef,
}: {
  visivel: boolean;
  onFechar: () => void;
  /** Distância do ponto mais alto da barra de abas até a base da tela, medida
      na própria barra. Zero quando não há barra no rodapé. */
  reservaDaBarra?: number;
  /** Bloco sempre visível ao lado da tela. Só a web larga passa. */
  fixo?: LugarFixo | null;
  /** `true` enquanto há resposta em andamento, para o layout não a derrubar
      quando a janela estreita e o bloco fixo deixa de caber. */
  ocupadoRef?: { current: boolean };
}) {
  const ehFixo = fixo !== null;
  /* Fixo é visível sempre: a conversa não "abre" nem "fecha". */
  const visivel = ehFixo || janelaPedida;
  const { hidden: ocultarValores } = usePrivacy();
  const { session } = useSession();
  const dono = session?.user.id ?? null;
  const { activeWalletId } = useWallet();
  /* null é o Total, o mesmo contrato do servidor. */
  const carteira = activeWalletId === 'total' ? null : activeWalletId;
  /* Medir o teclado na mão em vez de usar KeyboardAvoidingView: desde o SDK 54
     o Expo liga edge-to-edge por padrão, e nesse modo o sistema NÃO
     redimensiona a janela — o KAV não tem o que compensar no Android e acaba
     empilhando folga em cima da que já existe. É a mesma conclusão a que
     `components/Sheet.tsx` chegou, e o hook dele é reaproveitado aqui. */
  const alturaTeclado = useKeyboardHeight();
  const reduzirMovimento = useReducedMotion();
  /* Tudo que envolve o campo de texto é derivado da JANELA e da ESCALA DE
     FONTE do sistema, nunca de um tamanho de aparelho. `useWindowDimensions`
     é reativo: girar a tela, entrar em split view ou mudar o tamanho da letra
     nas configurações reflete aqui sem remontar a tela.

     `fontScale` é o que o usuário escolheu em Acessibilidade. Com letra
     grande, uma caixa de altura fixa corta o texto; a altura mínima e a
     máxima sobem junto pra continuar cabendo o mesmo número de linhas. O
     teto de 1.6 evita que a escala máxima do Android (2x) coma a conversa
     inteira, e o piso de 1 impede que letra menor encolha o alvo de toque. */
  const { width: larguraJanela, height: alturaJanela, fontScale } = useWindowDimensions();
  const escalaTexto = Math.min(Math.max(fontScale, 1), 1.6);
  const alturaMinimaCampo = 44 * escalaTexto;
  /* ── Geometria da janela ───────────────────────────────────────────────
     A conta inteira mora em `geometriaDaConversa` (lib/breakpoints.ts), junto
     com a história das tentativas que falharam. Aqui só se coleta o que ela
     pede, sob uma regra que não pode ser quebrada: NADA do que é medido pode
     depender do que é calculado. O fundo é absoluto e não recebe recuo, então
     o retângulo dele vem de quem o contém; a barra é medida na própria barra;
     teclado e janela vêm do sistema. Assim a conta fecha no primeiro quadro,
     em qualquer aparelho, e não existe leitura que desfaça a anterior. */
  const fundoRef = useRef<View | null>(null);
  const [fundo, setFundo] = useState<RetanguloNaJanela | null>(null);
  const medirFundo = useCallback(() => {
    fundoRef.current?.measureInWindow((x, y, largura, altura) => {
      if (!(largura > 0 && altura > 0)) return;
      setFundo((atual) =>
        atual &&
        Math.abs(atual.x - x) < 0.5 &&
        Math.abs(atual.y - y) < 0.5 &&
        Math.abs(atual.largura - largura) < 0.5 &&
        Math.abs(atual.altura - altura) < 0.5
          ? atual
          : { x, y, largura, altura }
      );
    });
  }, []);
  /* No modo de ponta a ponta o fundo não muda de tamanho quando o teclado
     abre, e o `onLayout` dele não dispara. Medir de novo nessas horas cobre
     também uma mudança só de POSIÇÃO. */
  useEffect(() => {
    medirFundo();
  }, [alturaTeclado, larguraJanela, alturaJanela, medirFundo]);

  const RAZAO_JANELA = 3 / 4;
  const geometria = geometriaDaConversa({
    fundo: fundo ?? { x: 0, y: 0, largura: larguraJanela, altura: alturaJanela },
    janela: { largura: larguraJanela, altura: alturaJanela },
    teclado: alturaTeclado,
    reservaDaBarra,
    /* No iOS a janela começa no topo da tela, com o recorte da câmera dentro
       dela. No Android, a parte do topo coberta pela barra de status: zero
       quando a origem do `measureInWindow` já fica abaixo dela (fundo em
       -50,3), a barra inteira quando a janela começa no topo da tela (fundo em
       0, medido em 15/10/2026; sem isso o painel subia 2 px sob a barra, V3).
       Na web não há barra. */
    topoSeguro: Platform.OS === 'ios'
      ? initialWindowMetrics?.insets.top ?? 0
      : Platform.OS === 'android'
        ? Math.max(0, (initialWindowMetrics?.insets.top ?? 0) + (fundo?.y ?? 0))
        : 0,
    margem: spacing.md,
    razao: RAZAO_JANELA,
    /* Teto de LEITURA, não de aparelho: cerca de trinta vezes o corpo de texto
       dá uma linha confortável, e cresce junto quando a letra aumenta. */
    larguraMaxima: type.corpo * escalaTexto * 30,
    /* A altura do teclado do Android vem sem a barra de navegação (V3). */
    insetInferior: Platform.OS === 'android' ? initialWindowMetrics?.insets.bottom ?? 0 : 0,
  });
  /* O teto do campo é uma fração do PAINEL, não da tela: sobram sempre dois
     terços de conversa, num painel de qualquer tamanho. */
  const alturaMaximaCampo = Math.min(120 * escalaTexto, geometria.altura / 3);
  /* ── Presença: "quero estar visível" ≠ "estou na árvore" ─────────────
     Antes o componente saía com `if (!visivel) return null`, ou seja, a
     janela evaporava. Para existir saída, a árvore precisa sobreviver ao
     fim do desejo: `montado` só vira false quando a animação de saída
     TERMINA. `progresso` vai de 0 a 1 e volta, e é dele que saem opacidade,
     deslocamento e escala — um valor só, então as três nunca dessincronizam.

     A entrada é 105ms e a saída 84ms pelo mesmo caminho invertido: sair um
     pouco mais rápido que entrar é o que faz o fechamento parecer obediente
     em vez de arrastado. Curva UI_OUT nas duas pontas — `ease-in` atrasaria
     justamente o instante que a pessoa está olhando. */
  const [montado, setMontado] = useState(visivel);
  /* A lista (até 50 falas, ou o palco 3D) entra um quadro depois da janela:
     montada junto, ela segurava o primeiro quadro da abertura. */
  const [corpoPronto, setCorpoPronto] = useState(false);
  useEffect(() => (visivel ? depoisDoQuadro(() => setCorpoPronto(true)) : undefined), [visivel]);
  // A conversa ocupa a janela até a animação de saída terminar.
  useEffect(() => (montado && !ehFixo ? registrarJanelaAberta() : undefined), [montado, ehFixo]);
  const progresso = useRef(new Animated.Value(visivel ? 1 : 0)).current;

  useEffect(() => {
    if (ehFixo) {
      setMontado(true);
      progresso.stopAnimation();
      progresso.setValue(1);
      return;
    }
    if (visivel) {
      setMontado(true);
      /* Sem `setValue(0)`: se a saída estava em curso, a entrada retoma do
         ponto atual em vez de saltar pro início. É o que torna abrir/fechar
         repetidamente uma reversão, e não dois filmes concorrentes. */
      Animated.timing(progresso, {
        toValue: 1,
        duration: reduzirMovimento ? 120 : TEMPO.painel,
        easing: CURVA,
        useNativeDriver: true,
      }).start();
      return;
    }
    Animated.timing(progresso, {
      toValue: 0,
      duration: reduzirMovimento ? 95 : saida(TEMPO.painel),
      easing: CURVA,
      useNativeDriver: true,
    }).start(({ finished }) => {
      /* `finished` importa: se o usuário reabriu no meio da saída, esta
         animação foi interrompida e desmontar aqui apagaria a janela que
         acabou de ser pedida de novo. */
      if (finished) {
        setMontado(false);
        setCorpoPronto(false);
      }
    });
  }, [visivel, ehFixo, progresso, reduzirMovimento]);

  /* Na web ou com teclado, esperamos a medição do fundo: antes dela a
     posição é uma estimativa, e a janela nasceria num lugar para saltar para
     outro um quadro depois. Se a medição não vier (não deveria), meio segundo
     depois ela aparece mesmo assim, na estimativa, e o aviso fica no log —
     janela invisível seria a falha silenciosa que este app não aceita. */
  const [esperaEsgotada, setEsperaEsgotada] = useState(false);
  useEffect(() => {
    if (!montado || fundo || ehFixo) return;
    const espera = setTimeout(() => {
      console.warn('[Granachat] measureInWindow não respondeu; a janela usa a estimativa pela tela.');
      setEsperaEsgotada(true);
    }, 500);
    return () => clearTimeout(espera);
  }, [montado, fundo, ehFixo]);

  const pronto = fundo !== null || esperaEsgotada ||
    (Platform.OS !== 'web' && alturaTeclado === 0 && larguraJanela > 0 && alturaJanela > 0);
  const visibilidadeMedida = useRef(new Animated.Value(pronto ? 1 : 0)).current;
  useEffect(() => {
    visibilidadeMedida.setValue(pronto ? 1 : 0);
  }, [pronto, visibilidadeMedida]);
  /* Criados uma vez: recriar o nó a cada render reconecta o valor nativo e
     pisca. A entrada parte de 0.6, para a janela aparecer já no primeiro
     quadro; a saída some até o fim. No repouso as duas valem 1. */
  const opacidadeEntrada = useRef(Animated.multiply(progresso.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }), visibilidadeMedida)).current;
  const opacidadeSaida = useRef(Animated.multiply(progresso, visibilidadeMedida)).current;
  const opacidadePainel = visivel ? opacidadeEntrada : opacidadeSaida;

  /* Em modo reduzido sobra só o fade — nada de deslocamento ou escala. */
  const opacidade = Platform.OS === 'web' ? (pronto ? 1 : 0) : opacidadePainel;
  const estiloPainel = reduzirMovimento
    ? { opacity: opacidade }
    : {
        opacity: opacidade,
        transform: [
          { translateY: progresso.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
          { scale: progresso.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
        ],
      };

  const [mensagens, setMensagens] = useState<MensagemLocal[]>([]);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [denunciando, setDenunciando] = useState<{ id: string; texto: string } | null>(null);
  const painelRef = useRef<View | null>(null);
  const flatListRef = useRef<FlatList>(null);
  const ehFixoRef = useRef(ehFixo);
  ehFixoRef.current = ehFixo;
  const manterScrollNoFimRef = useRef(true);
  const inputRef = useRef<TextInput>(null);
  const requisicaoRef = useRef<AbortController | null>(null);
  const respostaEmCursoRef = useRef<string | null>(null);
  const fechamentoSolicitadoRef = useRef(!visivel);
  const donoDasMensagensRef = useRef(dono);
  const escopoRef = useRef({ dono, visivel, montado: true, geracao: 0 });
  if (escopoRef.current.dono !== dono || escopoRef.current.visivel !== visivel) {
    escopoRef.current = { dono, visivel, montado: true, geracao: escopoRef.current.geracao + 1 };
  }
  /* Escopo da carteira (22/12/2026). Cada troca cria um objeto novo, então ir e
     voltar para a mesma carteira também conta como troca. `desde` separa a
     conversa anterior: ela continua na tela, mas não vira contexto da nova. */
  const escopoCarteiraRef = useRef({ carteira, desde: 0 });
  if (escopoCarteiraRef.current.carteira !== carteira) {
    escopoCarteiraRef.current = { carteira, desde: Date.now() };
  }
  const carteiraDoPedidoRef = useRef(escopoCarteiraRef.current);
  const mensagensDoDono = donoDasMensagensRef.current === dono ? mensagens : [];
  const interromperEnvio = useCallback((recibo: boolean) => {
    const pedido = requisicaoRef.current;
    if (!pedido) return;
    const id = respostaEmCursoRef.current;
    escopoRef.current.geracao += 1;
    requisicaoRef.current = null;
    respostaEmCursoRef.current = null;
    if (ocupadoRef) ocupadoRef.current = false;
    pedido.abort();
    if (recibo && escopoRef.current.montado) {
      setEnviando(false);
      setMensagens(atual => atual.map(m => m.id === id ? {
        ...m, carregando: false, demorando: false,
        texto: AVISO_RESPOSTA_INCERTA, erro: AVISO_RESPOSTA_INCERTA,
      } : m));
    }
  }, [ocupadoRef]);
  useEffect(() => {
    fechamentoSolicitadoRef.current = !visivel;
  }, [visivel]);
  useEffect(() => {
    escopoRef.current.montado = true;
    return () => { escopoRef.current.montado = false; interromperEnvio(false); };
  }, [interromperEnvio]);
  useEffect(() => {
    if (donoDasMensagensRef.current !== dono) {
      interromperEnvio(false);
      donoDasMensagensRef.current = dono;
      setMensagens([]);
      setTexto('');
      setDenunciando(null);
      setEnviando(false);
    } else if (!visivel) interromperEnvio(true);
  }, [dono, visivel, interromperEnvio]);
  /* Trocou de carteira com uma pergunta no ar: a resposta seria da carteira
     anterior, então o pedido para e a bolha vira o recibo de sempre. */
  useEffect(() => {
    if (carteiraDoPedidoRef.current !== escopoCarteiraRef.current) interromperEnvio(true);
  }, [carteira, interromperEnvio]);

  const fechar = useCallback(() => {
    fechamentoSolicitadoRef.current = true;
    interromperEnvio(true);
    onFechar();
  }, [onFechar, interromperEnvio]);

  /* A conversa é uma View absoluta, não um <Modal> — por isso não herda o
     `onRequestClose` que trataria o Voltar do Android sozinho. Sem isto, o
     Back preditivo saía da aba ou fechava o app com o chat aberto, quando o
     Material 3 manda o Voltar dispensar a superfície transitória do topo. O Esc
     é o equivalente no teclado, mesmo tratamento que `components/Sheet.tsx` já
     dá às folhas. Só enquanto aberto: um listener sempre ativo roubaria o
     Voltar da tela de baixo. */
  useEffect(() => {
    if (!montado) return;
    if (Platform.OS === 'android') {
      const inscricao = BackHandler.addEventListener('hardwareBackPress', () => {
        fechar();
        return true;
      });
      return () => inscricao.remove();
    }
  }, [montado, fechar]);

  /* O chat é uma janela fora do <Modal> nativo, então precisa entrar no mesmo
     contrato de foco das folhas: foco inicial, contenção de Tab, Escape apenas
     no topo e restauração do controle que abriu a conversa. */
  useModalAccessibility(painelRef, visivel && montado && !ehFixo, fechar);

  /* A janela virou coluna fixa: o botão Fechar e o robô que a abriu somem no
     mesmo desenho, e o foco cairia no `body`. Ele segue na conversa. Carregar
     a página já com a coluna não passa por aqui. */
  const eraJanela = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'web' && ehFixo && eraJanela.current && !outraJanelaAberta()) inputRef.current?.focus();
    eraJanela.current = visivel && !ehFixo;
  }, [visivel, ehFixo]);

  /* Fixo: `Ctrl K` leva ao campo (na janela, quem ouve é o botão flutuante). */
  useEffect(() => {
    if (Platform.OS !== 'web' || !ehFixo) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key?.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.defaultPrevented) return;
      e.preventDefault();
      if (!outraJanelaAberta()) inputRef.current?.focus();
    };
    document.addEventListener('keydown', aoTeclar, true);
    return () => document.removeEventListener('keydown', aoTeclar, true);
  }, [ehFixo]);

  /* Clique fora da caixa fecha, na WEB. Relatado pelo autor em 13/09/2026:
     "na web o granachat não fecha ao clicar fora da caixa de texto".

     O fundo clicável abaixo (o `Pressable` do tamanho da tela com
     `onPress={fechar}`) funciona quando o evento chega nele, mas o clique
     real NÃO chega. Medido no Chrome, logado, com o chat aberto:
     `document.elementsFromPoint` num ponto fora do painel devolve o próprio
     contêiner `fundo` no topo, e o `Pressable` nem aparece na pilha; um clique
     de mouse pelo protocolo não fecha; os mesmos eventos disparados direto no
     `Pressable` fecham. Ou seja, o teste de alvo do navegador pula o fundo e
     entrega o clique ao contêiner, que não fazia nada com ele.

     Então o clique é tratado onde ele cai: no contêiner, e só quando o alvo é
     o PRÓPRIO contêiner. Clique dentro do painel tem como alvo algum filho do
     painel, sobe até aqui por propagação com outro `target` e é ignorado — por
     isso o chat continua sem fechar ao clicar dentro dele. O `Pressable` fica
     para o toque no Android e no iOS, onde a checagem de toque é outra. */
  useEffect(() => {
    if (Platform.OS !== 'web' || !montado || !visivel || ehFixo) return;
    const no = fundoRef.current as unknown as HTMLElement | null;
    if (!no?.addEventListener) return;
    const aoClicar = (evento: MouseEvent) => {
      if (evento.target === no) fechar();
    };
    no.addEventListener('click', aoClicar);
    return () => no.removeEventListener('click', aoClicar);
  }, [montado, visivel, ehFixo, fechar]);

  /* A coluna fixa não reabre, então o prazo de 12 h é conferido ao voltar para
     a aba do navegador e de tempos em tempos. Só tira da tela o que venceu:
     não relê o banco, e a pergunta em andamento fica. */
  useEffect(() => {
    if (Platform.OS !== 'web' || !ehFixo) return;
    const conferir = () => {
      if (document.visibilityState === 'hidden') return;
      setMensagens((atual) => {
        const validas = atual.filter((m) => m.carregando || dentroDoPrazo(m.criado_em));
        return validas.length === atual.length ? atual : validas;
      });
    };
    const relogio = setInterval(conferir, CONFERIR_PRAZO_MS);
    document.addEventListener('visibilitychange', conferir);
    return () => { clearInterval(relogio); document.removeEventListener('visibilitychange', conferir); };
  }, [ehFixo]);

  /* ── Carregar histórico ao abrir ────────────────────────────────────
     Carrega na montagem e DE NOVO a cada abertura. O recarregamento é o que
     aplica o prazo de 12 h (PRAZO_CONVERSA_MS) a quem deixou o app aberto por
     horas com a janela fechada, e é também o que troca a conversa na troca de
     conta: a consulta vai com a sessão atual, nunca com o estado antigo. O
     banco não é tocado, só o que a janela mostra. Durante um envio o estado
     local manda: substituí-lo apagaria a pergunta que acabou de ser feita.
     Isso vale também para o envio que COMEÇA com a leitura ainda no ar
     (achado do Forge, 15/10/2026): cada envio soma 1 em `enviosRef`, e a
     leitura que volta depois de um envio é descartada; a tela só perde o que
     passou do prazo, sem trocar a pergunta nova pelo histórico antigo. */
  const primeiraCargaRef = useRef(true);
  const enviosRef = useRef(0);
  useEffect(() => {
    if (!visivel || !dono) return;
    primeiraCargaRef.current = false;
    let cancelado = false;
    const geracaoDaCarga = escopoRef.current.geracao;
    const cargaVigente = () => !cancelado && escopoRef.current.montado &&
      escopoRef.current.dono === dono && escopoRef.current.visivel &&
      escopoRef.current.geracao === geracaoDaCarga;
    const enviosNoInicio = enviosRef.current;
    setCarregando(true);
    /* A janela aparece primeiro; a leitura começa um quadro depois. */
    const cancelarEspera = depoisDoQuadro(async () => {
      try {
        const dados = await fetchMensagens(50);
        if (!cargaVigente()) return;
        if (enviosRef.current !== enviosNoInicio) {
          setMensagens((atual) => atual.filter((m) => dentroDoPrazo(m.criado_em)));
          return;
        }
        setMensagens(
          dados.map((m: MensagemAssistente) => ({
            id: m.id,
            papel: m.papel,
            texto: m.texto,
            ferramenta_usada: m.ferramenta_usada,
            criado_em: m.criado_em,
          }))
        );
      } catch (err) {
        console.error('[Granachat] histórico indisponível');
        /* Sem rede ao reabrir (V20): preserva o que a tela já mostra, só tira
           o que já venceu, e deixa um recibo visível de que o histórico não
           carregou, em vez de parecer uma conversa nova. Fechar e abrir o
           Granabô com rede volta a ler e o aviso some com a troca da lista. */
        if (cargaVigente()) {
          const aviso = 'Não consegui carregar o histórico agora. Confira a conexão e abra o Granabô de novo.';
          setMensagens((atual) => [
            ...atual.filter((m) => m.id !== 'falha-historico' && dentroDoPrazo(m.criado_em)),
            { id: 'falha-historico', papel: 'assistente', texto: aviso, ferramenta_usada: null, criado_em: new Date().toISOString(), erro: aviso },
          ]);
        }
      } finally {
        if (cargaVigente()) setCarregando(false);
      }
    });
    return () => { cancelado = true; cancelarEspera(); };
    // `enviando` fica de fora de propósito: o fim de um envio não deve recarregar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visivel, dono, recarga]);

  /* ── Teclado sobe junto com a janela ──────────────────────────────
     Não há o que fazer aqui além de escrever (ou tocar numa sugestão), então
     abrir com o teclado fechado só cria um toque a mais. O atraso curto
     existe porque o campo acabou de ser montado: pedir foco no mesmo quadro
     costuma não levantar o teclado no Android. Ao fechar, o teclado desce
     junto — senão ele fica de pé sobre a tela que reaparece. */
  useEffect(() => {
    if (!visivel) {
      Keyboard.dismiss();
      return;
    }
    /* Coluna fixa: carregar a página não pode levar o cursor para a conversa. */
    if (ehFixo) return;
    const t = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(t);
  }, [visivel, ehFixo]);

  /* ── Scroll pro fim quando chega mensagem nova ────────────────────── */
  const scrollParaFim = useCallback(() => {
    if (!manterScrollNoFimRef.current) return;
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: !reduzirMovimento });
    }, 100);
  }, [reduzirMovimento]);

  const registrarPosicaoScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    manterScrollNoFimRef.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) <= 24;
  }, []);

  useEffect(() => {
    if (mensagens.length > 0) scrollParaFim();
  }, [mensagens.length, scrollParaFim]);

  /* ── Enviar pergunta ──────────────────────────────────────────────── */
  const enviar = useCallback(async () => {
    const pergunta = texto.trim();
    if (!pergunta || enviando || requisicaoRef.current || !visivel || !dono ||
        fechamentoSolicitadoRef.current || !escopoRef.current.montado ||
        !escopoRef.current.visivel || escopoRef.current.dono !== dono || donoDasMensagensRef.current !== dono) return;

    setTexto('');
    /* O teclado NÃO desce ao enviar, de propósito. Descer faria o painel
       saltar pra baixo e exigiria um toque a mais pra continuar a conversa —
       o mesmo atrito que abrir com o teclado fechado criava. Chat mantém o
       teclado; quem quer sair toca no X, no fundo ou no botão da barra. */

    const idPergunta = `local-${Date.now()}-${enviosRef.current}`;
    const idResposta = `local-${Date.now() + 1}-${enviosRef.current}`;
    manterScrollNoFimRef.current = true;

    // Adiciona a pergunta do usuário e um placeholder de "pensando"
    const novaPergunta: MensagemLocal = {
      id: idPergunta,
      papel: 'usuario',
      texto: pergunta,
      ferramenta_usada: null,
      criado_em: new Date().toISOString(),
    };

    const placeholderResposta: MensagemLocal = {
      id: idResposta,
      papel: 'assistente',
      texto: '',
      ferramenta_usada: null,
      criado_em: new Date().toISOString(),
      carregando: true,
    };

    enviosRef.current += 1;
    setMensagens((prev) => [...prev, novaPergunta, placeholderResposta]);
    setEnviando(true);
    const controller = new AbortController();
    requisicaoRef.current = controller;
    respostaEmCursoRef.current = idResposta;
    if (ocupadoRef) ocupadoRef.current = true;
    const escopoCarteira = escopoCarteiraRef.current;
    carteiraDoPedidoRef.current = escopoCarteira;
    const geracao = escopoRef.current.geracao;
    const vigente = () => escopoRef.current.montado && escopoRef.current.visivel &&
      escopoRef.current.dono === dono && escopoRef.current.geracao === geracao &&
      escopoCarteiraRef.current === escopoCarteira && requisicaoRef.current === controller;
    const avisoDemora = setTimeout(() => {
      if (!vigente() || controller.signal.aborted) return;
      setMensagens((prev) => prev.map((m) => (m.id === idResposta ? { ...m, demorando: true } : m)));
    }, 8_000);

    try {
      // Monta histórico recente para contexto, só com a conversa desta carteira
      const historicoParaEnviar = mensagens
        .filter((m) => !m.carregando && !m.erro && dentroDoPrazo(m.criado_em))
        .filter((m) => Date.parse(m.criado_em) > escopoCarteira.desde)
        .slice(-10)
        .map((m) => ({ papel: m.papel, texto: m.texto }));

      const resultado = await enviarPergunta(pergunta, historicoParaEnviar, controller.signal, dono, escopoCarteira.carteira);
      if (!vigente() || controller.signal.aborted) return;

      setMensagens((prev) =>
        prev.map((m) =>
          m.id === idResposta
            ? {
                ...m,
                texto: resultado.resposta,
                ferramenta_usada: resultado.ferramenta,
                carregando: false,
                demorando: false,
              }
            : m
        )
      );
    } catch (err) {
      if (!vigente()) return;
      /* `err.message` cru punha uma exceção Java na bolha do chat — visto em
         vídeo em 11/09/2026: "fetch failed: java.net.UnknownHostException:
         Unable to resolve host 'cjnuzf...supabase.co'". Além de ilegível,
         expunha o endereço do projeto. `mensagemErro` já traduz falha de rede
         e barra despejo de dados; era só não estar sendo usada aqui. */
      const mensagemErro = (err as { resultadoRemotoIncerto?: boolean })?.resultadoRemotoIncerto
        ? AVISO_RESPOSTA_INCERTA
        : controller.signal.aborted
        ? 'Consulta cancelada. Confira seus lançamentos antes de enviar novamente.'
        : traduzirErro(err, 'Algo deu errado. Tenta de novo.');
      setMensagens((prev) =>
        prev.map((m) =>
          m.id === idResposta
            ? {
                ...m,
                texto: mensagemErro,
                carregando: false,
                demorando: false,
                erro: mensagemErro,
              }
            : m
        )
      );
    } finally {
      clearTimeout(avisoDemora);
      if (!vigente()) return;
      requisicaoRef.current = null;
      respostaEmCursoRef.current = null;
      if (ocupadoRef) ocupadoRef.current = false;
      setEnviando(false);
      /* Tocar no botão de enviar desfoca o campo no Android (é um Pressable
         fora dele), e sem devolver o foco a pessoa precisa tocar de novo pra
         fazer a próxima pergunta. Conversa mantém o teclado de pé. */
      /* Na coluna fixa a pessoa pode ter voltado para a tela enquanto a resposta
         vinha: o foco só volta ao campo se ainda estiver na conversa. */
      const painelWeb = painelRef.current as unknown as HTMLElement | null;
      const saiuDaConversa = ehFixoRef.current && !painelWeb?.contains?.(document.activeElement);
      if (!controller.signal.aborted && !saiuDaConversa) inputRef.current?.focus();
    }
  }, [texto, enviando, mensagens, visivel, dono, ocupadoRef]);

  const cancelarEnvio = useCallback(() => {
    interromperEnvio(true);
  }, [interromperEnvio]);

  /* ── Estado 3D reativo do Granabô ─────────────────────────────────── */
  const [pulsoMascote, setPulsoMascote] = useState(0);
  /* Altura real da lista, para o estado vazio caber sem rolar: a janela segue a
     proporção 3/4, então num visor estreito (web 360) sobra pouco espaço. Com
     menos espaço sai primeiro o balão, depois o mascote grande (o avatar do
     cabeçalho continua). A grade 2x2 e o texto nunca são cortados. */
  const [alturaLista, setAlturaLista] = useState(0);
  const palcoVazio: 'cheio' | 'compacto' | 'sem-mascote' =
    alturaLista === 0 || alturaLista >= 440 ? 'cheio' : alturaLista >= 360 ? 'compacto' : 'sem-mascote';
  const [celebrandoResposta, setCelebrandoResposta] = useState(false);
  const qtdRespostasAssistente = mensagensDoDono.filter(
    (m) => m.papel === 'assistente' && !m.carregando && !m.erro
  ).length;
  const qtdAnteriorRef = useRef(qtdRespostasAssistente);

  useEffect(() => {
    if (qtdRespostasAssistente > qtdAnteriorRef.current && enviosRef.current > 0) {
      setCelebrandoResposta(true);
      const t = setTimeout(() => setCelebrandoResposta(false), 2200);
      qtdAnteriorRef.current = qtdRespostasAssistente;
      return () => clearTimeout(t);
    }
    qtdAnteriorRef.current = qtdRespostasAssistente;
  }, [qtdRespostasAssistente]);

  useEffect(() => {
    if (!visivel) setPulsoMascote(0);
  }, [visivel]);

  const estadoMascoteCabecalho: EstadoGranabo3D = enviando
    ? 'pensando'
    : celebrandoResposta
      ? 'feliz'
      : mensagens.length === 0
        ? 'saudacao'
        : 'repouso';

  const idUltimaAssistente = [...mensagensDoDono]
    .reverse()
    .find((m) => m.papel === 'assistente' && !m.carregando && !m.erro)?.id;

  /* ── Render de cada mensagem ──────────────────────────────────────── */
  const ultimaMensagem = mensagensDoDono[mensagensDoDono.length - 1]?.id;
  const renderMensagem = useCallback(({ item }: { item: MensagemLocal }) => {
    const isUser = item.papel === 'usuario';

    if (item.carregando) {
      return (
        <View style={[styles.bolhaWrap, styles.bolhaWrapAssistente]}>
          {!ehFixo && (
            <View style={styles.avatarBot}>
              <Granabo3D tamanho={30} variante="avatar" estado="pensando" />
            </View>
          )}
          <View style={[styles.bolha, styles.bolhaAssistente]}>
            <View style={styles.pensando}>
              <ActivityIndicator size="small" color={theme.accent2} />
              <Text style={styles.pensandoTexto}>
                {item.demorando ? 'Ainda estou consultando seus dados…' : 'Granabô está pensando…'}
              </Text>
            </View>
          </View>
        </View>
      );
    }

    /* Na coluna fixa não há "abrir de novo": o recibo traz o próprio botão. */
    const falhaNoFixo = ehFixo && item.id === 'falha-historico';
    const estadoBolha: EstadoGranabo3D =
      celebrandoResposta && item.id === idUltimaAssistente ? 'feliz' : 'repouso';

    return (
      <EntradaUI
        tipo={isUser ? 'pergunta' : 'resposta'}
        animar={item.id === ultimaMensagem && !item.erro}
      >
        <View style={[styles.bolhaWrap, isUser ? styles.bolhaWrapUsuario : styles.bolhaWrapAssistente]}>
          {!isUser && !ehFixo && (
            <View style={styles.avatarBot}>
              <Granabo3D tamanho={30} variante="avatar" estado={estadoBolha} />
            </View>
          )}
          <View
            style={[
              styles.bolha,
              isUser ? styles.bolhaUsuario : styles.bolhaAssistente,
              item.erro ? styles.bolhaErro : null,
            ]}
          >
            {/* Sem blur por item de lista: o desfoque mora só no painel externo. */}
            <Text
              style={[
                styles.bolhaTexto,
                isUser ? styles.bolhaTextoUsuario : styles.bolhaTextoAssistente,
                item.erro ? styles.bolhaTextoErro : null,
              ]}
            >
              {falhaNoFixo ? 'Não consegui carregar o histórico agora. Confira a conexão.' : Platform.OS === 'web' && ocultarValores ? mascararValores(item.texto) : item.texto}
            </Text>
            {falhaNoFixo && (
              <AppPressable
                onPress={() => setRecarga((n) => n + 1)}
                disabled={enviando}
                style={styles.tentarDeNovo}
                accessibilityRole="button"
              >
                <Text style={styles.tentarDeNovoTexto}>Tentar de novo</Text>
              </AppPressable>
            )}
          </View>
          {!isUser && !item.erro && (
            <AppPressable
              onPress={() => setDenunciando({ id: item.id, texto: item.texto })}
              style={styles.denunciar}
              accessibilityRole="button"
              accessibilityLabel="Denunciar esta resposta"
            >
              <Ionicons name="flag-outline" size={16} color={theme.inkFaint} />
            </AppPressable>
          )}
        </View>
      </EntradaUI>
    );
  }, [celebrandoResposta, ehFixo, enviando, idUltimaAssistente, ocultarValores, ultimaMensagem]);

  /* ── Tela vazia (sem histórico): palco 3D de saudação ────────────── */
  const saudacaoTitulo = obterTituloSaudacao(pulsoMascote);
  const saudacaoFalaCurta = FALAS_SAUDACAO_CURTAS[pulsoMascote % FALAS_SAUDACAO_CURTAS.length];

  const renderVazio = useCallback(
    () =>
      carregando ? null : (
        <View style={styles.vazio}>
          {palcoVazio !== 'sem-mascote' && (
          <AppPressable
            onPress={() => setPulsoMascote((atual) => atual + 1)}
            style={styles.palcoMascoteVazio}
            accessibilityRole="button"
            accessibilityLabel="Interagir com o mascote Granabô 3D"
          >
            {palcoVazio === 'cheio' && (
              <View style={styles.balaoFalaMascote}>
                <View style={styles.pontoOnline} />
                <Text style={styles.balaoFalaTexto}>{saudacaoFalaCurta}</Text>
              </View>
            )}
            <Granabo3D
              tamanho={palcoVazio === 'cheio' ? 88 : 64}
              variante="hero"
              estado={pulsoMascote > 0 ? 'feliz' : 'saudacao'}
              pulsoInteracao={pulsoMascote}
              quieto={ehFixo}
              dancando={ehFixo}
            />
          </AppPressable>
          )}

          <Text style={styles.vazioTitulo}>{semViuva(saudacaoTitulo)}</Text>
          <Text style={styles.vazioTexto}>
            {semViuva('Pergunte sobre gastos, crédito e boletos ou peça um lançamento direto por aqui.')}
          </Text>

          <View style={styles.sugestoes}>
            {SUGESTOES_DETALHADAS.map((item, indice) => (
              <EntradaUI tipo="sugestao" key={item.pergunta} indice={indice} style={styles.celulaSugestao}>
                <AppPressable
                  style={styles.chipSugestao}
                  accessibilityRole="button"
                  accessibilityLabel={item.pergunta}
                  onPress={() => {
                    setPulsoMascote((atual) => atual + 1);
                    setTexto(item.pergunta);
                    inputRef.current?.focus();
                  }}
                >
                  <Ionicons name={item.icone} size={18} color={theme.accent2} />
                  <Text style={styles.chipTexto} numberOfLines={1}>{item.rotulo}</Text>
                </AppPressable>
              </EntradaUI>
            ))}
          </View>
        </View>
      ),
    [carregando, ehFixo, palcoVazio, pulsoMascote, saudacaoFalaCurta, saudacaoTitulo]
  );

  if (!visivel && !montado) return null;

  return (
    /* Fundo escurecido: toca fora e fecha, como qualquer janela flutuante.
       No Android e no iOS quem fecha é o `Pressable` do tamanho da tela logo
       abaixo. Na web o clique real não chega nele e é tratado no próprio
       contêiner, pelo `fundoRef` (ver o efeito que o registra, acima). Tocar
       DENTRO do painel não fecha em nenhuma das duas: o painel é irmão do
       fundo, não filho, e na web o alvo do clique é um filho do painel. */
    <View ref={fundoRef} onLayout={medirFundo} style={styles.fundo} pointerEvents={ehFixo ? 'box-none' : 'auto'}>
      {!ehFixo && <Pressable
        style={StyleSheet.absoluteFill}
        onPress={fechar}
        accessible={false}
      />}
      {/* Desfoque do que está atrás. Na web é `backdrop-filter`, que é barato
          e sem risco. No nativo é o BlurView do expo-blur.

          Por que aqui é seguro e na barra de abas não era: a barra fica
          montada o tempo TODO, inclusive no instante em que o Android recria
          a Activity ao voltar do desbloqueio por digital — e era exatamente
          aí que o app fechava, com crash nativo sem rastro em JS. Esta camada
          só existe enquanto a conversa está aberta, situação em que a Activity
          não está sendo recriada.

          Ainda assim, o desfoque é ENFEITE: quem resolve a hierarquia é o véu
          escuro por cima. Se o blur não funcionar num aparelho, nada quebra e
          nada fica ilegível. */}
      {!ehFixo && <Animated.View style={[styles.veuBlur, { opacity: progresso }]} pointerEvents="none">
        <View style={styles.veu} />
      </Animated.View>}
      {/* Durante a saída o conteúdo deixa de aceitar toque: sem isto dá pra
          acertar um botão de uma janela que já está indo embora. O fundo
          continua consumindo o toque, então nada vaza pra tela de baixo. */}
      <Animated.View
        style={[
          styles.janela,
          fixo
            ? { top: fixo.topo, right: fixo.margem, bottom: fixo.margem, width: fixo.largura }
            : { top: geometria.top, left: geometria.left, width: geometria.largura, height: geometria.altura },
          !ehFixo && estiloPainel,
        ]}
        pointerEvents={visivel ? 'auto' : 'none'}
      >
      {/* O bloco fixo usa a superfície de todos os cartões da tela; a janela
          segue com o vidro dela. */}
      {ehFixo && <SuperficieVidro variante="heroi" raio={card.radius} semPadding style={StyleSheet.absoluteFill} />}
      <View
        ref={painelRef}
        style={[styles.painel, ehFixo && styles.painelFixo]}
        accessibilityViewIsModal={!ehFixo}
        accessibilityLabel={ehFixo ? 'Granachat, conversa com o Granabô' : 'Granabô, assistente de finanças'}
        role={ehFixo ? 'complementary' : 'dialog'}
        focusable={!ehFixo}
      >
        {!ehFixo && <CamadaVidro
          raio={vidro?.raioFlutuante ?? 18}
          nativo="janela"
          borda={vidro?.bordaSutil}
        />}
        <View style={[styles.cabecalho, ehFixo && styles.cabecalhoFixo]}>
          <View style={styles.cabecalhoIdentidade}>
            <Granabo3D tamanho={36} variante="avatar" estado={estadoMascoteCabecalho} />
            <View style={styles.cabecalhoTextos}>
              {!ehFixo && <Text style={styles.cabecalhoEyebrow}>
                {enviando
                  ? 'Consultando seus dados…'
                  : celebrandoResposta
                    ? 'Números conferidos'
                    : 'Assistente'}
              </Text>}
              {ehFixo
                ? <Text style={styles.cabecalhoTituloFixo} numberOfLines={1} accessibilityRole="header">Granachat</Text>
                : <Text style={styles.cabecalhoTitulo} numberOfLines={1}>Granabô</Text>}
            </View>
          </View>
          {!ehFixo && <AppPressable
            onPress={fechar}
            style={styles.botaoFechar}
            accessibilityLabel="Fechar conversa"
            hitSlop={10}
          >
            <IconeGrana nome="fechar" tamanho={20} cor={theme.inkSoft} />
          </AppPressable>}
        </View>
        <DenunciarRespostaModal mensagem={denunciando} onClose={() => setDenunciando(null)} />

        <View style={styles.corpo}>
        {!corpoPronto ? <View style={styles.lista} /> : <FlatList
          ref={flatListRef}
          style={[styles.lista, ehFixo && styles.listaFixa]}
          data={mensagensDoDono}
          renderItem={renderMensagem}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listaConteudo,
            ehFixo && styles.listaConteudoFixa,
            mensagens.length === 0 && styles.listaVazia,
          ]}
          ListEmptyComponent={renderVazio}
          onLayout={(e) => {
            const altura = Math.round(e.nativeEvent.layout.height);
            setAlturaLista((atual) => (Math.abs(atual - altura) < 8 ? atual : altura));
          }}
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          onScroll={registrarPosicaoScroll}
          scrollEventThrottle={16}
          onContentSizeChange={scrollParaFim}
        />}

        {/* Campo de entrada.

            O recuo de baixo tem dois estados porque o rodapé tem dois donos:
            com o teclado fechado, quem ocupa aquele espaço é a barra de abas
            flutuante (`paddingConteudo`); com o teclado aberto, a barra sai de
            cena e quem ocupa é o teclado. Somar os dois deixa um vão morto do
            tamanho da barra — foi o "tá estranho" desta tela, e é o mesmo
            defeito que `components/Sheet.tsx` já documenta. */}
        <View style={[styles.inputWrap, ehFixo && styles.inputWrapFixo]}>
          <View style={styles.inputRow}>
            <TextInput
              accessibilityLabel="Mensagem para o Granabô"
              ref={inputRef}
              style={[styles.input, { minHeight: alturaMinimaCampo, maxHeight: alturaMaximaCampo }]}
              value={donoDasMensagensRef.current === dono ? texto : ''}
              onChangeText={setTexto}
              placeholder={ehFixo ? 'Escreva para o Granabô' : 'Pergunte ao Granabô…'}
              placeholderTextColor={theme.inkFaint}
              multiline
              numberOfLines={1}
              maxLength={500}
              editable={!enviando}
              returnKeyType="send"
              /* `submitBehavior="submit"` = envia e MANTÉM o foco. Antes aqui
                 estava `blurOnSubmit`, que faz o oposto: tira o foco ao
                 enviar, e era isso que derrubava o teclado a cada mensagem.
                 (`blurOnSubmit` também está depreciado em favor deste.) */
              submitBehavior="submit"
              onSubmitEditing={enviar}
            />
            <AppPressable
              onPress={enviando ? cancelarEnvio : enviar}
              style={[styles.botaoEnviar, (!texto.trim() || enviando) && styles.botaoEnviarDesabilitado]}
              disabled={!enviando && !texto.trim()}
              accessibilityLabel={enviando ? 'Cancelar consulta' : 'Enviar mensagem'}
            >
              {enviando ? (
                <IconeGrana nome="fechar" tamanho={20} cor={theme.paper} />
              ) : (
                <IconeGrana nome="enviar" tamanho={20} cor={theme.paper} />
              )}
            </AppPressable>
          </View>
        </View>
      </View>
      </View>
      </Animated.View>
    </View>
  );
}

/* ── Saudação contextual e sugestões de perguntas para tela vazia ────────── */

function obterTituloSaudacao(interacoes: number): string {
  if (interacoes > 0) {
    return 'Pronto pra olhar seus números!';
  }
  const hora = new Date().getHours();
  if (hora >= 5 && hora < 12) return 'Bom dia! Eu sou o Granabô';
  if (hora >= 12 && hora < 18) return 'Boa tarde! Eu sou o Granabô';
  return 'Boa noite! Eu sou o Granabô';
}

const FALAS_SAUDACAO_CURTAS = [
  'Oi! Tudo na ponta do lápis por aqui',
  'Pode perguntar ou mandar lançar!',
  'Tô de olho no saldo e nos cartões',
  'Toque em uma pergunta abaixo pra começar',
];

/* Grade 2x2 (pedido do Gabriel, 21/12): o cartão mostra só o `rotulo` curto,
   em uma linha (regra 14), e o toque leva a `pergunta` completa ao campo. */
const SUGESTOES_DETALHADAS: {
  rotulo: string;
  pergunta: string;
  icone: keyof typeof Ionicons.glyphMap;
}[] = [
  { rotulo: 'Alimentação', pergunta: 'Quanto gastei em Alimentação?', icone: 'restaurant-outline' },
  { rotulo: 'Meu crédito', pergunta: 'Como está meu crédito?', icone: 'card-outline' },
  { rotulo: 'Posso gastar?', pergunta: 'Quanto posso gastar?', icone: 'wallet-outline' },
  { rotulo: 'Resumo', pergunta: 'Resumo do mês', icone: 'pie-chart-outline' },
];

/* ── Estilos ──────────────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  /* Fundo escurecido cobrindo tudo. `zIndex` alto porque o painel precisa
     ficar acima da barra de abas flutuante (que já usa 40 no FAB). */
  /* Escurecimento forte, não médio: a 0.55 o mês, o saldo e os gráficos
     continuavam legíveis atrás e disputavam a atenção com a conversa. A
     hierarquia aqui precisa ser absoluta — enquanto o chat está aberto, ele é
     a única coisa que importa. A 0.86 o que está atrás vira contexto, não
     leitura.

     O desfoque entra como CAMADA SEPARADA por cima disto (ver `<BlurView>` no
     componente). A ordem importa: o escurecimento sozinho já resolve a
     hierarquia, então se o blur nativo não estiver disponível no aparelho, o
     resultado continua correto em vez de depender dele. */
  /* Sem recuo de propósito: o retângulo deste fundo é MEDIDO e alimenta a
     geometria da janela, então nada calculado pode mudá-lo. Um recuo aqui
     recriaria o laço de 16/09/2026, em que a janela pulava entre duas
     posições. */
  fundo: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 60,
  },
  painelFixo: { ...({ boxShadow: 'none' } as any) },
  /* Mesmo recuo e mesmo papel de texto dos títulos dos cartões; o fio para no
     recuo, como nos divisores de dentro deles. */
  cabecalhoFixo: { paddingHorizontal: 0, marginHorizontal: spacing.xl },
  cabecalhoTituloFixo: { ...textStyles.tituloBloco, color: theme.ink },
  /* Chegar ao fim da conversa não rola a tela ao lado. */
  listaFixa: { ...({ overscrollBehavior: 'contain' } as any) },
  listaConteudoFixa: { paddingHorizontal: spacing.xl },
  inputWrapFixo: { borderTopWidth: 0, paddingTop: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  tentarDeNovo: { alignSelf: 'flex-start', minHeight: touchTarget, justifyContent: 'center' },
  tentarDeNovoTexto: { fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, color: theme.accent2 },
  /* Posição e tamanho vêm de `geometriaDaConversa`, em coordenadas do fundo. */
  janela: {
    position: 'absolute',
  },
  veuBlur: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  veu: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.scrimFlutuante ?? 'rgba(2,18,23,0.56)',
  },
  /* O painel NÃO tem altura fixa: cresce com o conteúdo até o teto de 78% da
     janela. Numa tela pequena ele ocupa quase tudo; numa grande, fica sendo
     uma janela mesmo. `flexShrink` deixa o teclado espremê-lo sem estourar. */
  painel: {
    flex: 1,
    position: 'relative',
    backgroundColor: 'transparent',
    borderRadius: vidro?.raioFlutuante ?? 18,
    overflow: 'hidden',
    ...({ boxShadow: sombras.painelFlutuante } as any),
  },
  cabecalho: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: screenRhythm.padding,
    borderBottomWidth: 1,
    borderBottomColor: theme.rule,
  },
  cabecalhoIdentidade: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
    minWidth: 0,
  },
  cabecalhoTextos: { flexShrink: 1, minWidth: 0 },
  cabecalhoEyebrow: {
    fontFamily: fonts.regular,
    fontSize: type.legenda,
    color: theme.accent2,
    letterSpacing: tracking.pequeno,
  },
  cabecalhoTitulo: {
    fontFamily: fonts.regular,
    fontSize: type.titulo, letterSpacing: tracking.titulo,
    lineHeight: lh(type.titulo, 'titulo'),
    color: theme.ink,
  },
  /* 44 fixo: piso de alvo de toque, mesmo critério do botão de enviar. */
  botaoFechar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  /* `flex: 1`, não `flexShrink: 1`. Com o painel tendo altura fixa (3:4), um
     corpo que só encolhe se dimensiona pelo CONTEÚDO e deixa toda a sobra
     morta embaixo do campo — que era exatamente o vão relatado: a proporção
     aumentou a caixa, mas o conteúdo continuou do mesmo tamanho. Ocupando o
     que sobra, a lista cresce e o campo desce pro fim do painel. */
  corpo: { flex: 1 },
  /* A lista toma a altura entre o cabeçalho e o campo. Sem isto ela mediria
     pelo conteúdo, e uma conversa curta deixaria o campo flutuando no meio. */
  lista: { flex: 1 },
  listaConteudo: {
    paddingHorizontal: screenRhythm.padding,
    /* Folga maior em cima que embaixo: a primeira bolha encostava no fio do
       cabeçalho, e é ela que o olho encontra primeiro ao abrir a tela. */
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
    flexGrow: 1,
  },
  /* Sem histórico o topo não precisa da folga da primeira bolha: o estado
     vazio inteiro (texto + grade 2x2) cabe sem rolar na web 360. */
  listaVazia: {
    justifyContent: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },

  /* ── Bolhas ──────────────────────────────────────────────────────── */
  bolhaWrap: {
    flexDirection: 'row',
    marginBottom: spacing.sm,
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  bolhaWrapUsuario: {
    justifyContent: 'flex-end',
  },
  bolhaWrapAssistente: {
    justifyContent: 'flex-start',
  },
  denunciar: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -spacing.xs,
  },
  avatarBot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  bolha: {
    maxWidth: '78%',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
  },
  bolhaUsuario: {
    backgroundColor: theme.accentDeep,
    borderBottomRightRadius: spacing.xs,
  },
  bolhaAssistente: {
    backgroundColor: theme.itemFlutuanteFundo ?? 'rgba(5,34,41,0.28)',
    borderWidth: 1,
    borderColor: theme.itemFlutuanteBorda ?? theme.rule,
  },
  /* Falha do assistente NÃO é alarme. `theme.danger` é o coral reservado a
     coisa destrutiva (excluir conta, fatura atrasada), e o DESIGN.md é
     explícito: vermelho não existe no vocabulário da marca. Uma resposta que
     não veio é só uma resposta que não veio — o balão fica recuado e a tinta
     mais baixa, no mesmo tom calmo do resto. */
  bolhaErro: {
    backgroundColor: 'transparent',
    borderColor: theme.rule,
    borderStyle: 'dashed',
  },
  bolhaTextoErro: {
    color: theme.inkSoft,
  },
  bolhaTexto: {
    fontFamily: fonts.light,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: lh(type.corpo, 'corpo'),
  },
  bolhaTextoUsuario: {
    color: theme.ink,
  },
  bolhaTextoAssistente: {
    color: theme.ink,
  },
  pensando: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  pensandoTexto: {
    fontFamily: fonts.light,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    color: theme.inkSoft,
    fontStyle: 'italic',
  },

  /* ── Estado vazio (palco 3D de saudação) ─────────────────────────── */
  vazio: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  palcoMascoteVazio: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  balaoFalaMascote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.icone,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: theme.paperRaised,
    borderWidth: 1,
    borderColor: theme.ruleStrong,
    marginBottom: spacing.xs,
  },
  pontoOnline: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: theme.accent2,
  },
  balaoFalaTexto: {
    fontFamily: fonts.regular,
    fontSize: type.legenda,
    color: theme.accent2,
    letterSpacing: tracking.pequeno,
  },
  vazioTitulo: {
    fontFamily: fonts.regular,
    fontSize: type.titulo, letterSpacing: tracking.titulo,
    lineHeight: lh(type.titulo, 'titulo'),
    color: theme.ink,
    textAlign: 'center',
  },
  vazioTexto: {
    fontFamily: fonts.light,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'corpo'),
    color: theme.inkSoft,
    textAlign: 'center',
    maxWidth: 340,
  },
  /* Grade 2x2 em fluxo flex: duas células por linha, sem medida absoluta. */
  sugestoes: {
    width: '100%',
    maxWidth: 400,
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.sm,
    columnGap: spacing.sm,
    marginTop: spacing.xs,
  },
  celulaSugestao: {
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 0,
  },
  chipSugestao: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: theme.rule,
    backgroundColor: menta(0.05),
  },
  chipTexto: {
    textAlign: 'center',
    lineHeight: lh(type.nota, 'apoio'),
    fontFamily: fonts.light,
    fontSize: type.nota, letterSpacing: tracking.rotulo,
    color: theme.ink,
  },

  /* ── Input ───────────────────────────────────────────────────────── */
  inputWrap: {
    borderTopWidth: 1,
    borderTopColor: theme.rule,
    backgroundColor: 'transparent',
    /* Simétrico de propósito. Era `sm` em cima e `lg` embaixo (o recuo vinha
       do componente, de quando o rodapé ainda desviava do teclado por conta
       própria): o campo encostava no fio de cima e sobrava uma faixa vazia
       embaixo dele. Agora quem desvia do teclado é o painel inteiro, e aqui
       só resta o respiro, igual dos dois lados. */
    paddingVertical: spacing.md,
    paddingHorizontal: screenRhythm.padding,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  /* `minHeight`/`maxHeight` NÃO ficam aqui: dependem da escala de fonte e da
     altura da janela, que só existem em tempo de execução (ver o componente). */
  input: {
    flex: 1,
    minWidth: 0,
    backgroundColor: theme.itemFlutuanteFundo ?? 'rgba(5,34,41,0.28)',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: theme.itemFlutuanteBorda ?? theme.rule,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontFamily: fonts.light,
    fontSize: TAMANHO_TEXTO_CAMPO,
    letterSpacing: Platform.OS === 'web' ? tracking.rotulo : tracking.corpo,
    /* Mesma proporção de entrelinha das bolhas: sem ela o campo usava a métrica crua da
       fonte e, em 2 ou mais linhas, o texto digitado ficava colado. */
    lineHeight: lh(TAMANHO_TEXTO_CAMPO, 'corpo'),
    color: theme.ink,
  },
  /* 44 fixo aqui é proposital, ao contrário do campo ao lado: 44dp é o piso
     de alvo de toque das duas plataformas, e dp já é independente de
     densidade — num aparelho de 3x ele sai com o mesmo tamanho FÍSICO que num
     de 2x. Crescer com `fontScale` seria errado: o botão carrega um ícone,
     não texto, e quem aumentou a letra não pediu um botão maior. */
  botaoEnviar: {
    width: 44,
    height: 44,
    flexShrink: 0,
    borderRadius: 22,
    backgroundColor: theme.accent2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoEnviarDesabilitado: {
    opacity: 0.35,
  },
});
