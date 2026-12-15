import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/lib/auth-context';
import { guardarTokenAtivacaoPendente } from '@/lib/assinatura';
import { useDestinoDaSessao } from '@/lib/destino-da-sessao';
import { useEntitlement } from '@/lib/entitlement-context';
import { supabase } from '@/lib/supabase';
import { theme, spacing, radius, fonts, type, lh, tracking } from '@/lib/theme';
import { colunaFormulario } from '@/lib/breakpoints';
import { obterUrlDownloadAndroid } from '@/lib/download-app';
import { ehCanalPlay } from '@/lib/canal';
import AppPressable from '@/components/AppPressable';
import BrandLogotype from '@/components/BrandLogotype';

/**
 * Duas portas de entrada para a MESMA tela, e nenhuma das duas tem token na
 * maioria das vezes:
 *
 * 1. `.../ativar?token=...` — o link de ativação que existiria se o provedor
 *    de pagamento suportasse token por compra. Cobre quem comprou com um
 *    e-mail diferente do que usa (ou vai usar) no Grana., único caso que o
 *    vínculo automático por e-mail (ver lib/assinatura.ts) não resolve
 *    sozinho.
 * 2. `.../ativar`, SEM token — o link de acesso pós-compra configurado no
 *    painel da Cakto (`emailAccessLink`), que é FIXO e igual pra todo
 *    comprador: a Cakto não tem como injetar um token por pessoa nesse campo.
 *    É o destino de quem acabou de pagar e nunca teve conta no Grana., então
 *    a orientação aqui é a única coisa que substitui um link de verdade.
 *
 * Fora de qualquer Stack.Protected em app/_layout.tsx de propósito: precisa
 * funcionar tanto pra quem já está logado (vincula na hora) quanto pra quem
 * ainda vai logar ou se cadastrar (guarda o token, se houver, e vincula depois
 * — ver vincularAssinaturasPendentes, chamada no login em
 * lib/auth-context.tsx; sem token, o vínculo por e-mail já cobre sozinho).
 */
