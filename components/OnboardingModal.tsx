import FadeIn from '@/components/FadeIn';
import ProgressoAnimado from '@/components/ProgressoAnimado';
import IconeGrana from '@/components/IconeGrana';
import SuperficieVidro from '@/components/SuperficieVidro';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
/* `expo-image` no lugar do `Image` do React Native — mesma razão do avatar da
   Início e do Perfil: URL remota decodificada em tamanho cheio, sem cache. */
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from '@/lib/alerta';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, touchTarget, lh, tracking } from '@/lib/theme';
import * as Clipboard from 'expo-clipboard';
import { formatMoney, parseAmount, formatMoneyInput } from '@/lib/format';
import { upsertBudgetsBatch } from '@/lib/data';

import { carregarPerfil, removerFoto, salvarFoto, salvarNome, LIMITE_NOME } from '@/lib/profile';
import { useDemo } from '@/lib/demo-context';
import { useModalAccessibility } from '@/lib/modal-accessibility';
import { useReducedMotion } from '@/lib/motion';
import { LIMITS } from '@/lib/limits';
import {
  calcularArquetipo,
  calcularOrcamento,
  metaPoupanca,
  salvarDiagnostico,
  type Ambicao,
  type Foco,
  type NivelOrganizacao,
  type Respostas,
  type UsoCartao,
} from '@/lib/diagnostico';
import { useWebLarga } from '@/lib/breakpoints';
import { layoutDoPreset, salvarLayoutHome, salvarModeloWeb, type HomePreset } from '@/lib/home-layout';
import { ModelosInicio } from './HomeCustomizerModal';
import { semViuva } from '@/lib/sem-viuva';
import AppPressable from './AppPressable';
import AppModal, { InsetsDoModal } from './AppModal';
import { useKeyboardHeight } from './Sheet';
import { useFlags } from '@/lib/feature-flags';

/**
 * Diagnóstico financeiro em 5 etapas: consciência, foco, cartão, renda +
 * ambição, e o laudo com o arquétipo calculado. A classificação e o cálculo
 * do orçamento vivem em lib/diagnostico.ts — este arquivo só coleta as
 * respostas e apresenta o resultado.
 */

const OPCOES_ORGANIZACAO: { key: NivelOrganizacao; label: string; desc: string }[] = [
  { key: 'feeling', label: 'No improviso', desc: 'Não anoto quase nada e costumo levar susto no fim do mês.' },
  { key: 'tentativas', label: 'Tentativas frustradas', desc: 'Já tentei planilhas ou bloquinhos, mas acabo abandonando.' },
  { key: 'buscando-metodo', label: 'Em busca de método', desc: 'Anoto o básico, mas sinto que falta clareza e previsibilidade.' },
  { key: 'estruturado', label: 'Consciente e estruturado', desc: 'Já tenho controle das contas e quero praticidade e análises melhores.' },
  { key: 'renda-variavel', label: 'Autônomo com renda variável', desc: 'Minha renda oscila todo mês e preciso de segurança e previsibilidade.' },
];

const OPCOES_FOCO: { key: Foco; label: string; desc: string }[] = [
  { key: 'fatura', label: 'Dominar a fatura do cartão', desc: 'Controlar compras parceladas e parar de pagar juros.' },
  { key: 'sobrar', label: 'Fazer o dinheiro sobrar todo mês', desc: 'Descobrir para onde o dinheiro está indo e estancar vazamentos.' },
  { key: 'reserva', label: 'Construir uma reserva ou meta', desc: 'Guardar com consistência para um objetivo claro ou emergência.' },
  { key: 'agilidade', label: 'Registro ágil sem esforço', desc: 'Lançar rápido (via comprovante Pix/CSV) e ter visão mensal limpa.' },
];

const OPCOES_CARTAO: { key: UsoCartao; label: string; desc: string }[] = [
  { key: 'no-limite', label: 'Alerta de limite', desc: 'Uso como extensão de renda e o limite vive no limite.' },
  { key: 'parcelado', label: 'Muitas parcelas acumuladas', desc: 'Compro parcelado com frequência e a fatura vem pesada.' },
  { key: 'controlado', label: 'Controlado / Por conveniência', desc: 'Concentro gastos no cartão pelos pontos, mas pago o total em dia.' },
  { key: 'quase-nao-uso', label: 'Quase não uso cartão', desc: 'Prefiro pagar no Pix ou débito na hora.' },
];

const OPCOES_AMBICAO: { key: Ambicao; label: string; desc: string }[] = [
  { key: 'gradual', label: '5% a 10%', desc: 'Passos graduais e realistas.' },
  { key: 'equilibrio', label: '15% a 25%', desc: 'Equilíbrio clássico 50/30/20.' },
  { key: 'acelerada', label: '30% ou mais', desc: 'Poupança acelerada.' },
  { key: 'equilibrar-primeiro', label: 'Só equilibrar as contas', desc: 'Zero a zero saudável, por enquanto.' },
];


