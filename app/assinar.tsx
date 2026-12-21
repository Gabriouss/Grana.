import SuperficieVidro from '@/components/SuperficieVidro';
import { useEffect, useState } from 'react';
import * as Linking from 'expo-linking';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import SafeAreaView from '@/components/SafeAreaViewComFaixa';
import { useEntitlement } from '@/lib/entitlement-context';
import { useSession } from '@/lib/auth-context';
import { Alert } from '@/lib/alerta';
import BaixarMeusDadosBotao from '@/components/BaixarMeusDadosBotao';
import ExcluirContaSheet from '@/components/ExcluirContaSheet';
import { checkoutComEmail } from '@/lib/checkout';
import { destinoCompra, destinoGerenciamento, destinoSuporte } from '@/lib/checkout-assinatura';
import { calcularAvisoAssinatura, textoBloqueioAssinatura } from '@/lib/aviso-assinatura';
import { obterResumoDadosGuardados, type ResumoDadosGuardados } from '@/lib/resumo-dados-guardados';
import { fonts, radius, spacing, theme, tracking, type } from '@/lib/theme';
import { useFlags } from '@/lib/feature-flags';
import { ehCanalPlay } from '@/lib/canal';

/* Nomes sem provedor no meio, porque o provedor mudou uma vez e pode mudar de
   novo. A queda para os nomes da Kiwify saiu em 22/10/2026: a variável nova
   está na Vercel e no EAS desde 10/09, e a antiga só servia para mandar a
   compra a um checkout morto se a nova sumisse. */
/* Plano anual. Só aparece quando há URL configurada: sem ela, a tela volta a
   ser exatamente o que era, com o mensal sozinho, em vez de mostrar um botão
   que leva a lugar nenhum. */
const anualConfigurado = process.env.EXPO_PUBLIC_CHECKOUT_URL_ANUAL;
const destinoAnual = anualConfigurado?.startsWith('https://') ? anualConfigurado : null;

/* Preços que a pessoa realmente paga no checkout, já com a taxa de serviço da
   Cakto embutida — a oferta é cadastrada por R$ 0,99 a menos, de cada lado,
   justamente para o total bater com o que se anuncia aqui.

   O texto NÃO anuncia valor de parcela. A Cakto cobra o juro-base dela do
   COMPRADOR (23,94% em 12x, lido de `fees_retrieve` em 11/09/2026), e a
   Public API só permite acrescentar juro por cima desse, nunca removê-lo.
   Dividir o preço por 12 aqui produziria um número que o checkout não pratica,
   que foi exatamente o defeito corrigido em 11/09/2026. */
const PRECO_MENSAL = 9.9;
const PRECO_ANUAL = 97.9;
const reais = (v: number) => `R$${v.toFixed(2).replace('.', ',')}`;
const economiaAnual = reais(PRECO_MENSAL * 12 - PRECO_ANUAL);