export default function Ativar() {
  const { session, isLoading: sessaoCarregando } = useSession();
  const { recarregar, sincronizacao } = useEntitlement();
  const destino = useDestinoDaSessao();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const urlDownload = obterUrlDownloadAndroid();
  const [erroDownload, setErroDownload] = useState<string | null>(null);

  async function abrirDownload() {
    setErroDownload(null);
    if (!urlDownload) {
      router.push('/baixar');
      return;
    }
    try {
      await Linking.openURL(urlDownload);
    } catch {
      setErroDownload('Não conseguimos abrir o download. Tente novamente pela página de download.');
    }
  }

  const [estado, setEstado] = useState<'carregando' | 'vinculado' | 'ja-vinculado' | 'erro' | 'sem-token'>('carregando');
  const jaTentou = useRef(false);
  const [conferencia, setConferencia] = useState<'parada' | 'conferindo' | 'pendente'>('parada');

  /* O acesso que o app conhece aqui é sempre de ANTES do vínculo: a raiz só
     monta esta tela depois da primeira resposta. Sem perguntar de novo, quem
     acabou de pagar cairia em /assinar como se não tivesse pago. Por isso
     /assinar nunca é destino automático daqui. */
  const destinoLiberado = destino === '/assinar' ? null : destino;

  async function abrirGrana() {
    if (!session) {
      router.replace('/');
      return;
    }
    if (destinoLiberado) {
      router.replace(destinoLiberado);
      return;
    }
    setConferencia('conferindo');
    await recarregar();
    setConferencia('pendente');
  }

  // Quem já pediu para abrir entra assim que o acesso liberar.
  useEffect(() => {
    if (conferencia !== 'parada' && destinoLiberado) router.replace(destinoLiberado);
  }, [conferencia, destinoLiberado, router]);

  useEffect(() => {
    if (sessaoCarregando || jaTentou.current) return;

    if (!token) {
      setEstado('sem-token');
      return;
    }

    if (!session) {
      // Guarda pra consumir assim que a pessoa logar ou se cadastrar — o
      // vínculo acontece em lib/auth-context.tsx, não aqui.
      jaTentou.current = true;
      void guardarTokenAtivacaoPendente(token);
      setEstado('sem-token');
      return;
    }

    jaTentou.current = true;
    supabase
      .rpc('vincular_assinatura_por_token', { p_token: token })
      .then(({ data, error }) => {
        if (error) {
          setEstado('erro');
        } else {
          setEstado(data ? 'vinculado' : 'ja-vinculado');
          void recarregar();
        }
      });
  }, [session, sessaoCarregando, token, recarregar]);

  const vinculoRespondido = estado === 'vinculado' || estado === 'ja-vinculado';
  /* O link do e-mail da compra não traz token. Quem abre já logado não tem
     conta para criar nem onde entrar: as duas telas estão fechadas com sessão. */
  const logadoSemVinculo = estado === 'sem-token' && !!session;

  return (
    <View style={styles.container}>
      {/* A rolagem não é enfeite: sem ela, `content` tinha `flex: 1` com
          `justifyContent: 'center'`, ou seja, uma caixa da altura exata da
          janela centralizando um formulário mais alto que ela. Medido em
          844×390, o título ficava em `top: -104` e o botão "Criar conta" em
          `top: 424` numa janela de 390, com `scrollHeight` igual a 390 e
          nenhum contêiner rolável: criar conta era impossível em paisagem.
          `flexGrow` no contêiner de conteúdo mantém a centralização quando há
          espaço e libera a rolagem quando não há. */}
      <ScrollView
        style={styles.rolagem}
        contentContainerStyle={styles.rolagemConteudo}
        keyboardShouldPersistTaps="handled"
      >
      <View style={[styles.content, colunaFormulario, { paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl }]}>
        <View style={styles.title}>
          <BrandLogotype width={140} />
        </View>

        {estado === 'carregando' && (
          <>
            <ActivityIndicator color={theme.ink} style={{ marginVertical: spacing.xl }} />
            <Text style={styles.subtitle}>Ativando sua assinatura…</Text>
          </>
        )}

        {(vinculoRespondido || logadoSemVinculo) && (
          <>
            <Text style={styles.eyebrow}>
              {conferencia === 'pendente' ? 'Confirmando a compra' : vinculoRespondido ? 'Tudo certo' : 'Quase lá'}
            </Text>
            <Text style={styles.subtitle} accessibilityLiveRegion="polite">
              {conferencia === 'pendente'
                ? sincronizacao.mensagem ?? (estado === 'vinculado'
                  ? 'Sua assinatura foi vinculada a esta conta, mas o acesso ainda não foi liberado. Pode levar alguns instantes. Antes de pagar de novo, verifique outra vez.'
                  : 'Ainda não encontramos uma assinatura ativa nesta conta. Se você acabou de pagar, a confirmação pode levar alguns instantes. Confira também se a compra foi feita com o e-mail desta conta.')
                : estado === 'vinculado'
                  ? 'Sua assinatura foi vinculada a esta conta.'
                  : estado === 'ja-vinculado'
                    ? 'Esta assinatura já estava vinculada à sua conta.'
                    : 'Você já entrou na sua conta. Vamos conferir sua assinatura e abrir o app.'}
            </Text>
            <AppPressable
              style={({ hovered }) => [styles.primaryBtn, hovered && styles.primaryBtnHover]}
              onPress={() => void abrirGrana()}
              disabled={conferencia === 'conferindo'}
            >
              <Text style={styles.primaryBtnText}>
                {conferencia === 'conferindo' ? 'Verificando…' : conferencia === 'pendente' ? 'Verificar de novo' : 'Ir para o Grana.'}
              </Text>
            </AppPressable>
            {conferencia === 'pendente' && <AppPressable
              style={({ hovered }) => [styles.secondaryBtn, hovered && styles.secondaryBtnHover]}
              onPress={() => router.replace('/assinar')}
            >
              <Text style={styles.secondaryBtnText}>Ver minha assinatura</Text>
            </AppPressable>}
            {vinculoRespondido && !ehCanalPlay() && <AppPressable
              style={({ hovered }) => [styles.secondaryBtn, hovered && styles.secondaryBtnHover]}
              onPress={abrirDownload}
            >
              <Text style={styles.secondaryBtnText}>Baixar o aplicativo</Text>
            </AppPressable>}
            {erroDownload ? <Text style={styles.erroDownload}>{erroDownload}</Text> : null}
          </>
        )}

        {estado === 'erro' && (
          <>
            <Text style={styles.eyebrow}>Não deu certo</Text>
            <Text style={styles.subtitle}>
              Este link de ativação não é válido, ou já pertence a outra conta. Se você acha que isso é um
              engano, fale com a gente.
            </Text>
          </>
        )}

        {estado === 'sem-token' && !session && (
          <>
            <Text style={styles.eyebrow}>Quase lá</Text>
            <Text style={styles.subtitle}>
              {token
                ? 'Entre ou crie sua conta com o e-mail que preferir. Assim que você entrar, sua assinatura é vinculada automaticamente.'
                : 'Entre ou crie sua conta com o mesmo e-mail usado na compra. O acesso libera sozinho, sem precisar de mais nada.'}
            </Text>
            {/* "Criar conta" em destaque, e não "Entrar": quem chega aqui
                veio do e-mail de uma compra que acabou de acontecer, e o caso
                comum é não ter conta ainda. Quem já tem reconhece o "Entrar"
                logo abaixo sem precisar de destaque. */}
            <AppPressable
              style={({ hovered }) => [styles.primaryBtn, hovered && styles.primaryBtnHover]}
              onPress={() => router.push('/sign-up')}
            >
              <Text style={styles.primaryBtnText}>Criar conta</Text>
            </AppPressable>
            <AppPressable
              style={({ hovered }) => [styles.secondaryBtn, hovered && styles.secondaryBtnHover]}
              onPress={() => router.push('/sign-in')}
            >
              <Text style={styles.secondaryBtnText}>Já tenho conta</Text>
            </AppPressable>
          </>
        )}
      </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.paper },
  rolagem: { flex: 1 },
  /* `flexGrow` em vez de `flex`: o conteúdo continua centralizado enquanto
     couber e passa a rolar quando não couber. */
  rolagemConteudo: { flexGrow: 1, justifyContent: 'center' },
  content: { width: '100%', paddingHorizontal: spacing.xl },
  title: { marginBottom: spacing.xl },
  eyebrow: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.light, marginBottom: spacing.xs },
  subtitle: { color: theme.inkSoft, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: lh(type.corpo, 'corpo'), marginBottom: spacing.xl, fontFamily: fonts.light },
  primaryBtn: {
    backgroundColor: theme.ink,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  primaryBtnHover: { opacity: 0.88 },
  primaryBtnText: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  secondaryBtn: { paddingVertical: 14, alignItems: 'center', marginTop: spacing.xs, borderRadius: radius.md },
  secondaryBtnHover: { backgroundColor: theme.paperRaised },
  secondaryBtnText: { color: theme.inkSoft, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.light },
  erroDownload: { color: theme.danger, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), fontFamily: fonts.light, textAlign: 'center', marginTop: spacing.sm },
});