/* A apresentação (nome + foto) é o passo 0, e não o 1, por uma razão prática:
   todos os `step === N` do diagnóstico já estavam escritos e renumerar sete
   blocos à mão é convite pra errar um. O rótulo mostrado à pessoa é
   `step + 1`, então ela lê "1 de 7" normalmente. */
const TOTAL_ETAPAS = 6;
const PRIMEIRA_ETAPA = 0;

function SeletorCard({
  label,
  desc,
  selecionado,
  onPress,
}: {
  label: string;
  desc: string;
  selecionado: boolean;
  onPress: () => void;
}) {
  return (
    <AppPressable
      onPress={onPress}
      style={({ hovered }) => [
        styles.optionCard,
        selecionado && styles.optionCardSelected,
        hovered && !selecionado && styles.optionCardHover,
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.optionLabel}>{label}</Text>
        <Text style={styles.optionDesc}>{desc}</Text>
      </View>
      {selecionado && <IconeGrana nome="pago" tamanho={20} cor={theme.accent2} />}
    </AppPressable>
  );
}

export default function OnboardingModal({
  visible,
  onClose,
  onFinished,
  initial,
  modo = 'primeiro-acesso',
}: {
  visible: boolean;
  onClose: () => void;
  onFinished: () => void;
  /** 'diagnostico' abre só as quatro perguntas do diagnóstico, sem a
      apresentação (nome e foto) e sem a escolha do painel inicial. É o que o
      "Refazer diagnóstico" do Perfil usa, por decisão do autor em 19/09/2026:
      "Refazer diagnóstico deve abrir apenas o diagnóstico". Antes reabria o
      primeiro acesso inteiro, desde "bem-vindo ao Grana.". */
  modo?: 'primeiro-acesso' | 'diagnostico';
  /** Respostas de um diagnóstico já salvo, para pré-preencher ao refazer — sem isso, reabrir o
      questionário sempre voltava em branco e não dava pra simplesmente corrigir a renda. */
  initial?: Respostas;
}) {
  const { ligado } = useFlags();
  const modalRef = useRef<View>(null);
  const reduzirMovimento = useReducedMotion();
  useModalAccessibility(modalRef, visible, onClose);
  const { isDemoMode } = useDemo();
  const keyboardHeight = useKeyboardHeight();
  /* O <Modal> desenha por baixo da barra de status no modo edge-to-edge — sem
     este recuo a barra de progresso fica em cima do relógio e da bateria.
     O recuo vem de `InsetsDoModal`, que mede a janela do próprio modal. */

  const soDiagnostico = modo === 'diagnostico';
  /* No modo diagnóstico as etapas visíveis são as perguntas 1 a 4; a
     numeração mostrada à pessoa recomeça em 1 e o total passa a 4. */
  const primeiraEtapa = soDiagnostico ? 1 : PRIMEIRA_ETAPA;
  const ultimaPergunta = soDiagnostico ? 4 : 5;
  const totalEtapas = soDiagnostico ? ultimaPergunta - primeiraEtapa + 1 : TOTAL_ETAPAS;
  const rotuloEtapa = (s: number) => `${s - primeiraEtapa + 1} de ${totalEtapas}`;

  const [step, setStep] = useState(primeiraEtapa);
  const [organizacao, setOrganizacao] = useState<NivelOrganizacao | null>(null);
  const [foco, setFoco] = useState<Foco | null>(null);
  const [cartao, setCartao] = useState<UsoCartao | null>(null);
  const [renda, setRenda] = useState('');
  const [ambicao, setAmbicao] = useState<Ambicao | null>(null);
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const webLarga = useWebLarga();
  const [presetHome, setPresetHome] = useState<HomePreset>('completo');
  /* A pessoa ENCOSTOU na pergunta do painel nesta passagem?
     Ao REFAZER o diagnóstico, a resposta manda: sem isso, percorrer o
     questionário de novo (para corrigir a renda, por exemplo) jogava fora a
     Início que a pessoa tinha arrumado à mão em "Personalizar Início", sem
     aviso nenhum — a pergunta vem pré-marcada em "Completo", e quem só
     avança leva o preset junto (achado U4 da varredura de 17/09/2026). No
     primeiro diagnóstico não há o que preservar, e o preset continua valendo
     como ponto de partida. */
  const [presetTocado, setPresetTocado] = useState(false);
  /* Só diagnóstico nunca toca no painel: a pergunta do painel nem aparece. */
  const podeGravarLayout = !soDiagnostico && (!initial || presetTocado);

  /* Apresentação: nome e foto. O nome é salvo ao AVANÇAR, não a cada tecla —
     cada `salvarNome` é uma ida ao Supabase Auth, e salvar por caractere
     digitado transformaria um campo de texto numa enxurrada de requisições. A
     foto é diferente: sobe na hora, porque o retorno visual É a confirmação
     de que deu certo. */
  const [nome, setNome] = useState('');
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [enviandoFoto, setEnviandoFoto] = useState(false);

  const [salvandoDiagnostico, setSalvandoDiagnostico] = useState(false);
  const [diagnosticoSalvo, setDiagnosticoSalvo] = useState(false);
  const [aplicandoOrcamento, setAplicandoOrcamento] = useState(false);
  const [orcamentoAplicado, setOrcamentoAplicado] = useState(false);

  /* O <Modal> continua montado quando visible=false, então o valor inicial do
     useState só é lido uma vez — sem isto, um diagnóstico salvo depois da
     primeira montagem nunca aparecia ao reabrir "Refazer diagnóstico". */
  useEffect(() => {
    if (!visible) return;
    setStep(primeiraEtapa);
    setOrganizacao(initial?.organizacao ?? null);
    setFoco(initial?.foco ?? null);
    setCartao(initial?.cartao ?? null);
    /* Com centavos, como todo campo de valor: `String(50)` mostrava "R$ 50". */
    setRenda(initial && initial.rendaMensal > 0 ? formatMoney(initial.rendaMensal) : '');
    setAmbicao(initial?.ambicao ?? null);
    setPresetHome('completo');
    setPresetTocado(false);
    setSalvandoDiagnostico(false);
    setDiagnosticoSalvo(false);
    setAplicandoOrcamento(false);
    setOrcamentoAplicado(false);
    /* Quem já tem nome ou foto (refazendo o diagnóstico, ou voltando depois
       de ter preenchido no Perfil) encontra os campos preenchidos em vez de
       uma tela em branco pedindo tudo de novo. */
    carregarPerfil()
      .then((p) => {
        setNome(p?.nome ?? '');
        setFotoUrl(p?.fotoUrl ?? null);
      })
      .catch(() => {
        setNome('');
        setFotoUrl(null);
      });
  }, [visible, initial, primeiraEtapa]);

  function resetState() {
    setStep(primeiraEtapa);
    setOrganizacao(null);
    setFoco(null);
    setCartao(null);
    setRenda('');
    setAmbicao(null);
    setPresetHome('completo');
    setPresetTocado(false);
    setSalvandoDiagnostico(false);
    setDiagnosticoSalvo(false);
    setAplicandoOrcamento(false);
    setOrcamentoAplicado(false);
  }

  const respostas: Respostas | null = useMemo(() => {
    if (!organizacao || !foco || !cartao || !ambicao) return null;
    return { organizacao, foco, cartao, rendaMensal: parseAmount(renda), ambicao };
  }, [organizacao, foco, cartao, renda, ambicao]);

  const arquetipo = respostas ? calcularArquetipo(respostas) : null;
  const orcamento = respostas && arquetipo ? calcularOrcamento(respostas, arquetipo) : null;
  const { rotulo: rotuloMeta } = respostas ? metaPoupanca(respostas.ambicao) : { rotulo: '' };

  useEffect(() => {
    if (step !== 7 || !respostas || !arquetipo || diagnosticoSalvo || salvandoDiagnostico) return;
    setSalvandoDiagnostico(true);
    salvarDiagnostico(respostas, arquetipo).finally(() => {
      setSalvandoDiagnostico(false);
      setDiagnosticoSalvo(true);
    });
  }, [step, respostas, arquetipo, diagnosticoSalvo, salvandoDiagnostico]);

  function avisar(msg: string) {
    Alert.alert('Quase lá', msg);
  }

  function finalizar(r: Respostas) {
    setOrganizacao(r.organizacao);
    setFoco(r.foco);
    setCartao(r.cartao);
    setAmbicao(r.ambicao);
    setDiagnosticoSalvo(false);
    setStep(7);
  }

  async function handleNext() {
    if (step === PRIMEIRA_ETAPA) {
      /* Nome em branco não impede de seguir: é opcional, e transformar a
         primeira tela do app numa barreira obrigatória é o jeito mais rápido
         de perder alguém que só quer ver o que o app faz. */
      void salvarIdentidade();
      setStep(1);
    } else if (step === 1) {
      if (!organizacao) return avisar('Escolha a opção que mais parece com você hoje.');
      setStep(2);
    } else if (step === 2) {
      if (!foco) return avisar('Escolha seu foco principal agora.');
      setStep(3);
    } else if (step === 3) {
      if (!cartao) return avisar('Escolha a opção sobre seu uso de cartão.');
      setStep(4);
    } else if (step === 4) {
      if (!ambicao) return avisar('Escolha sua meta de economia mensal.');
      if (soDiagnostico) {
        finalizar({ organizacao: organizacao!, foco: foco!, cartao: cartao!, rendaMensal: parseAmount(renda), ambicao });
        return;
      }
      setStep(5);
    } else if (step === 5) {
      if (salvandoModelo) return;
      if (podeGravarLayout && !isDemoMode) {
        setSalvandoModelo(true);
        try {
          await (webLarga ? salvarModeloWeb(presetHome) : salvarLayoutHome(layoutDoPreset(presetHome)));
        } catch {
          avisar(semViuva('Não foi possível salvar o modelo. Toque em Ver meu diagnóstico para tentar de novo.'));
          return;
        } finally {
          setSalvandoModelo(false);
        }
      }
      /* Ia para o passo 6, que perguntava "Quer lançar gastos direto pelo
         WhatsApp?". O passo saiu inteiro em 11/09/2026: o canal está banido na
         Meta, e oferecê-lo na CRIAÇÃO DA CONTA é a primeira coisa que alguém
         novo lê sobre o produto. O diagnóstico fecha aqui. */
      finalizar({
        organizacao: organizacao!,
        foco: foco!,
        cartao: cartao!,
        rendaMensal: parseAmount(renda),
        ambicao: ambicao!,
      });
    } else {
      onFinished();
      resetState();
      onClose();
    }
  }

  function handleBack() {
    /* Do resultado volta para a última pergunta. `step - 1` levava ao passo
       6, que não existe desde que a pergunta do WhatsApp saiu: tela vazia. */
    if (step === 7) setStep(ultimaPergunta);
    else if (step > primeiraEtapa) setStep(step - 1);
  }

  function handleSkip() {
    // "Pular por agora" precisa sair de verdade, não só pular pro passo 6
    // com respostas padrão — isso ainda deixava o diagnóstico em aberto, e
    // se a pessoa fechasse o app dali (achando que já tinha pulado) o
    // onboarding nunca era marcado como visto e voltava a abrir no próximo
    // login. resetState() + onClose() fecham igual ao X do cabeçalho, que
    // já marca como visto em app/(app)/index.tsx.
    /* O nome já digitado não se perde por pular o diagnóstico: são coisas
       separadas, e quem escreveu o nome deixou claro que quer ser chamado
       assim. */
    if (!soDiagnostico) void salvarIdentidade();
    resetState();
    onClose();
  }

  async function handleAplicarOrcamento() {
    if (!orcamento || isDemoMode) return;
    setAplicandoOrcamento(true);
    try {
      await upsertBudgetsBatch(orcamento.linhas.map((l) => ({ category: l.category, amount: l.amount, color: l.color })));
      setOrcamentoAplicado(true);
    } catch (e: any) {
      Alert.alert('Erro ao aplicar orçamento', e.message);
    } finally {
      setAplicandoOrcamento(false);
    }
  }

  async function escolherFoto() {
    if (isDemoMode) return;
    /* Sem requestMediaLibraryPermissionsAsync antes: no SDK 57 o próprio
       launchImageLibraryAsync pede a permissão quando necessário, e pedir
       duas vezes gera um diálogo a mais sem motivo. */
    const escolha = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      // Quadrado, porque o avatar é redondo — deixar recortar evita cortar a
      // cabeça de uma foto em retrato.
      aspect: [1, 1],
      quality: 1,
    });
    if (escolha.canceled || !escolha.assets?.[0]) return;

    setEnviandoFoto(true);
    const { ok, url, error } = await salvarFoto(escolha.assets[0].uri);
    setEnviandoFoto(false);
    if (!ok) {
      Alert.alert('Não foi possível enviar a foto', error ?? 'Tente novamente.');
      return;
    }
    setFotoUrl(url ?? null);
  }

  async function tirarFoto() {
    setEnviandoFoto(true);
    await removerFoto();
    setEnviandoFoto(false);
    setFotoUrl(null);
  }

  /* Chamado ao sair da apresentação. Falhar aqui não pode travar o
     diagnóstico: nome é conveniência, e barrar a pessoa na primeira tela por
     causa de uma rede instável é o pior lugar possível pra ter um erro. */
  async function salvarIdentidade() {
    const limpo = nome.trim();
    if (!limpo || isDemoMode) return;
    try {
      await salvarNome(limpo);
    } catch {
      /* segue o fluxo — dá pra ajustar depois no Perfil */
    }
  }

  const rendaValida = parseAmount(renda) > 0;
  /* +1 porque a apresentação é o passo 0: sem isso a primeira tela abriria
     com a barra de progresso inteiramente vazia, como se nada tivesse
     começado ainda. */
  const progresso = Math.min(step - primeiraEtapa + 1, totalEtapas);

  return (
    <AppModal visible={visible} animationType={reduzirMovimento ? 'none' : 'slide'} transparent={false} onRequestClose={onClose}>
      {/* Tela cheia: o campo de renda ficaria atrás do teclado, já que no
          modo edge-to-edge a janela não encolhe sozinha. */}
      <InsetsDoModal>{(insets) => (
      <View
        ref={modalRef}
        accessibilityViewIsModal
        role="dialog"
        focusable
        style={[
          styles.container,
          { paddingTop: insets.top + spacing.md, paddingBottom: Math.max(insets.bottom, spacing.lg) + keyboardHeight },
        ]}
      >
        <View style={styles.header}>
          {step > 1 ? (
            <AppPressable disabled={salvandoModelo} onPress={handleBack} hitSlop={10} style={styles.backBtn} accessibilityLabel="Voltar para a etapa anterior">
              <IconeGrana nome="voltar" tamanho={20} cor={theme.inkFaint} />
            </AppPressable>
          ) : (
            <View style={styles.backBtn} />
          )}
          <View style={styles.progressBar}>
            {Array.from({ length: totalEtapas }).map((_, i) => (
              <View key={i} style={styles.progressSegment}>
                <ProgressoAnimado fracao={i < progresso ? 1 : 0} cor={theme.ink} />
              </View>
            ))}
          </View>
          <View style={styles.backBtn} />
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeIn key={step}>
          {step === PRIMEIRA_ETAPA && (
            <View style={styles.stepContent}>
              <Text style={styles.eyebrow}>{rotuloEtapa(0)} · bem-vindo ao Grana.</Text>
              <Text style={styles.question}>Como você quer ser chamado?</Text>
              <Text style={styles.hint}>
                É o nome que aparece na saudação da tela inicial. A foto é opcional: sem ela fica
                a sua inicial.
              </Text>

              <View style={styles.identidade}>
                {/* Foto e nome na mesma linha: são a mesma decisão ("quem sou
                    eu aqui"), e separar em dois passos transformaria trinta
                    segundos de configuração em duas telas de formulário. */}
                <AppPressable
                  onPress={escolherFoto}
                  disabled={enviandoFoto || isDemoMode}
                  style={({ hovered }) => [styles.avatar, hovered && styles.avatarHover]}
                  accessibilityRole="button"
                  accessibilityLabel={fotoUrl ? 'Trocar a foto de perfil' : 'Escolher uma foto de perfil'}
                >
                  {enviandoFoto ? (
                    <ActivityIndicator color={theme.ink} />
                  ) : fotoUrl ? (
                    <Image
                      source={{ uri: fotoUrl }}
                      style={styles.avatarImg}
                      contentFit="cover"
                      cachePolicy="disk"
                      accessibilityLabel="Prévia da foto de perfil"
                    />
                  ) : (
                    <Text style={styles.avatarInicial}>
                      {nome.trim() ? nome.trim().charAt(0).toUpperCase() : '?'}
                    </Text>
                  )}
                  <View style={styles.avatarBadge}>
                    <IconeGrana nome="camera" tamanho={13} cor={theme.paper} />
                  </View>
                </AppPressable>

                <View style={{ flex: 1, gap: 6 }}>
                  <TextInput
                    accessibilityLabel="Seu nome ou apelido"
                    style={styles.nomeCampo}
                    placeholder="Seu nome ou apelido"
                    placeholderTextColor={theme.inkFaint}
                    value={nome}
                    onChangeText={setNome}
                    maxLength={LIMITE_NOME}
                    autoCapitalize="words"
                    autoCorrect={false}
                    returnKeyType="done"
                  />
                  {fotoUrl ? (
                    <AppPressable onPress={tirarFoto} hitSlop={6}>
                      <Text style={styles.removerFotoTexto}>Remover foto</Text>
                    </AppPressable>
                  ) : (
                    <Text style={styles.identidadeAjuda}>Toque no círculo para escolher uma foto.</Text>
                  )}
                </View>
              </View>

              {isDemoMode && (
                <Text style={styles.hint}>
                  Indisponível no modo de exemplo. Desative "Dados de exemplo" no Perfil.
                </Text>
              )}
            </View>
          )}

          {step === 1 && (
            <View style={styles.stepContent}>
              <Text style={styles.eyebrow}>{rotuloEtapa(1)}</Text>
              <Text style={styles.question}>Como você cuida do seu dinheiro hoje?</Text>
              <View style={styles.optionsList}>
                {OPCOES_ORGANIZACAO.map((o) => (
                  <SeletorCard
                    key={o.key}
                    label={o.label}
                    desc={o.desc}
                    selecionado={organizacao === o.key}
                    onPress={() => setOrganizacao(o.key)}
                  />
                ))}
              </View>
            </View>
          )}

          {step === 2 && (
            <View style={styles.stepContent}>
              <Text style={styles.eyebrow}>{rotuloEtapa(2)}</Text>
              <Text style={styles.question}>Qual o seu foco principal no Grana agora?</Text>
              <View style={styles.optionsList}>
                {OPCOES_FOCO.map((o) => (
                  <SeletorCard
                    key={o.key}
                    label={o.label}
                    desc={o.desc}
                    selecionado={foco === o.key}
                    onPress={() => setFoco(o.key)}
                  />
                ))}
              </View>
            </View>
          )}

          {step === 3 && (
            <View style={styles.stepContent}>
              <Text style={styles.eyebrow}>{rotuloEtapa(3)}</Text>
              <Text style={styles.question}>Como é o seu uso de cartão de crédito?</Text>
              <View style={styles.optionsList}>
                {OPCOES_CARTAO.map((o) => (
                  <SeletorCard
                    key={o.key}
                    label={o.label}
                    desc={o.desc}
                    selecionado={cartao === o.key}
                    onPress={() => setCartao(o.key)}
                  />
                ))}
              </View>
            </View>
          )}

          {step === 4 && (
            <View style={styles.stepContent}>
              <Text style={styles.eyebrow}>{rotuloEtapa(4)}</Text>
              <Text style={styles.question}>Qual sua renda mensal aproximada?</Text>
              <View style={styles.incomeRow}>
                <Text style={styles.incomePrefix}>R$</Text>
                <TextInput
                  accessibilityLabel="Renda mensal aproximada em reais"
                  maxLength={LIMITS.amount}
                  style={styles.incomeInput}
                  placeholder="0,00"
                  placeholderTextColor={theme.inkFaint}
                  keyboardType="number-pad"
                  value={renda}
                  onChangeText={(t) => setRenda(formatMoneyInput(t))}
                />
              </View>
              <Text style={styles.hint}>
                Usamos isso só para calcular o orçamento sugerido por categoria. Dá para deixar em
                branco e ajustar tudo depois.
              </Text>

              <Text style={[styles.question, { fontSize: type.titulo, letterSpacing: tracking.titulo, marginTop: spacing.lg }]}>
                Quanto você quer conseguir guardar por mês?
              </Text>
              <View style={styles.optionsList}>
                {OPCOES_AMBICAO.map((o) => (
                  <SeletorCard
                    key={o.key}
                    label={o.label}
                    desc={o.desc}
                    selecionado={ambicao === o.key}
                    onPress={() => setAmbicao(o.key)}
                  />
                ))}
              </View>
            </View>
          )}

          {step === 5 && (
            <View style={styles.stepContent}>
              <Text style={styles.eyebrow}>{rotuloEtapa(5)} · personalização</Text>
              <Text style={styles.question}>{semViuva('Como você prefere ver a tela inicial?')}</Text>
              <Text style={styles.hint}>{semViuva('Você pode trocar de modelo quando quiser.')}</Text>
              <ModelosInicio escolha={presetHome} salvando={salvandoModelo} selecionar={key => {
                setPresetHome(key);
                setPresetTocado(true);
              }} />
            </View>
          )}

          {step === 7 && arquetipo && orcamento && respostas && (
            <View style={styles.stepContent}>
              <Text style={styles.eyebrow}>Seu diagnóstico</Text>

              <SuperficieVidro interno semPadding variante="cartao" style={styles.laudoCard}>
                <Text style={styles.laudoEmoji}>{arquetipo.emoji}</Text>
                <Text style={styles.laudoNome}>{arquetipo.nome}</Text>
                <Text style={styles.laudoRetrato}>{arquetipo.retrato}</Text>
              </SuperficieVidro>

              <Text style={styles.secaoTitulo}>Missão</Text>
              <Text style={styles.laudoMissao}>{arquetipo.missao}</Text>

              <Text style={styles.secaoTitulo}>Plano de ação</Text>
              <View style={{ gap: 10 }}>
                {arquetipo.plano.map((passo, i) => (
                  <View key={i} style={styles.planoItem}>
                    <View style={styles.planoNumero}>
                      <Text style={styles.planoNumeroTexto}>{i + 1}</Text>
                    </View>
                    <Text style={styles.planoTexto}>{passo}</Text>
                  </View>
                ))}
              </View>

              <Text style={styles.secaoTitulo}>Orçamento sugerido</Text>
              {respostas.rendaMensal > 0 ? (
                <SuperficieVidro interno semPadding variante="cartao" style={styles.orcamentoBox}>
                  <View style={styles.orcamentoRow}>
                    <View style={styles.orcamentoRotulo}>
                      <View style={[styles.dot, { backgroundColor: theme.accent2 }]} />
                      <Text style={styles.orcamentoNome}>Poupança ({rotuloMeta})</Text>
                    </View>
                    <Text style={[styles.orcamentoValor, styles.tabular]}>
                      R${formatMoney(orcamento.poupancaMensal)}
                    </Text>
                  </View>
                  {orcamento.linhas.map((l) => (
                    <View key={l.category} style={styles.orcamentoRow}>
                      <View style={styles.orcamentoRotulo}>
                        <View style={[styles.dot, { backgroundColor: l.color }]} />
                        <Text style={styles.orcamentoNome}>{l.category}</Text>
                      </View>
                      <Text style={[styles.orcamentoValor, styles.tabular]}>R${formatMoney(l.amount)}</Text>
                    </View>
                  ))}
                  <View style={[styles.orcamentoRow, styles.orcamentoTotal]}>
                    <Text style={styles.orcamentoNomeTotal}>Total do mês</Text>
                    <Text style={[styles.orcamentoValorTotal, styles.tabular]}>
                      R${formatMoney(orcamento.despesaTotal + orcamento.poupancaMensal)}
                    </Text>
                  </View>
                </SuperficieVidro>
              ) : (
                <AppPressable onPress={() => setStep(4)} hitSlop={4}>
                  <Text style={[styles.hint, styles.hintLink]}>
                    Informe sua renda para ver os valores calculados por categoria. Toque aqui para adicionar.
                  </Text>
                </AppPressable>
              )}

              <AppPressable
                style={({ hovered }) => [
                  styles.applyBtn,
                  (orcamentoAplicado || isDemoMode || !rendaValida) && styles.applyBtnDisabled,
                  hovered && rendaValida && !orcamentoAplicado && !isDemoMode && styles.applyBtnHover,
                ]}
                onPress={handleAplicarOrcamento}
                disabled={orcamentoAplicado || isDemoMode || !rendaValida || aplicandoOrcamento}
              >
                {aplicandoOrcamento ? (
                  <ActivityIndicator color={theme.ink} />
                ) : (
                  <>
                    <Ionicons
                      name={orcamentoAplicado ? 'checkmark-circle' : 'download-outline'}
                      size={16}
                      color={orcamentoAplicado ? theme.accent2 : theme.ink}
                    />
                    <Text style={styles.applyBtnText}>
                      {isDemoMode
                        ? 'Indisponível no modo de exemplo'
                        : orcamentoAplicado
                        ? 'Orçamento aplicado'
                        : rendaValida
                        ? 'Aplicar orçamento sugerido'
                        : 'Informe a renda para aplicar'}
                    </Text>
                  </>
                )}
              </AppPressable>
            </View>
          )}
          </FadeIn>
        </ScrollView>

        {/* Footer */}
        <View style={styles.footer}>
          <AppPressable
            style={({ hovered }) => [styles.primaryBtn, hovered && styles.primaryBtnHover]}
            disabled={salvandoModelo}
            onPress={handleNext}
          >
            <Text style={styles.primaryBtnText}>
              {step === ultimaPergunta
                ? 'Ver meu diagnóstico'
                : step === 7
                ? soDiagnostico ? 'Concluir' : 'Começar a usar o Grana'
                : 'Continuar'}
            </Text>
          </AppPressable>
          {step <= 6 && (
            <AppPressable disabled={salvandoModelo} onPress={handleSkip} style={styles.skipBtn}>
              <Text style={styles.skipBtnText}>{soDiagnostico ? 'Cancelar' : 'Pular por agora'}</Text>
            </AppPressable>
          )}
        </View>
      </View>
      )}</InsetsDoModal>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.paper, paddingHorizontal: spacing.xl, paddingTop: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg },
  backBtn: { width: touchTarget, height: touchTarget, alignItems: 'flex-start', justifyContent: 'center' },
  progressBar: { flex: 1, flexDirection: 'row', gap: 6 },
  progressSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: theme.rule },
  scrollContent: { flexGrow: 1, paddingBottom: spacing.md },
  stepContent: { gap: 12 },
  eyebrow: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  question: { color: theme.ink, fontSize: type.cabecalho, letterSpacing: tracking.titulo, fontFamily: fonts.light, lineHeight: lh(type.cabecalho, 'titulo'), marginBottom: spacing.sm },
  optionsList: { gap: 10 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: theme.paperRaised,
    borderWidth: 1.5,
    borderColor: theme.rule,
  },
  optionCardSelected: { borderColor: theme.accent2, backgroundColor: theme.paperRaised },
  optionCardHover: { borderColor: theme.ruleStrong },
  optionLabel: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  optionDesc: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'corpo'), marginTop: 2, fontFamily: fonts.light },
  /* Antes era só um traço embaixo (sem borda nem fundo), e ficava fácil de
     confundir com um rótulo estático em vez de campo editável — foi
     reportado como "não tem caixa de texto pra digitar". Agora tem a mesma
     linguagem visual dos outros inputs do app: caixa com fundo, borda e
     cantos arredondados, para não deixar dúvida de que é tocável. */
  incomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: theme.rule,
    borderRadius: radius.md,
    backgroundColor: theme.paperRaised,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
  },
  incomePrefix: { color: theme.inkFaint, fontSize: type.destaque, letterSpacing: tracking.titulo, fontFamily: fonts.light },
  incomeInput: { color: theme.ink, fontSize: type.marca, letterSpacing: tracking.destaque, flex: 1, fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  hint: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'corpo'), marginTop: 8, fontFamily: fonts.light },
  hintLink: { color: theme.accent2, textDecorationLine: 'underline' },

  laudoCard: {
    backgroundColor: theme.paperRaised,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: theme.rule,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 6,
  },
  laudoEmoji: { fontSize: type.valor, letterSpacing: tracking.destaque, fontFamily: fonts.regular },
  laudoNome: { color: theme.ink, fontSize: type.destaque, letterSpacing: tracking.titulo, fontFamily: fonts.light, textAlign: 'center' },
  laudoRetrato: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo'), textAlign: 'center', marginTop: 4, fontFamily: fonts.light },

  secaoTitulo: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, marginTop: spacing.md, fontFamily: fonts.light },
  laudoMissao: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, lineHeight: lh(type.corpo, 'corpo'), fontFamily: fonts.regular },

  planoItem: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  planoNumero: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: theme.accentDeep,
    alignItems: 'center', justifyContent: 'center',
    marginTop: 1,
  },
  planoNumeroTexto: { color: theme.accent2, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.regular },
  planoTexto: { flex: 1, color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: lh(type.apoio, 'corpo'), fontFamily: fonts.light },

  identidade: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 999,
    backgroundColor: theme.paperRaised,
    borderWidth: 1,
    borderColor: theme.rule,
    alignItems: 'center',
    justifyContent: 'center',
    // O selo da câmera passa da borda de propósito; sem isto ele é recortado.
    overflow: 'visible',
  },
  avatarHover: { borderColor: theme.ruleStrong },
  avatarImg: { width: '100%', height: '100%', borderRadius: 999 },
  avatarInicial: { color: theme.inkFaint, fontSize: type.valor, letterSpacing: tracking.destaque, fontFamily: fonts.light },
  avatarBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 999,
    backgroundColor: theme.ink,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.paper,
  },
  nomeCampo: {
    borderWidth: 1.5,
    borderColor: theme.rule,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    color: theme.ink,
    backgroundColor: theme.paper,
    fontFamily: fonts.regular,
  },
  identidadeAjuda: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  removerFotoTexto: { color: theme.inkSoft, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  orcamentoBox: { backgroundColor: theme.paperRaised, borderRadius: radius.md, borderWidth: 1, borderColor: theme.rule, padding: spacing.md, gap: 2 },
  /* "Poupança (equilibrar as contas primeiro)" é o texto mais longo que
     `metaPoupanca` devolve — combinado com o valor em R$ ao lado, colidia
     sem `flexWrap`/`flexShrink` do mesmo jeito que os cards já corrigidos
     em contas.tsx e desafios.tsx. */
  orcamentoRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', rowGap: 2, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.rule },
  orcamentoRotulo: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  orcamentoNome: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular, flexShrink: 1 },
  orcamentoValor: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  orcamentoTotal: { borderBottomWidth: 0, paddingTop: 10 },
  orcamentoNomeTotal: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  orcamentoValorTotal: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  tabular: { fontVariant: ['tabular-nums'] },

  applyBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: theme.paperRaised,
    borderWidth: 1.5, borderColor: theme.accent2,
    borderRadius: radius.md,
    paddingVertical: 14,
    marginTop: spacing.sm,
  },
  applyBtnHover: { backgroundColor: theme.accentDeep },
  applyBtnDisabled: { borderColor: theme.rule, opacity: 0.7 },
  applyBtnText: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },

  footer: { gap: 10, paddingTop: spacing.md },
  primaryBtn: { backgroundColor: theme.ink, borderRadius: radius.md, paddingVertical: 15, alignItems: 'center' },
  primaryBtnHover: { opacity: 0.88 },
  primaryBtnText: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  skipBtn: { minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  skipBtnText: { color: theme.inkSoft, fontSize: type.acaoSecundaria, letterSpacing: tracking.rotulo, textAlign: 'center', paddingVertical: 6, fontFamily: fonts.regular },
});
