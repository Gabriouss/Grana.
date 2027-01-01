import { fetchDiasDeAtividade } from '@/lib/data';
import { useEffect, useRef, useState } from 'react';
import { Stack, usePathname, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { chegouEmEntrar, marcarSessaoAberta } from '@/lib/rota-inicio';
import Head from 'expo-router/head';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/lib/auth-context';
import { PrivacyProvider } from '@/lib/privacy-context';
import { WidgetPrivacyProvider } from '@/lib/widget-privacy-context';
import { DemoProvider } from '@/lib/demo-context';
import { FlagsProvider } from '@/lib/feature-flags';
import { fonts, lh, radius, spacing, theme, type, tracking } from '@/lib/theme';
import { instalarAnelDeFoco, instalarDocumentoWeb } from '@/lib/foco-web';
import { acompanharFocoParaModais } from '@/lib/modal-accessibility';
import { capturarDestinoProtegido, consumirDestinoPosLogin, ehRotaDeAdmin, restaurarDestino } from '@/lib/destino-pos-login';
import { EntitlementProvider, useEntitlement } from '@/lib/entitlement-context';
import { deveSegurarRotas } from '@/lib/entitlement-cache';
import WebPhoneFrame from '@/components/WebPhoneFrame';
import AppLockGate from '@/components/AppLockGate';
import AppPressable from '@/components/AppPressable';
import AlertaHost from '@/components/AlertaHost';
import { FaixaTopoProvider } from '@/lib/faixa-topo';
import { AppLockProvider } from '@/lib/app-lock-context';
import { ScreenCaptureProvider } from '@/lib/screen-capture-context';
import UpdateBanner from '@/components/UpdateBanner';
import { ehCanalPlay } from '@/lib/canal';
import NovidadesModal from '@/components/NovidadesModal';
import AvisoFlagModal from '@/components/AvisoFlagModal';
import ConviteAppAndroid from '@/components/ConviteAppAndroid';
import RespostaVozWidget from '@/components/RespostaVozWidget';
import VozesSalvasLocalmente from '@/components/VozesSalvasLocalmente';
import SincronizadorWidgetsHome from '@/components/SincronizadorWidgetsHome';
import { carregarNotifPrefs, scheduleDailyHabitReminder } from '@/lib/notifications';
import { observarTrocaDeTokenPush, sincronizarPushHabito } from '@/lib/push-notifications';
import { fetchTransactions } from '@/lib/data';
import { contextoDoLembrete } from '@/lib/contexto-lembrete';
// Registra o handler de notificações locais e remotas assim que o app abre.
import '@/lib/notifications';
import { depoisDaPrimeiraPintura } from '@/lib/depois-da-pintura';

const FAVICON_SVG = '/favicon.svg?v=grana-gradiente-20260830';
const FAVICON_PNG = '/favicon.png?v=grana-gradiente-20260830';

/* Segura o splash nativo (o logotipo em gradiente, configurado pelo plugin
   expo-splash-screen no app.json) até a Neue Machina estar carregada. Sem
   isso o app aparecia por um instante com a fonte do sistema e trocava
   depois. Vai no escopo global, sem await, como manda a doc do SDK 57. */
void SplashScreen.preventAutoHideAsync().catch(() => console.warn('[boot] splash não pôde ser retido'));
void SystemUI.setBackgroundColorAsync(theme.paper).catch(() => console.warn('[boot] fundo nativo indisponível'));


export default function RootLayout() {
  const [tentativa, setTentativa] = useState(0);
  return <PrepararAbertura key={tentativa} tentarNovamente={() => setTentativa(i => i + 1)} />;
}

export function PrepararAbertura({ tentarNovamente }: { tentarNovamente: () => void }) {
  /* Bloqueia captura de tela. No Android isso liga o FLAG_SECURE, que além de
     impedir o print também apaga a miniatura do app no alternador de tarefas —
     que é onde os saldos vazavam para quem só pegasse o celular na mão. No iOS
     o sistema não deixa impedir o print; lá o hook apenas detecta.

     É sempre ligado, como nos apps de banco. Se um dia a pessoa precisar
     printar o próprio orçamento, o caminho é transformar isto num ajuste no
     Perfil — não em remover a proteção. */
  const [fontsLoaded, fontsError] = useFonts({
    'NeueMachina-Light': require('../assets/fonts/NeueMachina-Light.otf'),
    'NeueMachina-Regular': require('../assets/fonts/NeueMachina-Regular.otf'),
  });
  const [prazoDasFontesVenceu, setPrazoDasFontesVenceu] = useState(false);
  useEffect(() => {
    if (fontsLoaded || fontsError) return;
    const timer = setTimeout(() => setPrazoDasFontesVenceu(true), 8_000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontsError]);
  const falhaDasFontes = !fontsLoaded && (!!fontsError || prazoDasFontesVenceu);

  /* Anel de foco do teclado, só na web. Fora do efeito das fontes de
     propósito: não depende delas e precisa valer desde o primeiro render,
     inclusive na tela de carregamento. */
  useEffect(() => {
    instalarDocumentoWeb();
    instalarAnelDeFoco();
    acompanharFocoParaModais();
    /* Antes de o roteador reescrever a URL: quem abriu /credito deslogado
       precisa voltar para /credito depois de entrar. */
    capturarDestinoProtegido();
  }, []);

  useEffect(() => {
    if (!fontsLoaded && !falhaDasFontes) return;
    /* Neue Machina é a ÚNICA fonte do produto: marca, títulos, corpo,
       controles, campos e dados, em toda plataforma. Este comentário já disse
       o contrário ("corpo/controles usam a fonte do sistema"), sobra de uma
       rodada que trocou o corpo pela fonte do sistema achando que Dynamic Type
       exigia isso, e que foi revertida. Texto de fonte customizada escala
       normalmente; não havia troca a fazer. */
    void SplashScreen.hideAsync().catch(() => console.warn('[boot] não foi possível encerrar o splash'));
  }, [fontsLoaded, falhaDasFontes]);

  /* `+html.tsx` cobre o export estático, mas o Metro não o injeta no HTML
     inicial durante o desenvolvimento. Manter o Head no layout raiz faz o
     mesmo ícone oficial acompanhar todas as rotas, inclusive a área logada,
     e a versão na URL invalida o favicon antigo que o navegador guarda com
     cache especialmente agressivo. */
  const identidadeWeb = Platform.OS === 'web' ? (
    <Head>
      <link rel="icon" type="image/svg+xml" sizes="any" href={FAVICON_SVG} />
      <link rel="icon" type="image/png" sizes="512x512" href={FAVICON_PNG} />
      <link rel="apple-touch-icon" href={FAVICON_PNG} />
    </Head>
  ) : null;

  if (falhaDasFontes) {
    // Sem fonte customizada ou providers: o próprio recurso que falhou não
    // pode ser necessário para ler o recibo e iniciar outra tentativa.
    return <RecuperarAbertura mensagem="Não conseguimos preparar a abertura do Grana." tentarNovamente={tentarNovamente} />;
  }

  if (!fontsLoaded) {
    // O splash nativo ainda está por cima; esta view é só o fundo por baixo
    // dele, na mesma cor, pra não haver um flash claro entre um e outro.
    return (
      <>
        {identidadeWeb}
        <View style={{ flex: 1, backgroundColor: theme.paper }} />
      </>
    );
  }

  const arvore = (
    <>
      {identidadeWeb}
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <FaixaTopoProvider>
          <AppLockProvider>
          <AlertaHost />
          <SessionProvider>
          {/* Dentro do SessionProvider porque a leitura de `feature_flags`
              passa por RLS e exige sessão; por fora do resto porque qualquer
              tela pode precisar perguntar se uma ferramenta está no ar. */}
          <FlagsProvider>
          <EntitlementProvider>
            <PrivacyProvider>
            <WidgetPrivacyProvider>
              <DemoProvider>
                  <ScreenCaptureProvider>
                    <StatusBar style="light" />
                    {/* A trava fica por fora do WebPhoneFrame: cobrir só o miolo
                        deixaria a moldura da web visível, e por dentro dela o
                        conteúdo continuaria montado sob uma cobertura parcial. */}
                    <AppLockGate>
                      <WebPhoneFrame>
                        <RootNavigator />
                      </WebPhoneFrame>
                    </AppLockGate>
                  </ScreenCaptureProvider>
              </DemoProvider>
            </WidgetPrivacyProvider>
            </PrivacyProvider>
          </EntitlementProvider>
          </FlagsProvider>
          </SessionProvider>
          </AppLockProvider>
        </FaixaTopoProvider>
      </SafeAreaProvider>
    </>
  );

  /* Compensa, só no navegador, um desvio do `useId` entre o HTML do servidor
     e a hidratação (A3, 24/10/2026). No export, o expo-router desenha a
     página dentro do `<html>` de `app/+html.tsx`, cujos filhos são DOIS
     (`<head>` e `<body>`): o React conta isso como uma bifurcação da árvore,
     e todo `useId` abaixo dela ganha um trecho a mais no servidor. O navegador
     hidrata a partir do `#root`, sem essa bifurcação. Sem a compensação, os ids
     da landing divergiam (`brand-gradient-…`, `faq-resposta-…`, os nomes de
     keyframe da névoa, do reflexo do CTA e da faixa de confiança), o React
     não corrige atributo na hidratação, e a animação que procura o keyframe
     pelo id do cliente parava. Um par `[null, árvore]` reproduz a mesma
     bifurcação (dois filhos, a árvore no segundo), no ponto da árvore em que
     ela não muda mais nada. Fora da hidratação o `useId` do cliente não
     depende da posição, então o par não afeta as outras rotas. Conferido
     comparando o `id` do DOM com o das props do React em todos os elementos
     da landing do export de produção (script `ids2.py` da rodada `a3`, em Grana-temporarios). */
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return (
      <>
        {null}
        {arvore}
      </>
    );
  }
  return arvore;
}

/**
 * Última barreira para uma exceção que escapou das telas.
 *
 * O Expo Router usa a exportação do layout raiz como ErrorBoundary. O log
 * guarda só metadados: mensagens de exceção podem carregar descrição ou
 * valores financeiros, portanto não entram no recibo do erro.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  console.error('[erro-global]', {
    nome: error.name,
    tamanhoMensagem: error.message.length,
  });

  return (
    <View style={styles.erroGlobal}>
      <Text style={styles.erroGlobalCodigo}>Ops</Text>
      <Text style={styles.erroGlobalTitulo}>Não conseguimos abrir esta tela.</Text>
      <Text style={styles.erroGlobalTexto}>
        O Grana. encontrou um problema inesperado. Tente novamente; seus dados continuam protegidos.
      </Text>
      <AppPressable
        onPress={() => void retry()}
        accessibilityRole="button"
        accessibilityLabel="Tentar abrir a tela novamente"
        style={styles.erroGlobalBotao}
      >
        <Text style={styles.erroGlobalBotaoTexto}>Tentar novamente</Text>
      </AppPressable>
    </View>
  );
}

export function RootNavigator() {
  const { session, isLoading, emRecuperacao, erroInicializacao, recarregarSessao } = useSession();
  const { estado: estadoAcesso } = useEntitlement();
  const router = useRouter();
  /* Só a web usa `pathname` para saber se está na landing (`/`). No nativo,
     assinar `usePathname()` na raiz redesenhava `RootNavigator` e toda a pilha
     `<Stack>` a cada toque de troca de aba. */
  const pathname = Platform.OS === 'web' ? usePathname() : '';
  const landingNaWeb = Platform.OS === 'web' && pathname === '/';

  /* A landing pode ter nascido escondida pelo script do `<head>`
     (`app/+html.tsx`): quem tem sessão salva neste navegador, ou abre numa tela
     larga, não pode ver o HTML do servidor piscar antes da área logada ou do
     layout certo. Com a sessão resolvida, o que estiver na tela já é o
     definitivo: o indicador e depois a área logada, ou a landing com a medida
     real da janela. */
  useEffect(() => {
    if (isLoading || Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.removeAttribute('data-grana-espera');
  }, [isLoading]);

  useEffect(() => {
    const userId = session?.user.id;
    if (!userId || isLoading || emRecuperacao || erroInicializacao || Platform.OS === 'web' || estadoAcesso?.allowed !== true) return;

    let encerrado = false;
    const sincronizar = async () => {
      const prefs = await carregarNotifPrefs();
      if (encerrado) return;
      const resultado = await sincronizarPushHabito(userId, prefs);
      /* Sem push remoto, o lembrete local é o único que existe — e até
         07/09/2026 ele só era agendado quando a Início terminava de carregar
         os lançamentos. Como o push nunca chegou a funcionar (o projeto não
         tem `google-services.json` nem credencial FCM, então
         `getExpoPushTokenAsync` sempre falhou; `push_tokens` estava vazia
         para todas as contas), as janelas de almoço e noite ficavam à mercê
         de qual tela a pessoa abriu primeiro. Agendar aqui garante as duas em
         toda abertura, com os mesmos dados que o Perfil já usava. */
      if (encerrado || resultado !== 'fallback-local' || !prefs.lembreteDiarioAtivo) return;
      const transacoes = await fetchTransactions({ sinceDays: 35 });
      if (encerrado) return;
      await scheduleDailyHabitReminder({
        ...prefs.horario,
        ...contextoDoLembrete(transacoes, new Date(), await fetchDiasDeAtividade()),
        almocoAtivo: prefs.almocoAtivo,
      });
    };
    const tentarSincronizar = () => void sincronizar().catch(() => {});

    /* A primeira rodada espera a Início pintar: ela busca lançamentos e dias
       de atividade, que a Início também pede ao abrir. */
    const cancelarPrimeira = depoisDaPrimeiraPintura(tentarSincronizar);
    const appState = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') tentarSincronizar();
    });
    const token = observarTrocaDeTokenPush(tentarSincronizar);

    return () => {
      encerrado = true;
      cancelarPrimeira();
      appState.remove();
      token?.remove();
    };
  }, [session?.user.id, estadoAcesso?.allowed, isLoading, emRecuperacao, erroInicializacao]);

  /* O widget consegue gravar sem rede, mas a transcrição e a RPC precisam
     dela. O headless mantém o áudio no cache quando a conexão cai; aqui a
     fila é retomada ao abrir o app e a cada volta ao primeiro plano. */
  useEffect(() => {
    if (!session?.user.id || isLoading || emRecuperacao || erroInicializacao || Platform.OS !== 'android' || estadoAcesso?.allowed !== true) return;
    let encerrado = false;
    const tentar = () => {
      if (encerrado || AppState.currentState !== 'active') return;
      void import('@/lib/voice-operations').then(({ sincronizarOperacoesVoz }) =>
        sincronizarOperacoesVoz()).catch(() => {});
      void import('@/lib/widget-voz-task').then(({ tentarVozesPendentes }) => {
        if (!encerrado) return tentarVozesPendentes();
      }).catch(() => {});
    };

    // Fila de voz é de segundo plano: a primeira rodada espera a Início pintar.
    const cancelarPrimeira = depoisDaPrimeiraPintura(tentar);
    const intervaloVoz = setInterval(tentar, 30_000);
    const appState = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') tentar();
    });
    return () => {
      encerrado = true;
      cancelarPrimeira();
      clearInterval(intervaloVoz);
      appState.remove();
    };
  }, [session?.user.id, estadoAcesso?.allowed, isLoading, emRecuperacao, erroInicializacao]);

  /* Fila manual salva sem rede (item 35): só Lançamentos a enviava ao abrir, e
     o timer de nova tentativa morre com o processo. Reiniciado em outra tela,
     o que estava no disco ficava parado. Dispara ao abrir e a cada volta ao
     primeiro plano; a espera entre falhas continua sendo a da própria fila. */
  useEffect(() => {
    if (!session?.user.id || isLoading || emRecuperacao || erroInicializacao || estadoAcesso?.allowed !== true) return;
    let encerrado = false;
    const tentar = () => {
      if (encerrado) return;
      void import('@/lib/offline-cache').then(async (fila) => {
        if (encerrado) return;
        try {
          await fila.flushPendingQueue();
        } catch (erro) {
          console.error('[offline] retomada da fila pela raiz falhou', erro);
        }
        /* A rodada pode ter sido de outra conta (troca A→B no meio): se ainda
           sobra item desta, arma a próxima tentativa sem repetir agora. */
        if (!encerrado && await fila.getPendingCount() > 0) fila.agendarNovaTentativa();
      }).catch((erro) => console.error('[offline] retomada da fila pela raiz falhou', erro));
    };

    tentar();
    const appState = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') tentar();
    });
    return () => {
      encerrado = true;
      appState.remove();
    };
  }, [session?.user.id, estadoAcesso?.allowed, isLoading, emRecuperacao, erroInicializacao]);

  /* Lembretes de contas acertados ao abrir e a cada volta ao primeiro plano
     (feedback do Gabriel, 08/12/2026): até aqui só a tela Contas cancelava o
     lembrete de conta paga. Conta paga na web, em outro aparelho ou sem abrir
     Contas depois seguia avisando "vence hoje" e "atrasada". */
  useEffect(() => {
    if (!session?.user.id || isLoading || emRecuperacao || Platform.OS === 'web' || estadoAcesso?.allowed !== true) return;
    let encerrado = false;
    const acertar = async () => {
      if (encerrado || AppState.currentState !== 'active') return;
      const [{ fetchBills }, cache, { reconciliarLembretesDeContas }] = await Promise.all([
        import('@/lib/data'), import('@/lib/cache-de-tela'), import('@/lib/notifications'),
      ]);
      const contas = await fetchBills();
      if (encerrado) return;
      /* Sem rede a lista vem do disco e pode estar velha: só cancela conta
         paga que ela conhece, sem apagar desconhecida nem reagendar. */
      await reconciliarLembretesDeContas(contas, { listaDoServidor: !cache.estaServindoDoCache() });
    };
    const tentar = () => void acertar().catch((erro) => console.error('[lembretes] acerto das contas falhou', erro));

    // Lembretes não têm pressa: a primeira rodada espera a Início pintar.
    const cancelarPrimeira = depoisDaPrimeiraPintura(tentar);
    const appState = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') tentar();
    });
    return () => {
      encerrado = true;
      cancelarPrimeira();
      appState.remove();
    };
  }, [session?.user.id, estadoAcesso?.allowed, isLoading, emRecuperacao]);

  /* Quem saiu da conta não pediu a tela em que estava: o próximo login começa
     na Início. Só guarda destino quem abriu o endereço já sem sessão. */
  const teveSessao = useRef(false);
  useEffect(() => { if (session) { teveSessao.current = true; marcarSessaoAberta(); } }, [session]);
  /* O endereço passa por Entrar e volta a `/` enquanto as telas trocam; só vale
     como chegada depois de parar ali. */
  useEffect(() => {
    if (session || pathname !== '/sign-in') return;
    const parou = setTimeout(chegouEmEntrar, 500);
    return () => clearTimeout(parou);
  }, [session, pathname]);

  /* Link protegido aberto sem sessão vai para o login, não para a página de
     marketing. Sem isto o expo-router caía na landing e o destino sumia. */
  useEffect(() => {
    if (isLoading || session || Platform.OS !== 'web') return;
    if (teveSessao.current) return;
    if (!capturarDestinoProtegido()) return;
    router.replace('/sign-in');
  }, [isLoading, session, router]);

  /* Já com sessão: volta ao destino que a pessoa tinha pedido.

     Espera a área logada ABRIR antes de navegar, e não navega para onde já
     está. Sem essas duas condições isto era um laço infinito em toda tela
     logada da web: navegava para `/perfil` com o grupo de `/perfil` ainda
     fechado, o roteador caía, a raiz remontava, a montagem regravava o
     destino e tudo recomeçava — com sessão, flags e acesso refazendo as suas
     chamadas a cada volta. A regra e a medição estão em
     `restaurarDestino`, em lib/destino-pos-login.ts. */
  const areaLogadaAberta = estadoAcesso?.allowed === true;
  useEffect(() => {
    if (isLoading || !session || emRecuperacao) return;
    const destino = restaurarDestino({
      areaLogadaAberta,
      caminhoAtual:
        Platform.OS === 'web' && typeof window !== 'undefined'
          ? window.location.pathname + window.location.search
          : '',
      consumir: consumirDestinoPosLogin,
    });
    if (destino) router.replace(destino as never);
  }, [isLoading, session, emRecuperacao, areaLogadaAberta, router]);

  /* Não depende do "carregando" do acesso, de propósito. Ele nasce falso e só
     liga no primeiro efeito, então havia uma pintura com sessão e sem estado
     que passava pela guarda: todos os grupos protegidos abaixo fechavam de uma
     vez e o roteador caía em `ativar`, a primeira tela sem guarda — visto em
     produção na web como "Ativando sua assinatura…" em `/graficos`. A decisão
     mora em `lib/entitlement-cache.ts`, testada. */
  /* `/admin` tem sessão, TOTP e "sem acesso" próprios: segurar as rotas aqui
     desmontava o painel no instante do Entrar e jogava a pessoa na Início. */
  const noAdmin =
    Platform.OS === 'web' && typeof window !== 'undefined' && ehRotaDeAdmin(window.location.pathname);
  if (erroInicializacao) return <RecuperarAbertura mensagem={erroInicializacao} tentarNovamente={() => void recarregarSessao()} />;
  if (!noAdmin && deveSegurarRotas({ carregandoSessao: isLoading, temSessao: !!session && !emRecuperacao, estadoAcesso, landingNaWeb })) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.paper, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={theme.ink} />
      </View>
    );
  }

  /* Stack.Protected (padrão atual do expo-router) em vez de redirect manual
     via useEffect+useSegments: evita o "flash" de uma tela não autorizada
     antes do redirect disparar, porque a tela protegida nunca chega a
     montar quando o guard está fechado. */
  return (
    <View style={{ flex: 1 }}>
      {/* Só na área logada: avisar de atualização antes do login seria
          atrito sem propósito pra quem ainda nem entrou no app. */}
      {session && !emRecuperacao && !ehCanalPlay() && <UpdateBanner />}
      {session && !emRecuperacao && <NovidadesModal />}
      {/* Depois do NovidadesModal na árvore, mas os dois são independentes:
          quando as duas condições valem, quem estiver por cima ganha a vez e o
          outro aparece na próxima abertura. Empilhar dois pop-ups na primeira
          abertura seria pior que atrasar um deles. */}
      {session && !emRecuperacao && <AvisoFlagModal />}
      {/* Só dispara na web, uma vez por navegador: é o único ponto do fluxo
          de compra em que alguém que acabou de assinar fica sabendo que
          existe aplicativo. Ver components/ConviteAppAndroid.tsx. */}
      {session && !emRecuperacao && <ConviteAppAndroid />}
      {/* Toque na notificação do widget de voz: "Desfazer" apaga o que aquela
          fala criou; um lançamento que o widget não salvou sozinho abre a
          revisão com a transcrição pronta. */}
      {session && !emRecuperacao && <RespostaVozWidget />}
      {session && !emRecuperacao && <VozesSalvasLocalmente key={session.user.id} />}
      {/* Snapshot mínimo e cifrado usado pelos widgets informativos Android. */}
      {!emRecuperacao && <SincronizadorWidgetsHome />}
      <Stack screenOptions={{ headerShown: false }}>
        {/* O link de recuperação autentica de verdade — sem este guard a
            pessoa cairia direto na Início, logada, com a senha antiga (a que
            esqueceu) continuando ativa. `emRecuperacao` prende a navegação
            aqui até `definirNovaSenha` ter sucesso (ver lib/auth-context.tsx). */}
        <Stack.Protected guard={!!session && emRecuperacao}>
          <Stack.Screen name="nova-senha" />
        </Stack.Protected>
        <Stack.Protected guard={!!session && !emRecuperacao && !!estadoAcesso?.allowed}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!!session && !emRecuperacao && estadoAcesso?.allowed === false}>
          <Stack.Screen name="assinar" />
        </Stack.Protected>
        <Stack.Protected guard={!session}>
          {/* Primeiro da lista de propósito: sem isso, `/` cai no primeiro
              nome declarado — hoje "sign-in" — em vez da landing page
              (app/index.tsx), que é quem deve receber quem chega de fora. */}
          <Stack.Screen name="index" />
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="sign-up" />
        </Stack.Protected>
        {/* Sem Stack.Protected de propósito: o link de ativação da compra
            (ver app/ativar.tsx) precisa funcionar tanto logado quanto
            deslogado — os dois casos são tratados dentro da própria tela. */}
        <Stack.Screen name="ativar" />
        {/* A distribuição direta precisa abrir antes de existir uma conta, tanto
            pelo e-mail da compra quanto pela landing. */}
        <Stack.Screen name="baixar" />
        {/* Teste interativo da landing (lib/modo-teste.ts): sem guarda, porque é
            ele quem marca a janela como teste antes de abrir a área do app. */}
        <Stack.Screen name="experimentar" />
        <Stack.Screen name="admin" />
        {/* Callback PKCE dedicado: recebe somente um código curto e de uso
            único; a troca pela sessão acontece em auth-context. */}
        <Stack.Screen name="auth/callback" />
        {/* Recuperação de senha pedida no site (A6): fora do App Link, abre
            sempre no navegador e leva a `nova-senha`. */}
        <Stack.Screen name="auth/recuperar" />
        {/* Também sem Stack.Protected: Termos, Privacidade e Exclusão de
            dados precisam abrir de qualquer lugar — do cadastro (antes de
            existir conta), do Perfil (já logado), e de fora do app (link do
            checkout do provedor de pagamento, painel da Meta, ficha da Play Store). */}
        <Stack.Screen name="termos" />
        <Stack.Screen name="privacidade" />
        <Stack.Screen name="exclusao-de-dados" />
      </Stack>
    </View>
  );
}