export default function AssinarScreen() {
  const { ligado } = useFlags();
  const canalPlay = ehCanalPlay();
  const { estado, sincronizacao, recarregar } = useEntitlement();
  const { signOut, session } = useSession();

  /* O e-mail da conta vai junto para o checkout, e aparece na tela.

     A compra é ligada à conta PELO E-MAIL, no webhook. Quem digita outro no
     checkout — coisa comum, porque o navegador preenche o endereço pessoal
     sozinho — paga e continua no paywall (achado C5). Preencher resolve o caso
     comum; dizer qual é resolve o resto, porque o campo continua editável. */
  const emailDaConta = session?.user?.email ?? null;
  const linkDoMensal = checkoutComEmail(destinoCompra, emailDaConta);
  const linkDoAnual = destinoAnual ? checkoutComEmail(destinoAnual, emailDaConta) : null;
  const [verificando, setVerificando] = useState(false);
  const [excluirAberto, setExcluirAberto] = useState(false);
  const [saindo, setSaindo] = useState(false);

  function confirmarSaida() {
    Alert.alert('Sair da conta', 'Você vai precisar entrar de novo para usar o Grana.', [
      { text: 'Continuar aqui', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: () => {
          setSaindo(true);
          void signOut().finally(() => setSaindo(false));
        },
      },
    ]);
  }
  const cobrancaPendente = estado?.status === 'past_due';
  const aviso = calcularAvisoAssinatura(estado);
  const explicacao = textoBloqueioAssinatura(aviso);
  const userId = session?.user.id ?? null;
  const [resumo, setResumo] = useState<{ userId: string; dados: ResumoDadosGuardados } | null>(null);
  const [consultandoResumo, setConsultandoResumo] = useState(false);
  const dadosGuardados = resumo?.userId === userId ? resumo.dados : null;
  useEffect(() => {
    let atual = true;
    setResumo(null);
    if (!userId || !aviso.tipoBloqueio) { setConsultandoResumo(false); return; }
    setConsultandoResumo(true);
    void obterResumoDadosGuardados().then(dados => {
      if (atual) { setResumo(dados ? { userId, dados } : null); setConsultandoResumo(false); }
    });
    return () => { atual = false; };
  }, [userId, aviso.tipoBloqueio]);
  const avisoEmail = emailDaConta && ligado('assinatura_checkout') ? (
    <Text style={styles.avisoEmail}>
      A compra é liberada pelo e-mail da conta. Já vai preenchido com {emailDaConta}.
      Se mudar, o acesso não libera sozinho.
    </Text>
  ) : null;


  async function verificar() {
    setVerificando(true);
    try {
      await recarregar();
    } finally {
      setVerificando(false);
    }
  }

  /* A tela precisa ROLAR: ela é a única aberta para quem está no paywall, e
     agora carrega também as saídas da conta (sair, baixar os dados, excluir).
     Numa tela pequena, sem rolagem, o que passasse da altura ficaria
     inalcançável — e justamente o que não pode ficar inalcançável é a saída. */
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <ScrollView contentContainerStyle={styles.rolagem} keyboardShouldPersistTaps="handled">
      <SuperficieVidro semPadding variante="cartao" style={styles.card}>
        <Text style={styles.eyebrow}>{explicacao ? 'SUA ASSINATURA' : 'GRANA. COMPLETO'}</Text>
        <Text style={styles.title} accessibilityRole="header">{explicacao?.titulo ?? 'Seu controle financeiro continua.'}</Text>
        <Text style={styles.body}>
          {explicacao?.corpo ?? 'A assinatura libera lançamentos, contas, cartões, metas e o Granabô, seu assistente dentro do app.'}
        </Text>
        {explicacao && consultandoResumo ? <ActivityIndicator color={theme.inkSoft} accessibilityLabel="Consultando seus dados guardados" /> : null}
        {explicacao && dadosGuardados ? (
          <View style={styles.resumo} accessibilityLiveRegion="polite">
            <Text style={styles.resumoTitulo}>Guardados na sua conta</Text>
            <View style={styles.resumoItens}>
              {([
                ['lancamentos', 'lançamento', 'lançamentos'], ['contas', 'conta', 'contas'],
                ['cartoes', 'cartão', 'cartões'], ['metas', 'meta', 'metas'],
              ] as const).map(([campo, singular, plural]) => (
                <View key={campo} style={styles.resumoItem}>
                  <Text style={styles.resumoNumero}>{dadosGuardados[campo].toLocaleString('pt-BR')}</Text>
                  <Text style={styles.resumoRotulo}>{dadosGuardados[campo] === 1 ? singular : plural}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
        {sincronizacao.mensagem && (
          <Text style={styles.notice} accessibilityLiveRegion="polite">
            {sincronizacao.mensagem}
          </Text>
        )}
        {/* Desabilitado, não escondido: sumir com o botão de compra numa tela
            de assinatura deixaria a pessoa sem entender o que fazer ali. O
            rótulo passa a dizer o motivo — dinheiro entra por este caminho, e
            mandar alguém para um checkout instável é pior que fazê-lo esperar. */}
        {canalPlay ? (
          /* Canal Play: sem checkout externo e sem preço até a assinatura pela
             Google Play entrar (Fase 3). Só informa, no mesmo cartão. */
          <View style={styles.billingHelp} accessibilityLiveRegion="polite">
            <Text style={styles.billingHelpText}>
              A assinatura pela Google Play chega em breve. Enquanto isso, você pode sair, pedir seus dados ou excluir a conta logo abaixo.
            </Text>
          </View>
        ) : cobrancaPendente ? (
          destinoGerenciamento ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => { if (destinoGerenciamento) void Linking.openURL(destinoGerenciamento); }}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            >
              <Text style={styles.primaryText}>Atualizar cobrança</Text>
            </Pressable>
          ) : (
            <View style={styles.billingHelp}>
              <Text style={styles.billingHelpText}>
                Abra o e-mail da compra para atualizar a cobrança. Se não encontrar o link, fale com o suporte.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => Linking.openURL(destinoSuporte)}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Falar com o suporte</Text>
              </Pressable>
            </View>
          )
        ) : explicacao ? (
          <View style={styles.planos}>
            <Pressable accessibilityRole="button" disabled={!ligado('assinatura_checkout')}
              accessibilityState={{ disabled: !ligado('assinatura_checkout') }}
              onPress={() => Linking.openURL(linkDoMensal)}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed, !ligado('assinatura_checkout') && { opacity: 0.5 }]}>
              <Text style={styles.primaryText}>{ligado('assinatura_checkout') ? 'Renovar assinatura' : 'Pagamento indisponível no momento'}</Text>
            </Pressable>
            {avisoEmail}
          </View>
        ) : (
          <View style={styles.planos}>
            {/* O anual é o foco: card com moldura de destaque, valor grande e o
                equivalente mensal logo abaixo, que é o argumento — ele fica
                MENOR que a mensalidade avulsa. O mensal continua ali, em botão
                discreto, porque esconder a opção mais barata de entrada faria
                quem não pode pagar o ano sair da tela sem assinar nada. */}
            {linkDoAnual && ligado('assinatura_checkout') ? (
              <SuperficieVidro semPadding variante="heroi" raio={radius.lg} style={styles.destaque}>
                <Text style={styles.selo}>MAIS VANTAJOSO</Text>
                <View style={styles.destaqueLinha}>
                  <Text style={styles.destaqueValor}>{reais(PRECO_ANUAL)}</Text>
                  <Text style={styles.destaquePeriodo}>/ano</Text>
                </View>
                <Text style={styles.destaqueApoio}>
                  À vista no cartão ou no Pix, você economiza {economiaAnual} no ano. Em até 12x
                  com juros.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Assinar o plano anual por ${reais(PRECO_ANUAL)} ao ano`}
                  onPress={() => Linking.openURL(linkDoAnual)}
                  style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryText}>Assinar o plano anual</Text>
                </Pressable>
              </SuperficieVidro>
            ) : null}

            <Pressable
              accessibilityRole="button"
              disabled={!ligado('assinatura_checkout')}
              accessibilityState={{ disabled: !ligado('assinatura_checkout') }}
              onPress={() => Linking.openURL(linkDoMensal)}
              style={({ pressed }) => [
                destinoAnual && ligado('assinatura_checkout') ? styles.secondary : styles.primary,
                pressed && styles.pressed,
                !ligado('assinatura_checkout') && { opacity: 0.5 },
              ]}
            >
              <Text
                style={
                  destinoAnual && ligado('assinatura_checkout') ? styles.secondaryText : styles.primaryText
                }
              >
                {!ligado('assinatura_checkout')
                  ? 'Pagamento indisponível no momento'
                  : destinoAnual
                    ? `Prefiro mensal, ${reais(PRECO_MENSAL)} por mês`
                    : 'Assinar o Grana.'}
              </Text>
            </Pressable>

            {/* O campo continua editável do outro lado, então preencher não
                basta: quem troca o e-mail paga e continua aqui. Dizer qual é o
                e-mail custa uma linha e evita um suporte. */}
            {avisoEmail}
          </View>
        )}
        {canalPlay ? null : <Pressable
          accessibilityRole="button"
          onPress={verificar}
          disabled={verificando}
          style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
        >
          {verificando ? (
            <ActivityIndicator color={theme.ink} />
          ) : (
            <Text style={styles.secondaryText}>Já paguei, verificar acesso</Text>
          )}
        </Pressable>}
      </SuperficieVidro>

      {/* As saídas da conta, fora do cartão de venda e em peso menor: o botão
          de assinar continua sendo a coisa mais visível da tela.

          Elas existem aqui por decisão do autor em 23/09/2026 ("precisamos
          estar totalmente em conformidade com a LGPD para evitar multas") e
          porque a Política de Privacidade já prometia, na letra, excluir a
          conta "a qualquer momento, pelo próprio app" e "acessar os dados que
          temos sobre você" — promessas que esta tela quebrava, por ser a única
          aberta quando o acesso está bloqueado. */}
      <View style={styles.saidas}>
        <Text style={styles.saidasTitulo}>Sua conta continua sua</Text>
        <Text style={styles.saidasTexto}>
          Mesmo sem assinatura ativa, você pode sair, solicitar seus dados ou
          excluir a conta.
        </Text>

        <Pressable
          accessibilityRole="button"
          onPress={confirmarSaida}
          disabled={saindo}
          accessibilityState={{ busy: saindo, disabled: saindo }}
          style={({ pressed }) => [styles.saidaBotao, pressed && styles.pressed]}
        >
          {saindo ? (
            <ActivityIndicator color={theme.inkSoft} size="small" accessibilityLabel="Saindo da conta" />
          ) : (
            <Text style={styles.saidaTexto}>Sair da conta</Text>
          )}
        </Pressable>

        <BaixarMeusDadosBotao acessoBloqueado={estado?.allowed === false} />

        <Pressable
          accessibilityRole="button"
          onPress={() => setExcluirAberto(true)}
          style={({ pressed }) => [styles.saidaBotao, pressed && styles.pressed]}
        >
          <Text style={styles.saidaPerigo}>Excluir conta e dados</Text>
        </Pressable>
      </View>

      <ExcluirContaSheet visible={excluirAberto} onClose={() => setExcluirAberto(false)} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  resumo: { gap: spacing.sm },
  resumoTitulo: { color: theme.inkSoft, fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, textAlign: 'center' },
  resumoItens: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  resumoItem: { width: '44%', flexGrow: 1, alignItems: 'center', gap: spacing.xs },
  resumoNumero: { color: theme.ink, fontFamily: fonts.regular, fontSize: type.titulo, letterSpacing: tracking.titulo, lineHeight: 28 },
  resumoRotulo: { color: theme.inkSoft, fontFamily: fonts.light, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: 20 },
  avisoEmail: {
    color: theme.inkFaint,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: 19,
    textAlign: 'center',
    fontFamily: fonts.light,
  },
  container: { flex: 1, backgroundColor: theme.paper },
  /* `flexGrow` com `justifyContent` centraliza enquanto cabe, e passa a rolar
     quando não cabe — centralizar num `View` fixo cortava o excedente. */
  rolagem: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl },
  saidas: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: theme.rule,
  },
  saidasTitulo: { color: theme.inkSoft, fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: 22 },
  saidasTexto: { color: theme.inkFaint, fontFamily: fonts.light, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: 21, marginBottom: spacing.xs },
  saidaBotao: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: theme.rule,
    backgroundColor: theme.paperRaised,
  },
  saidaTexto: { color: theme.inkSoft, fontFamily: fonts.light, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: 24 },
  saidaPerigo: { color: theme.danger, fontFamily: fonts.light, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: 24 },
  card: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    gap: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: theme.ruleStrong,
    backgroundColor: theme.paperRaised,
    padding: spacing.xxl,
  },
  eyebrow: {
    color: theme.accent2,
    fontFamily: fonts.regular,
    fontSize: type.legenda,
    lineHeight: 16,
    letterSpacing: tracking.pequeno,
    textAlign: 'center',
  },
  title: {
    color: theme.ink,
    fontFamily: fonts.regular,
    fontSize: type.valor, letterSpacing: tracking.destaque,
    lineHeight: 35,
    textAlign: 'center',
  },
  body: {
    color: theme.inkSoft,
    fontFamily: fonts.light,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: 24,
    textAlign: 'center',
  },
  notice: {
    color: theme.danger,
    fontFamily: fonts.regular,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: 20,
    textAlign: 'center',
  },
  billingHelp: {
    gap: spacing.sm,
  },
  billingHelpText: {
    color: theme.inkSoft,
    fontFamily: fonts.light,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: 20,
    textAlign: 'center',
  },
  primary: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: theme.accent2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  primaryText: {
    textAlign: 'center',
    color: theme.paper,
    fontFamily: fonts.regular,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    lineHeight: 22,
  },
  secondary: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: theme.ruleStrong,
    paddingHorizontal: spacing.xl,
  },
  secondaryText: {
    color: theme.ink,
    fontFamily: fonts.regular,
    fontSize: type.apoio, letterSpacing: tracking.rotulo,
    lineHeight: 20,
  },
  planos: { gap: spacing.md },
  /* O vidro de destaque já desenha o contorno do plano anual. */
  destaque: {
    gap: spacing.sm,
    padding: spacing.md,
  },
  selo: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: theme.hover,
    color: theme.accent2,
    fontFamily: fonts.regular,
    fontSize: type.legenda,
    lineHeight: 15,
    letterSpacing: tracking.pequeno,
  },
  // `baseline` para o "/ano" assentar na base do número, não no meio dele.
  destaqueLinha: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing.xs },
  destaqueValor: { color: theme.ink, fontFamily: fonts.light, fontSize: type.valor, letterSpacing: tracking.destaque, lineHeight: 36 },
  destaquePeriodo: { color: theme.inkSoft, fontFamily: fonts.light, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: 20 },
  destaqueApoio: { color: theme.inkSoft, fontFamily: fonts.light, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: 20 },
  pressed: { opacity: 0.72 },
});
