import { createContext, use, useCallback, useEffect, useRef, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';
import { Alert } from './alerta';
import * as Linking from 'expo-linking';
import type { Session } from '@supabase/supabase-js';
import { supabase, iniciarSaidaLocal } from './supabase';
import { traduzirErroAuth, type ErroAuth } from './auth-errors';
import { removerPushHabitoAntesDeSair } from './push-notifications';
import { esquecerAcesso } from './entitlement-cache';
import {
  lerSessaoDoDisco,
  marcarSessaoNaoConfirmada,
  PRAZO_DONO_PADRAO_MS,
  sessaoDoCliente,
  sessaoExigeNovaSenha,
  concluirRecuperacaoDaSessao,
  esperarSessaoAte,
  identidadeDaSessao,
} from './sessao-offline';
import { esquecerTelas } from './cache-de-tela';
import { esquecerLancamentosLocais } from './offline-cache';
import { limparSnapshotWidgets } from './widgets-home-sync';
import { sairDaConta } from './sair-da-conta';
import { limparDiasComRegistro } from './data';
import { MODO_TESTE, SESSAO_TESTE } from './modo-teste';

type AuthContextValue = {
  session: Session | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: ErroAuth | null }>;
  signUp: (email: string, password: string) => Promise<{ error: ErroAuth | null; needsEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  /** Dispara o e-mail com o link para definir uma senha nova. */
  recuperarSenha: (email: string) => Promise<{ error: ErroAuth | null }>;
  /** Grava a senha nova. Só funciona com a sessão temporária que o link de recuperação cria. */
  definirNovaSenha: (senha: string) => Promise<{ error: ErroAuth | null }>;
  /**
   * true entre abrir o link de recuperação e salvar a senha nova. O link
   * autentica de verdade — sem esta marca a pessoa cairia direto na Início,
   * logada, e a senha continuaria a antiga, que é justamente a que ela não
   * lembra. O layout raiz usa isto para exigir a troca antes de seguir.
   */
  emRecuperacao: boolean;
  cancelarRecuperacao: () => Promise<void>;
  /**
   * A sessão em uso foi lida do aparelho porque a renovação do token não teve
   * rede. Continua sendo a conta certa, com os dados certos no cache — só que
   * nada que dependa do servidor vai funcionar até a internet voltar.
   */
  sessaoNaoConfirmada: boolean;
  erroInicializacao: string | null;
  recarregarSessao: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Nada muda depois de montar: só serve para saber se já hidratou. */
const SEM_ASSINATURA = () => () => {};

export function useSession() {
  const value = use(AuthContext);
  if (!value) {
    throw new Error('useSession precisa estar dentro de um <SessionProvider />');
  }
  /* Modo teste da landing: sessão fictícia, sem token (lib/modo-teste.ts).
     `MODO_TESTE` é false no export estático (sem `window`) e true no
     navegador; aplicado já na primeira renderização, o cliente desenhava o
     roteador onde o HTML do servidor tinha o indicador de carregamento, e o
     React acusava #418. Antes de hidratar, devolve o mesmo que o servidor
     (auditoria M1, 07/12/2026). */
  const hidratado = useSyncExternalStore(SEM_ASSINATURA, () => true, () => false);
  if (MODO_TESTE && hidratado) return { ...value, session: SESSAO_TESTE, isLoading: false, emRecuperacao: false, sessaoNaoConfirmada: false, erroInicializacao: null };
  return value;
}

const SCHEME_NATIVO = 'com.gabriouss.grana';
const ROTA_CALLBACK = 'auth/callback';
/** Recuperação de senha pedida no SITE (A6, decisão do autor em 27/09/2026).
 *  Fica fora do `pathPrefix` do App Link (`/auth/callback`, app.json) de
 *  propósito: no PKCE o `code_verifier` da recuperação mora no navegador que
 *  pediu, e o link do e-mail volta só com `?code=`, sem `type=recovery`. Pelo
 *  callback, o App Link entregaria o link ao app, que não tem o verifier e
 *  mostraria "E-mail confirmado" a quem não sabe a senha. Por este caminho o
 *  link abre sempre no navegador, onde `detectSessionInUrl` troca o código e
 *  emite `PASSWORD_RECOVERY`. */
const ROTA_RECUPERAR_WEB = 'auth/recuperar';

/** Para onde o e-mail de recuperação volta. Na web, a rota fora do App Link;
 *  no app, o callback de sempre pelo scheme nativo, que já funciona.
 *  Exportada para __tests__/app-links-callback.cjs. */
export function rotaDaRecuperacao(plataforma: string): string {
  return plataforma === 'web' ? ROTA_RECUPERAR_WEB : ROTA_CALLBACK;
}
/** Domínios do App Link (assetlinks.json em public/.well-known/), pelos quais
 *  o MESMO link de callback pode chegar ao app sem passar pelo navegador.
 *  `www` é o que aparece de fato nos e-mails: o domínio nu redireciona pra
 *  `www` (308, na borda do Vercel) antes de qualquer JS rodar, então
 *  `window.location.origin` — usado por `Linking.createURL` na web — já é
 *  sempre `www` no momento em que alguém chama `signUp`. O domínio nu fica
 *  como reforço (funciona na verificação do Android quando o aparelho segue
 *  o redirecionamento, a partir do Android 12), não como caminho principal. */
const DOMINIOS_APP_LINK = ['www.granaponto.com.br', 'granaponto.com.br'];

/** Exportada só para o teste em __tests__/app-links-callback.cjs poder chamar
 *  a lógica real de classificação sem montar a árvore de contexto/hooks. */
export function extrairCallbackSeguro(
  url: string
): { code: string; recuperacao: boolean; flowId?: string; viaAppLink: boolean } | { erro: string } | null {
  // O parser do Linking decodifica a query novamente e perde a rota se houver "%" literal.
  const parsed = Linking.parse(url.split(/[?#]/, 1)[0]);
  const schemeNativo = parsed.scheme === SCHEME_NATIVO || (__DEV__ && parsed.scheme === 'exp');
  const viaAppLink = parsed.scheme === 'https' && DOMINIOS_APP_LINK.includes(parsed.hostname ?? '');
  if ((!schemeNativo && !viaAppLink) || parsed.path !== ROTA_CALLBACK) return null;

  const queryParams: Record<string, string> = {};
  new URL(url).searchParams.forEach((value, key) => { queryParams[key] = value; });
  const erro = queryParams.error_description;
  if (typeof erro === 'string' && erro) {
    return { erro };
  }

  const code = queryParams.code;
  if (typeof code !== 'string' || code.length < 10 || code.length > 2048) return null;
  const type = queryParams.type;
  const flowId = queryParams.sb_flow_id;
  return {
    code,
    recuperacao: type === 'recovery',
    flowId: typeof flowId === 'string' ? flowId : undefined,
    viaAppLink,
  };
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [emRecuperacao, setEmRecuperacao] = useState(false);
  const [sessaoNaoConfirmada, setSessaoNaoConfirmada] = useState(false);
  const [erroInicializacao, setErroInicializacao] = useState<string | null>(null);
  /* Espelho síncrono do estado acima. O `onAuthStateChange` dispara fora do
     render e precisa decidir na hora se um evento sem sessão deve derrubar a
     sessão do disco — ler o `useState` ali entregaria o valor do render
     anterior. */
  const naoConfirmadaRef = useRef(false);
  const donoDosDiasRef = useRef<string | null>(null);
  const geracaoRef = useRef(0);
  const montadoRef = useRef(true);
  const saindoRef = useRef(false);
  const recuperacaoRef = useRef(0);
  const sessaoAtualRef = useRef<Session | null>(null);
  const fimAberturaRef = useRef(0);

  const aplicarSessao = useCallback((nova: Session | null, doDisco: boolean, manterGuardaRecuperacao = false) => {
    const dono = nova?.user.id ?? null;
    if (identidadeDaSessao(nova) !== identidadeDaSessao(sessaoAtualRef.current)) {
      recuperacaoRef.current++;
      if (!manterGuardaRecuperacao) setEmRecuperacao(false);
    }
    if (dono !== donoDosDiasRef.current) {
      limparDiasComRegistro();
      donoDosDiasRef.current = dono;
    }
    naoConfirmadaRef.current = doDisco;
    // O mesmo estado precisa alcançar quem não é componente (cache de tela).
    marcarSessaoNaoConfirmada(doDisco);
    setSessaoNaoConfirmada(doDisco);
    setSession(nova);
    sessaoAtualRef.current = nova;
    if (!nova && !manterGuardaRecuperacao) setEmRecuperacao(false);
  }, []);

  /**
   * O Supabase disse que não há sessão. Confere com o disco antes de acreditar.
   *
   * `getSession()` não é leitura de disco: com o token vencido ele tenta
   * renovar primeiro, e sem rede a renovação falha e a resposta vira
   * `session: null` — igualzinho a "nunca houve login". O `auth-js` só APAGA o
   * registro do aparelho quando a recusa é definitiva (refresh token inválido,
   * conta removida); falha de rede ele preserva. Então: registro ainda no
   * disco significa que a conta continua válida e o que faltou foi internet.
   */
  const resolverAusenciaDeSessao = useCallback(
    async (motivo: string, geracao: number, fim: number) => {
      const guardada = await esperarSessaoAte(() => lerSessaoDoDisco(fim - Date.now(), true), fim);
      if (!montadoRef.current || saindoRef.current || geracao !== geracaoRef.current) return;
      if (!guardada) {
        aplicarSessao(null, false);
        return;
      }
      const recuperacao = await esperarSessaoAte(() => sessaoExigeNovaSenha(guardada), fim);
      if (!montadoRef.current || saindoRef.current || geracao !== geracaoRef.current) return;
      console.warn('[sessao] seguindo com a sessão guardada no aparelho', {
        motivo,
        venceuEm: typeof guardada.expires_at === 'number' && Number.isFinite(new Date(guardada.expires_at * 1000).getTime())
          ? new Date(guardada.expires_at * 1000).toISOString()
          : 'sem prazo registrado',
      });
      aplicarSessao(guardada, true);
      setEmRecuperacao(recuperacao);
    },
    [aplicarSessao]
  );

  const falhouInicializacao = useCallback((geracao: number) => {
    if (!montadoRef.current || saindoRef.current || geracao !== geracaoRef.current) return;
    console.warn('[sessao] abertura não concluída; nova tentativa disponível');
    setErroInicializacao('Não conseguimos ler sua sessão. Tente novamente.');
    setIsLoading(false);
  }, []);

  const recarregarSessao = useCallback(async () => {
    if (saindoRef.current) return;
    const geracao = ++geracaoRef.current;
    const atual = () => montadoRef.current && !saindoRef.current && geracao === geracaoRef.current;
    const fim = Date.now() + 10_000;
    fimAberturaRef.current = fim;
    setIsLoading(true);
    setErroInicializacao(null);
    try {
      // SDK: 2 s. Disco e restrição de recuperação usam o restante do total.
      const { data, error } = await sessaoDoCliente(PRAZO_DONO_PADRAO_MS).catch(
        (erro: unknown) => ({ data: { session: null }, error: erro })
      );
      if (!atual()) return;
      if (data.session) {
        const recuperacao = await esperarSessaoAte(() => sessaoExigeNovaSenha(data.session!), fim);
        if (!atual()) return;
        aplicarSessao(data.session, false);
        setEmRecuperacao(recuperacao);
      } else {
        await resolverAusenciaDeSessao(error instanceof Error ? error.message : 'getSession devolveu vazio', geracao, fim);
      }
    } catch {
      falhouInicializacao(geracao);
    } finally {
      if (atual()) setIsLoading(false);
    }
  }, [aplicarSessao, resolverAusenciaDeSessao, falhouInicializacao]);

  useEffect(() => {
    let vivo = true;
    montadoRef.current = true;
    void recarregarSessao();

    const { data: listener } = supabase.auth.onAuthStateChange((evento, newSession) => {
      if (!vivo || saindoRef.current) return;
      const geracao = ++geracaoRef.current;
      if (newSession) {
        const mesmaSessao = identidadeDaSessao(sessaoAtualRef.current) === identidadeDaSessao(newSession);
        /* Qualquer sessão vinda do cliente é sessão confirmada pelo servidor —
           inclusive o TOKEN_REFRESHED que chega sozinho quando a internet
           volta, e que é o que tira o app do modo sem confirmação. */
        aplicarSessao(newSession, false);
        setErroInicializacao(null);
        if (!mesmaSessao || evento === 'INITIAL_SESSION' || evento === 'PASSWORD_RECOVERY') {
          // Não chama auth dentro do callback do SDK. Até a inspeção LOCAL,
          // a sessão fica atrás da guarda; refresh comum não desmonta rotas.
          setIsLoading(true);
          void sessaoExigeNovaSenha(newSession).then(recuperacao => {
            if (vivo && !saindoRef.current && geracao === geracaoRef.current) {
              setEmRecuperacao(recuperacao || evento === 'PASSWORD_RECOVERY');
              setIsLoading(false);
            }
          }).catch(() => falhouInicializacao(geracao));
        } else setIsLoading(false);
      } else if (evento === 'SIGNED_OUT') {
        // Saída deliberada (ou credencial recusada de vez): não há o que salvar.
        aplicarSessao(null, false);
        setErroInicializacao(null);
      } else {
        /* Evento sem sessão que NÃO é logout: tipicamente o INITIAL_SESSION
           que o cliente emite para cada assinante novo. Sem esta consulta ao
           disco, ele chegaria depois da leitura de cima e apagaria a sessão
           guardada que acabou de ser adotada. */
        const fim = evento === 'INITIAL_SESSION' ? fimAberturaRef.current : Date.now() + 5_000;
        void resolverAusenciaDeSessao(`evento ${evento} sem sessão`, geracao, fim).catch(() => falhouInicializacao(geracao)).finally(() => {
          if (vivo && geracao === geracaoRef.current) setIsLoading(false);
        });
      }
      /* Na web o cliente do Supabase consome a URL sozinho (detectSessionInUrl)
         e avisa aqui qual e-mail originou a sessão. PASSWORD_RECOVERY é o
         único caso em que estar logado NÃO significa que a pessoa pode seguir
         para o app: ela chegou por um link justamente porque não sabe a senha. */
      if (evento === 'PASSWORD_RECOVERY') { recuperacaoRef.current++; setEmRecuperacao(true); }
      if (evento === 'SIGNED_OUT') { recuperacaoRef.current++; setIsLoading(false); }
    });

    return () => {
      vivo = false;
      montadoRef.current = false;
      geracaoRef.current++;
      listener.subscription.unsubscribe();
    };
  }, [aplicarSessao, resolverAusenciaDeSessao, recarregarSessao, falhouInicializacao]);

  /* Trata o retorno do link de confirmação de e-mail (e de qualquer outro
     e-mail de auth — recuperação de senha, magic link) quando o app é aberto
     pelo callback dedicado do Grana.
     Só roda no nativo: na web o próprio cliente Supabase já faz isso sozinho
     via `detectSessionInUrl` (lib/supabase.ts), e rodar os dois ao mesmo
     tempo processaria a mesma URL duas vezes. */
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let ativo = true;
    const falhouCallback = () => {
      if (!ativo) return;
      // A URL e a exceção podem conter códigos de autenticação.
      console.warn('[sessao] não foi possível concluir o link de acesso');
      Alert.alert('Não foi possível entrar', 'Não conseguimos abrir este link. Volte para entrar e tente novamente.');
    };

    async function tratarUrl(url: string | null) {
      if (!ativo || !url) return;
      try {
        const resultado = extrairCallbackSeguro(url);
        if (!resultado) return;

        if ('erro' in resultado) {
          Alert.alert('Não foi possível confirmar', resultado.erro);
          return;
        }

        /* App Link (https://granaponto.com.br/auth/callback) do cadastro feito
           pela web: o code_verifier do PKCE fica gravado no navegador que
           chamou signUp, e o app nativo nunca tem acesso a ele — trocar o
           código por aqui falharia sempre. O e-mail já está confirmado no
           servidor (é o Supabase que gera esse link só depois da confirmação);
           só falta avisar a pessoa e mandá-la pro login. Recuperação de senha
           não entra aqui: continua tentando a troca, porque não é este ajuste
           que resolve esse caso. */
        if (resultado.viaAppLink && !resultado.recuperacao) {
          Alert.alert('E-mail confirmado', 'Entre com seu e-mail e senha');
          return;
        }

        if (resultado.recuperacao) setEmRecuperacao(true);
        const { error } = await supabase.auth.exchangeCodeForSession(
          resultado.code,
          resultado.flowId ? { flowId: resultado.flowId } : undefined
        );
        if (!ativo) return;
        if (error) {
          Alert.alert('Não foi possível entrar', traduzirErroAuth(error)?.mensagem ?? error.message);
          return;
        }
        // onAuthStateChange atualiza a sessão; a tela de callback conclui a navegação.
      } catch {
        falhouCallback();
      }
    }

    // Abertura a frio: o app nem estava rodando quando o link foi tocado.
    Linking.getInitialURL().then(tratarUrl).catch(falhouCallback);
    // App já aberto em segundo plano quando o link é tocado.
    const sub = Linking.addEventListener('url', ({ url }) => tratarUrl(url));
    return () => { ativo = false; sub.remove(); };
  }, []);

  const value: AuthContextValue = {
    session,
    isLoading,
    emRecuperacao,
    sessaoNaoConfirmada,
    erroInicializacao,
    recarregarSessao,
    cancelarRecuperacao: async () => { await value.signOut(); },
    async signIn(email, password) {
      saindoRef.current = false;
      geracaoRef.current++;
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: traduzirErroAuth(error) };
    },
    async recuperarSenha(email) {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: Linking.createURL(`/${rotaDaRecuperacao(Platform.OS)}`),
      });
      return { error: traduzirErroAuth(error) };
    },
    async definirNovaSenha(senha) {
      const recuperacao = recuperacaoRef.current;
      const sessao = sessaoAtualRef.current;
      if (saindoRef.current || !sessao) return { error: { mensagem: 'Entre novamente para definir sua senha.' } as ErroAuth };
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (!error && sessao && montadoRef.current && !saindoRef.current && recuperacao === recuperacaoRef.current) {
        await esperarSessaoAte(() => concluirRecuperacaoDaSessao(sessao), Date.now() + 2_000);
        if (montadoRef.current && !saindoRef.current && recuperacao === recuperacaoRef.current) {
          geracaoRef.current++;
          setEmRecuperacao(false);
          setIsLoading(false);
        }
      }
      return { error: traduzirErroAuth(error) };
    },
    async signUp(email, password) {
      saindoRef.current = false;
      geracaoRef.current++;
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          /* Sem isso, o Supabase usa a Site URL padrão do painel — que pode
             estar apontando pra qualquer coisa, inclusive um domínio morto.
             `Linking.createURL('/')` gera o endereço certo pra cada
             plataforma sozinho: `granaapp:///` no nativo, e a origem atual
             (`http://localhost:8099/`, ou o domínio de produção quando
             existir) na web. Ainda assim essa URL precisa estar cadastrada
             em Authentication → URL Configuration → Redirect URLs no painel
             do Supabase, ou a confirmação é recusada mesmo assim. */
          emailRedirectTo: Linking.createURL(`/${ROTA_CALLBACK}`),
        },
      });
      return { error: traduzirErroAuth(error), needsEmailConfirmation: !error && !data.session };
    },
    /* A sequência e os prazos moram em lib/sair-da-conta.ts: cada limpeza tem
       prazo próprio e a sessão sai sempre (achado A64, 19/09/2026). */
    async signOut() {
      if (!montadoRef.current || saindoRef.current) return;
      const donoSaida = sessaoAtualRef.current?.user.id ?? donoDosDiasRef.current;
      const saida = iniciarSaidaLocal(sessaoAtualRef.current);
      saindoRef.current = true;
      const geracaoSaida = ++geracaoRef.current;
      recuperacaoRef.current++;
      setIsLoading(true);
      // Revoga a sessão já; a guarda da recuperação só termina no finally desta saída.
      aplicarSessao(null, false, true);
      const aindaDestaSaida = () => geracaoSaida === geracaoRef.current && saida.atual();
      try {
      await sairDaConta({
        idDoUsuario: async () => donoSaida,
        limparVozesDaConta: async (userId) => {
          const { limparVozesDaConta } = await import('./widget-voz-pendentes');
          await limparVozesDaConta(userId);
        },
        limparAvisosDoBanco: async () => {
          const { limparTudoAvisos } = await import('@/modules/grana-avisos');
          await limparTudoAvisos();
        },
        limparCaixaDeAvisos: async (userId) => {
          const { limparCaixa } = await import('./avisos-banco/caixa');
          await limparCaixa(userId);
        },
        /* Some da tela inicial antes de a sessão ser removida: nenhuma conta
           seguinte pode herdar o saldo, boleto ou cofrinho da anterior. */
        limparWidgets: limparSnapshotWidgets,
        limparDiasComRegistro,
        /* O acesso guardado para uso offline sai junto: sair é deliberado, e
           nenhuma conta seguinte pode entrar no app pelo prazo da anterior. */
        esquecerAcesso,
        /* E o cache de leitura das telas: deixar extrato, boleto e meta de
           alguém no disco depois de a pessoa sair é guardar dado financeiro
           sem razão nenhuma para tê-lo. */
        esquecerTelas,
        esquecerLancamentosLocais,
        removerPush: removerPushHabitoAntesDeSair,
        // Cliente e slot capturados antes de qualquer await da limpeza.
        signOutNoServidor: saida.servidor,
        esquecerSessaoDoDisco: saida.limpar,
        aplicarSaida: () => { if (aindaDestaSaida()) aplicarSessao(null, false, true); },
      });
      } finally {
        if (aindaDestaSaida()) {
          aplicarSessao(null, false);
          saindoRef.current = false;
          if (montadoRef.current) setIsLoading(false);
        }
      }
    },
  };

  return <AuthContext value={value}>{children}</AuthContext>;
}