function RecuperarAbertura({ mensagem, tentarNovamente }: { mensagem: string; tentarNovamente: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: theme.paper, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Text accessibilityRole="alert" style={{ color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, textAlign: 'center', maxWidth: 360 }}>{mensagem}</Text>
      <Pressable onPress={tentarNovamente} accessibilityRole="button" accessibilityLabel="Tentar abrir novamente"
        style={{ marginTop: 24, minHeight: 48, padding: 16, borderColor: theme.ink, borderWidth: 1, borderRadius: 12 }}>
        <Text style={{ color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo }}>Tentar novamente</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  erroGlobal: {
    flex: 1,
    backgroundColor: theme.paper,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  erroGlobalCodigo: {
    color: theme.accent2,
    fontSize: type.destaque, letterSpacing: tracking.titulo,
    fontFamily: fonts.regular,
    marginBottom: spacing.md,
  },
  erroGlobalTitulo: {
    color: theme.ink,
    fontSize: type.titulo, letterSpacing: tracking.titulo,
    lineHeight: lh(type.titulo, 'titulo'),
    fontFamily: fonts.regular,
    textAlign: 'center',
  },
  erroGlobalTexto: {
    maxWidth: 420,
    color: theme.inkSoft,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: lh(type.apoio, 'corpo'),
    fontFamily: fonts.light,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  erroGlobalBotao: {
    marginTop: spacing.xl,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: theme.ruleStrong,
    backgroundColor: theme.paperRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  erroGlobalBotaoTexto: {
    color: theme.accent2,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    fontFamily: fonts.regular,
  },
});
