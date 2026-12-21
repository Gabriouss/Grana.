import { usePrefersReducedTransparency } from '@/lib/motion';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import AppModal from './AppModal';
import ToggleSwitch from './ToggleSwitch';
import Ionicons from '@expo/vector-icons/Ionicons';
import AppPressable from '@/components/AppPressable';
import Sheet from '@/components/Sheet';
import DatePickerModal from '@/components/DatePickerModal';
import { dataEscolhidaNoSeletor } from '@/components/LinhaDataDaCompra';
import CategoryPickerModal from '@/components/CategoryPickerModal';
import { formatDateLabel, formatMoney, formatMoneyInput, parseAmount, todayISO } from '@/lib/format';
import { LIMITS } from '@/lib/limits';
import { vidro, theme, radius, spacing, fonts, type, touchTarget, lh, hitSlopPara, tracking } from '@/lib/theme';
import type { CreditCard, TxType, Wallet } from '@/lib/types';
import { PERGUNTA_CATEGORIA } from '@/lib/heuristics';

/* Sheet de lançamento — um só, usado pela tela de Lançamentos e pela de
   Crédito. Antes eram dois blocos de JSX quase iguais em arquivos separados,
   e a diferença não era intencional: a de Crédito tinha ficado sem os atalhos
   de data, sem o stepper de parcelas e sem edição nenhuma, simplesmente
   porque as melhorias foram aplicadas só de um lado.

   Modo 'carteira'  — saída/entrada, repetir mensalmente.
   Modo 'credito'   — sempre saída, com seletor de qual cartão recebe a compra.

   O estado dos campos vive aqui dentro e é semeado por `inicial` toda vez que
   o sheet abre; quem usa só recebe o resultado em onSalvar. */

export type ValoresLancamento = {
  type: TxType;
  description: string;
  /** Texto já formatado do campo ("1.250,50") — quem salva converte com parseAmount. */
  amount: string;
  category: string;
  color: string;
  occurred_on: string;
  recurring: boolean;
  /** 1 = à vista. */
  installments: number;
  /** Só no modo crédito. */
  card_id: string | null;
  wallet_id: string;
};

export type ModoLancamento = 'carteira' | 'credito' | 'boleto';

const MODOS_PARA_CONFERIR = [
  { modo: 'carteira', rotulo: 'Lançamento' },
  { modo: 'credito', rotulo: 'Crédito' },
  { modo: 'boleto', rotulo: 'Boleto' },
] as const;

type Props = {
  visible: boolean;
  onClose: () => void;
  modo: ModoLancamento | null;
  onEscolherModo?: (modo: ModoLancamento) => void;
  editando: boolean;
  inicial: Omit<ValoresLancamento, 'type'> & { type: TxType | null };
  /** Sugestão que pode chegar depois da abertura do Colar. */
  categoriaSugerida?: { name: string; color: string } | null;
  /** Obrigatório no modo crédito: cartões entre os quais escolher. */
  cartoes?: CreditCard[];
  carteiras: Wallet[];
  salvando: boolean;
  onSalvar: (valores: ValoresLancamento) => void;
  /** Revisão de uma fala (data na voz, 30/09/2026): o seletor não aceita
      data futura, como a foto e o Colar; futura vira hoje. */
  semDataFutura?: boolean;
  /* Extras das origens de captura (janela única, pedido do autor de
     07/10/2026): voz, Colar, foto e QR confirmam NESTA janela, a do manual,
     e o que é só deles entra por cima, no fluxo da folha. Sem estas props a
     janela do manual não muda. */
  /** Revisão de uma fala: a faixa "Ouvi: ..." logo abaixo do título. */
  falaOuvida?: string;
  /** Aviso próprio da origem (foto, QR), antes dos campos. */
  avisoDeOrigem?: ReactNode;
  /** Campos que só a origem tem, entre o valor e a categoria (forma de pagamento da foto). */
  camposExtras?: ReactNode;
  /** Link abaixo do Salvar: "Gravar de novo", "Colar outro texto". */
  acaoSecundaria?: { rotulo: string; onPress: () => void };
  /** De onde veio a data ("lida do texto"); some quando a pessoa escolhe outra. */
  seloDaData?: string | null;
  /** Por que a data não veio preenchida, ou o que falta escolher; some com a escolha. */
  dicaDaData?: string | null;
  /** Foto e QR são sempre compra: sem Saída | Entrada. */
  somenteSaida?: boolean;
  /** Com a descrição vazia, grava este texto em vez de bloquear (voz e Colar
      sempre gravaram "Sem descrição"; o manual continua exigindo). */
  descricaoPadrao?: string;
  /** Com `inicial.wallet_id` vazio, abre sem carteira e o Salvar pede a
      escolha: a fala citou uma carteira que não foi reconhecida. */
  semCarteiraPadrao?: boolean;
  /** Abre com o teclado no valor quando ele chega vazio. */
  focoNoValor?: boolean;
  /** Captura de avisos: escolher categoria sem consultar ou alterar o servidor. */
  categoriasLocais?: { name: string; color: string; is_default?: boolean }[];
  /** Esconde o seletor de carteira quando quem chama decide a carteira por
      outra regra (foto paga no crédito vai para a carteira do cartão;
      decisão do autor de 08/10/2026). A validação continua. */
  ocultarCarteira?: boolean;
};

function ontemISO(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function TransactionSheet({
  visible,
  onClose,
  modo,
  onEscolherModo,
  editando,
  inicial,
  categoriaSugerida,
  cartoes = [],
  carteiras,
  salvando,
  onSalvar,
  semDataFutura = false,
  falaOuvida,
  avisoDeOrigem,
  camposExtras,
  acaoSecundaria,
  seloDaData,
  dicaDaData,
  somenteSaida = false,
  descricaoPadrao,
  semCarteiraPadrao = false,
  focoNoValor = false,
  categoriasLocais,
  ocultarCarteira = false,
}: Props) {
  const selecao = usePrefersReducedTransparency() ? theme.seletorSolido : styles.dateQuickChipActive;
  const [type, setType] = useState<TxType | null>(inicial.type);
  const [desc, setDesc] = useState(inicial.description);
  const [amount, setAmount] = useState(inicial.amount);
  const [category, setCategory] = useState(inicial.category);
  const [catColor, setCatColor] = useState(inicial.color);
  const [categoriaManual, setCategoriaManual] = useState(false);
  const [occurredOn, setOccurredOn] = useState(inicial.occurred_on);
  const [recurring, setRecurring] = useState(inicial.recurring);
  const [installment, setInstallment] = useState(inicial.installments > 1);
  const [installmentCount, setInstallmentCount] = useState(String(Math.max(2, inicial.installments)));
  const [cardId, setCardId] = useState<string | null>(inicial.card_id);
  /* "Total" é um sentinel do seletor de visão, não uma carteira persistível.
     Mesmo que uma tela antiga ou uma integração passe esse valor por engano,
     o sheet só expõe carteiras reais e cai na Principal. */
  const carteirasReais = useMemo(() => carteiras.filter((wallet) => wallet.id !== 'total'), [carteiras]);
  const carteiraInicial = useMemo(() => {
    if (carteirasReais.some((wallet) => wallet.id === inicial.wallet_id)) return inicial.wallet_id;
    if (semCarteiraPadrao && !inicial.wallet_id) return '';
    return carteirasReais.find((wallet) => wallet.is_default)?.id ?? carteirasReais[0]?.id ?? '';
  }, [carteirasReais, inicial.wallet_id, semCarteiraPadrao]);
  const [walletId, setWalletId] = useState(carteiraInicial);
  const [formError, setFormError] = useState<string | null>(null);
  /* O selo e a dica falam da data que a origem propôs; escolhida outra, somem. */
  const [dataEscolhida, setDataEscolhida] = useState(false);

  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [enviouNestaAbertura, setEnviouNestaAbertura] = useState(false);
  const salvavaRef = useRef(false);

  /* Semeia os campos a cada abertura. Sem isto o sheet reabriria com o que
     sobrou da vez anterior — problema real quando ele serve pra criar E pra
     editar: abrir "novo" logo depois de editar traria os dados do editado. */
  useEffect(() => {
    if (!visible) return;
    setType(inicial.type);
    setDesc(inicial.description);
    setAmount(inicial.amount);
    setCategory(inicial.category);
    setCatColor(inicial.color);
    setCategoriaManual(false);
    setOccurredOn(inicial.occurred_on);
    setRecurring(inicial.recurring);
    setInstallment(inicial.installments > 1);
    setInstallmentCount(String(Math.max(2, inicial.installments)));
    setCardId(inicial.card_id);
    setWalletId(carteiraInicial);
    setFormError(null);
    setDataEscolhida(false);
    setEnviouNestaAbertura(false);
    salvavaRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, carteiraInicial]);

  useEffect(() => {
    if (salvando) {
      salvavaRef.current = true;
      setEnviouNestaAbertura(true);
    } else if (salvavaRef.current && visible) {
      salvavaRef.current = false;
      setEnviouNestaAbertura(false);
    }
  }, [salvando, visible]);

  const nomeSugerido = categoriaSugerida === null ? '' : categoriaSugerida?.name;
  const corSugerida = categoriaSugerida?.color ?? '';
  useEffect(() => {
    if (!visible || categoriaManual || nomeSugerido === undefined) return;
    setCategory(nomeSugerido);
    setCatColor(corSugerida);
    setFormError((erro) => nomeSugerido && erro?.startsWith(PERGUNTA_CATEGORIA.titulo) ? null : erro);
  }, [visible, carteiraInicial, categoriaManual, nomeSugerido, corSugerida]);

  const parcelas = Math.max(2, Math.round(Number(installmentCount) || 2));
  const ehCredito = modo === 'credito';
  const ehBoleto = modo === 'boleto';
  const cartoesDaCarteira = ehCredito ? cartoes.filter((card) => card.wallet_id === walletId) : cartoes;

  /* Parcelamento só existe no fluxo de compra no crédito. Pix, débito e boleto
     entram como um único lançamento; editar uma linha também nunca cria série. */
  const podeParcelar = modo === 'credito' && !editando && !recurring && (type === 'out' || !!onEscolherModo);

  const titulo = editando
    ? ehBoleto
      ? 'Editar conta a pagar'
      : 'Editar lançamento'
    : ehBoleto
      ? 'Nova conta a pagar'
      : ehCredito
        ? 'Lançar compra no crédito'
        : type === 'in'
          ? 'Nova entrada'
          : type === 'out' ? 'Nova saída' : 'Conferir lançamento';

  function escolherData(iso: string) {
    setOccurredOn(iso);
    setDataEscolhida(true);
    if (formError) setFormError(null);
  }

  function salvar() {
    const tipoConfirmado = ehCredito || ehBoleto || somenteSaida ? 'out' : type;
    if (!modo || !tipoConfirmado) {
      setFormError(!modo ? 'Escolha o tipo de lançamento.' : 'Escolha se foi uma saída ou uma entrada.');
      return;
    }
    const descricao = desc.trim() || descricaoPadrao?.trim() || '';
    const valor = parseAmount(amount);
    if (!descricao) {
      setFormError(`Informe uma descrição para ${ehBoleto ? 'a conta' : ehCredito ? 'a compra' : 'o lançamento'}.`);
      return;
    }
    if (!valor || valor <= 0) {
      setFormError('Informe um valor maior que zero.');
      return;
    }
    /* A revisão de uma fala com data duvidosa abre sem data (data na voz):
       nada é salvo com uma data que ninguém escolheu. */
    if (!occurredOn) {
      setFormError('Escolha a data');
      return;
    }
    /* Lançamento novo abre sem categoria (nunca uma padrão, decisão do autor
       de 26/09/2026): sem escolha, pergunta e abre a lista. */
    if (!category.trim()) {
      setFormError(`${PERGUNTA_CATEGORIA.titulo} ${PERGUNTA_CATEGORIA.texto}`);
      setCatPickerOpen(true);
      return;
    }
    if (ehCredito && (!cardId || cartoesDaCarteira.length === 0)) {
      setFormError(cartoesDaCarteira.length === 0 ? 'Esta carteira não possui cartão cadastrado.' : 'Escolha em qual cartão esta compra foi feita.');
      return;
    }
    if (!walletId || !carteirasReais.some((wallet) => wallet.id === walletId)) {
      setFormError('Escolha em qual carteira este lançamento deve entrar.');
      return;
    }
    if (salvando) return;
    setFormError(null);
    setEnviouNestaAbertura(true);
    onSalvar({
      type: tipoConfirmado,
      description: descricao,
      amount,
      category,
      color: catColor,
      occurred_on: occurredOn,
      recurring,
      installments: podeParcelar && installment ? parcelas : 1,
      card_id: ehCredito ? cardId : null,
      wallet_id: walletId,
    });
  }

  const yISO = ontemISO();
  const dataCustomizada = !!occurredOn && occurredOn !== todayISO() && occurredOn !== yISO;
  const rotuloDaData = occurredOn ? formatDateLabel(occurredOn) : 'Escolha a data';
  const selo = !dataEscolhida && occurredOn ? seloDaData : null;
  const dica = !dataEscolhida ? dicaDaData : null;
  const confirmadoBreve = !visible && !salvando && enviouNestaAbertura;
  const opacidadeBotao = useRef(Animated?.Value ? new Animated.Value(1) : null).current;
  const chaveBotao = salvando ? 'salvando' : confirmadoBreve ? 'confirmado' : 'pronto';
  useEffect(() => {
    if (!opacidadeBotao || !Animated?.timing) return;
    opacidadeBotao.setValue(0.65);
    const curva = Easing?.bezier ? Easing.bezier(0.23, 1, 0.32, 1) : undefined;
    const anim = Animated.timing(opacidadeBotao, {
      toValue: 1,
      duration: 120,
      ...(curva ? { easing: curva } : null),
      useNativeDriver: true,
    });
    anim.start?.();
    return () => anim.stop?.();
  }, [chaveBotao, opacidadeBotao]);
  const CaixaBotao = Animated?.View ?? View;
  const jaAbriu = useRef(visible);
  if (visible) jaAbriu.current = true;
  if (!jaAbriu.current) return null;

  return (
    <>
      <AppModal visible={visible} transparent onRequestClose={onClose}>
        <Sheet onClose={onClose} centered sheetStyle={styles.centeredSheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{titulo}</Text>
            <AppPressable onPress={onClose} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
              <Ionicons name="close" size={22} color={theme.inkFaint} />
            </AppPressable>
          </View>

          {!!falaOuvida && (
            <View style={styles.ecoVoz}>
              <Ionicons name="mic-outline" size={13} color={theme.inkFaint} />
              <Text style={styles.ecoVozTexto}>Ouvi: "{falaOuvida}"</Text>
            </View>
          )}

          {avisoDeOrigem}

          {onEscolherModo && (
            <View style={styles.typeRow}>
              {MODOS_PARA_CONFERIR.map(({ modo: opcao, rotulo }) => (
                <AppPressable
                  key={opcao}
                  onPress={() => {
                    if (opcao !== modo && (opcao === 'boleto' || ehBoleto)) {
                      setOccurredOn('');
                      setDataEscolhida(true);
                    }
                    setFormError(null);
                    onEscolherModo(opcao);
                  }}
                  style={[styles.typeBtn, styles.modoBtn, modo === opcao && styles.typeBtnOut]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: modo === opcao, disabled: salvando }}
                  disabled={salvando}
                  accessibilityLabel={'Tipo de lançamento: ' + rotulo}
                >
                  <Text style={[styles.typeText, styles.modoTexto, modo === opcao && styles.typeTextOn]}>{rotulo}</Text>
                </AppPressable>
              ))}
            </View>
          )}

          {/* No crédito não existe "entrada": uma fatura só acumula gastos. */}
          {modo === 'carteira' && !somenteSaida && (
            <View style={styles.typeRow}>
              <AppPressable
                onPress={() => setType('out')}
                style={[styles.typeBtn, type === 'out' && styles.typeBtnOut]}
                accessibilityRole="radio"
                accessibilityState={{ selected: type === 'out' }}
                accessibilityLabel="Tipo: saída"
              >
                <Text style={[styles.typeText, type === 'out' && styles.typeTextOn]}>Saída</Text>
              </AppPressable>
              <AppPressable
                onPress={() => setType('in')}
                style={[styles.typeBtn, type === 'in' && styles.typeBtnIn]}
                accessibilityRole="radio"
                accessibilityState={{ selected: type === 'in' }}
                accessibilityLabel="Tipo: entrada"
              >
                <Text style={[styles.typeText, type === 'in' && styles.typeTextOn]}>Entrada</Text>
              </AppPressable>
            </View>
          )}

          {!ocultarCarteira && <View style={{ gap: 4 }}>
            <Text style={styles.inputLabel}>Carteira</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.banksRow}>
              {carteirasReais.map((wallet) => (
                <AppPressable
                  key={wallet.id}
                  style={[styles.bankChip, walletId === wallet.id && { borderColor: wallet.color, backgroundColor: theme.paperSelected }]}
                  onPress={() => {
                    setWalletId(wallet.id);
                    if (formError) setFormError(null);
                    if (ehCredito && cardId && !cartoes.some((card) => card.id === cardId && card.wallet_id === wallet.id)) setCardId(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: walletId === wallet.id }}
                  accessibilityLabel={`Carteira ${wallet.name}`}
                >
                  <View style={[styles.bankDot, { backgroundColor: wallet.color }]} />
                  <Text style={[styles.bankChipText, walletId === wallet.id && { color: theme.ink }]}>{wallet.name}</Text>
                </AppPressable>
              ))}
            </ScrollView>
          </View>}

          <TextInput
            accessibilityLabel={ehBoleto ? 'Descrição da conta a pagar' : ehCredito ? 'Descrição da compra no cartão' : 'Descrição do lançamento'}
            maxLength={LIMITS.description}
            style={styles.descInput}
            placeholder={ehBoleto ? 'Descrição, ex.: Energia' : ehCredito ? 'Descrição, ex.: Supermercado' : 'Descrição'}
            placeholderTextColor={theme.inkFaint}
            value={desc}
            onChangeText={(value) => { setDesc(value); if (formError) setFormError(null); }}
          />

          <View style={styles.amountRow}>
            <Text style={styles.amountPrefix}>R$</Text>
            <TextInput
              accessibilityLabel={ehBoleto ? 'Valor da conta em reais' : ehCredito ? 'Valor da compra em reais' : 'Valor do lançamento em reais'}
              maxLength={LIMITS.amount}
              style={styles.amountInput}
              placeholder="0,00"
              placeholderTextColor={theme.inkFaint}
              keyboardType="number-pad"
              value={amount}
              onChangeText={(t) => { setAmount(formatMoneyInput(t)); if (formError) setFormError(null); }}
              autoFocus={focoNoValor && !inicial.amount}
            />
          </View>

          {ehCredito && cartoesDaCarteira.length > 0 && (
            <View style={{ gap: 4, marginTop: 4 }}>
              <Text style={styles.inputLabel}>Cartão / Banco</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.banksRow}>
                {cartoesDaCarteira.map((c) => (
                  <AppPressable
                    key={c.id}
                    style={[styles.bankChip, cardId === c.id && { borderColor: c.color, backgroundColor: theme.paperSelected }]}
                    onPress={() => { setCardId(c.id); if (formError) setFormError(null); }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: cardId === c.id }}
                    accessibilityLabel={`Cartão ${c.name}`}
                  >
                    <View style={[styles.bankDot, { backgroundColor: c.color }]} />
                    <Text style={[styles.bankChipText, cardId === c.id && { color: theme.ink }]}>{c.name}</Text>
                  </AppPressable>
                ))}
              </ScrollView>
            </View>
          )}

          {camposExtras}

          <AppPressable style={[styles.fieldRow, styles.categoryRow]} onPress={() => setCatPickerOpen(true)} accessibilityRole="button" accessibilityLabel={`Categoria: ${category || 'não escolhida'}`}>
            <Text style={styles.fieldKey}>Categoria</Text>
            {/* O nome recebe TODA a sobra da linha, alinhado à direita, em vez
                de uma caixa do tamanho exato do texto. Com a caixa exata, no
                Android a última letra quebrava para uma segunda linha que a
                altura cortava: "Alimentaçã" com espaço sobrando (S10). O ponto
                de cor vai dentro do mesmo texto para continuar colado ao nome
                e crescer junto com a fonte do sistema. */}
            <View style={styles.categoryValue}>
              {category ? (
                <Text style={[styles.fieldValText, styles.categoryText]}>
                  <Text style={{ color: catColor }}>●</Text>{'\u2002'}{category}
                </Text>
              ) : (
                <Text style={[styles.fieldValText, styles.categoryText, { color: theme.inkFaint }]}>Escolher</Text>
              )}
              <Ionicons name="chevron-forward" size={14} color={theme.inkFaint} />
            </View>
          </AppPressable>

          <View style={{ gap: 6 }}>
            <AppPressable style={styles.fieldRow} onPress={() => setDatePickerOpen(true)} accessibilityRole="button" accessibilityLabel={`${ehBoleto ? 'Vencimento' : ehCredito ? 'Data da compra' : 'Data do lançamento'}: ${rotuloDaData}${selo ? `, ${selo}` : ''}`}>
              <Text style={styles.fieldKey}>{ehBoleto ? 'Vencimento' : ehCredito ? 'Data da compra' : 'Data do lançamento'}</Text>
              <View style={styles.dateFieldVal}>
                {!!selo && <Text style={styles.seloData}>{selo}</Text>}
                <Text style={styles.dateFieldValText}>{rotuloDaData}</Text>
                <Ionicons name="calendar-outline" size={16} color={theme.inkSoft} />
              </View>
            </AppPressable>

            <View style={styles.dateQuickRow}>
              <AppPressable
                style={[styles.dateQuickChip, occurredOn === todayISO() && selecao]}
                onPress={() => escolherData(todayISO())}
                accessibilityRole="radio"
                accessibilityState={{ selected: occurredOn === todayISO() }}
                accessibilityLabel="Data: hoje"
              >
                <Text style={[styles.dateQuickText, occurredOn === todayISO() && styles.dateQuickTextActive]}>Hoje</Text>
              </AppPressable>
              <AppPressable
                style={[styles.dateQuickChip, occurredOn === yISO && selecao]}
                onPress={() => escolherData(yISO)}
                accessibilityRole="radio"
                accessibilityState={{ selected: occurredOn === yISO }}
                accessibilityLabel="Data: ontem"
              >
                <Text style={[styles.dateQuickText, occurredOn === yISO && styles.dateQuickTextActive]}>Ontem</Text>
              </AppPressable>
              <AppPressable
                style={[styles.dateQuickChip, dataCustomizada && selecao]}
                onPress={() => setDatePickerOpen(true)}
                accessibilityRole="radio"
                accessibilityState={{ selected: dataCustomizada }}
                accessibilityLabel="Data: escolher no calendário"
              >
                <Text style={[styles.dateQuickText, dataCustomizada && styles.dateQuickTextActive]}>Calendário</Text>
              </AppPressable>
            </View>
            {!!dica && <Text style={styles.installmentHint}>{dica}</Text>}
          </View>

          {(!installment || (!!onEscolherModo && !ehCredito)) && (
            <View style={styles.fieldRow}>
              <Text style={styles.fieldKey}>{ehCredito ? 'Cobrança recorrente' : 'Repetir mensalmente'}</Text>
              <ToggleSwitch
                value={recurring}
                onToggle={() => setRecurring((p) => !p)}
                label={ehCredito ? 'Cobrança recorrente' : 'Repetir mensalmente'}
              />
            </View>
          )}

          {recurring && (
            <Text style={styles.installmentHint}>
              {ehCredito
                ? 'A cobrança reaparece sozinha na fatura de cada mês, até você desligar isto.'
                : ehBoleto
                  ? 'Ao marcar esta conta como paga, a do mês seguinte é criada sozinha.'
                  : 'Repete todo mês até você desligar a repetição.'}
            </Text>
          )}

          {podeParcelar && (
            <View style={{ gap: 6 }}>
              <View style={styles.fieldRow}>
                <Text style={styles.fieldKey}>Compra parcelada</Text>
                <ToggleSwitch
                  value={installment}
                  onToggle={() => setInstallment((p) => !p)}
                  label="Compra parcelada"
                />
              </View>

              {installment && (
                <View style={styles.installmentRow}>
                  <Text style={styles.fieldKey}>Em quantas vezes</Text>
                  <View style={styles.stepper}>
                    <AppPressable
                      style={styles.stepperBtn}
                      onPress={() => setInstallmentCount((c) => String(Math.max(2, (Number(c) || 2) - 1)))}
                      hitSlop={8}
                      accessibilityLabel="Menos uma parcela"
                    >
                      <Ionicons name="remove" size={16} color={theme.ink} />
                    </AppPressable>
                    <Text style={styles.stepperVal}>{parcelas}x</Text>
                    <AppPressable
                      style={styles.stepperBtn}
                      onPress={() => setInstallmentCount((c) => String(Math.min(60, (Number(c) || 2) + 1)))}
                      hitSlop={8}
                      accessibilityLabel="Mais uma parcela"
                    >
                      <Ionicons name="add" size={16} color={theme.ink} />
                    </AppPressable>
                  </View>
                </View>
              )}

              {installment && !!parseAmount(amount) && (
                <Text style={styles.installmentHint}>
                  {parcelas}x{' de\u00A0'}R${formatMoney(parseAmount(amount) / parcelas)}
                </Text>
              )}
            </View>
          )}

          <AppPressable
            style={({ hovered }) => [styles.saveBtn, hovered && styles.saveBtnHover]}
            onPress={salvar}
            disabled={salvando}
            accessibilityState={{ busy: salvando, disabled: salvando }}
          >
            <CaixaBotao style={opacidadeBotao ? { opacity: opacidadeBotao } : undefined}>
              {salvando ? (
                <View style={styles.savingRow}>
                  <ActivityIndicator size="small" color={theme.paper} />
                  <Text style={styles.saveBtnText}>Salvando…</Text>
                </View>
              ) : confirmadoBreve ? (
                <View style={styles.savingRow} importantForAccessibility="no-hide-descendants" aria-hidden>
                  <Ionicons name="checkmark" size={18} color={theme.paper} />
                  <Text style={styles.saveBtnText}>Confirmado</Text>
                </View>
              ) : (
                <Text style={styles.saveBtnText}>{editando ? 'Salvar alterações' : ehBoleto ? 'Salvar conta' : ehCredito ? 'Salvar compra' : 'Salvar lançamento'}</Text>
              )}
            </CaixaBotao>
          </AppPressable>
          {formError && (
            <Text style={styles.formError} role="alert" accessibilityLiveRegion="assertive">
              {formError}
            </Text>
          )}
          {acaoSecundaria && (
            <AppPressable onPress={acaoSecundaria.onPress} disabled={salvando} style={styles.acaoSecundariaAlvo} accessibilityRole="button" accessibilityLabel={acaoSecundaria.rotulo}>
              <Text style={styles.acaoSecundaria}>{acaoSecundaria.rotulo}</Text>
            </AppPressable>
          )}
        </Sheet>
      </AppModal>

      <DatePickerModal
        visible={datePickerOpen}
        currentISO={occurredOn || todayISO()}
        title={ehBoleto ? 'Vencimento' : ehCredito ? 'Data da compra' : 'Data do lançamento'}
        onSelectDate={(iso) => escolherData(semDataFutura ? dataEscolhidaNoSeletor(iso, todayISO()) : iso)}
        onClose={() => setDatePickerOpen(false)}
      />

      <CategoryPickerModal
        visible={catPickerOpen}
        categoriasLocais={categoriasLocais}
        tipo={somenteSaida ? 'out' : (type ?? undefined)}
        currentCategory={category}
        onSelectCategory={({ name, color }) => {
          setCategoriaManual(true);
          setCategory(name);
          setCatColor(color);
          if (formError) setFormError(null);
        }}
        onClose={() => setCatPickerOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  centeredSheet: { width: '100%', maxWidth: 520, borderRadius: radius.xl },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { color: theme.ink, fontSize: type.titulo, letterSpacing: tracking.titulo, fontFamily: fonts.regular },
  ecoVoz: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: theme.paper,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: theme.rule,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
  },
  ecoVozTexto: { flex: 1, color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, lineHeight: lh(type.nota, 'corpo'), fontFamily: fonts.light },
  seloData: { color: theme.accent2, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.regular },
  acaoSecundaria: { color: theme.inkFaint, fontSize: type.acaoSecundaria, letterSpacing: tracking.rotulo, textAlign: 'center', paddingVertical: 4, fontFamily: fonts.light },
  acaoSecundariaAlvo: { minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  typeRow: { flexDirection: 'row', gap: spacing.xs },
  typeBtn: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: radius.sm, backgroundColor: theme.paper },
  modoBtn: { minHeight: touchTarget, justifyContent: 'center' },
  modoTexto: { textAlign: 'center' },
  typeBtnOut: { backgroundColor: theme.saidaFundo, borderWidth: 1, borderColor: theme.saidaBorda },
  typeBtnIn: { backgroundColor: theme.entradaFundo, borderWidth: 1, borderColor: theme.entradaBorda },
  typeText: { color: theme.inkFaint, fontSize: type.nota, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  typeTextOn: { color: theme.ink },
  descInput: {
    borderBottomWidth: 1,
    borderBottomColor: theme.rule,
    color: theme.ink,
    fontSize: type.corpo, letterSpacing: tracking.corpo,
    paddingVertical: 8,
    fontFamily: fonts.regular,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: theme.ruleStrong,
    paddingBottom: 10,
  },
  amountPrefix: { color: theme.inkFaint, fontSize: type.destaque, letterSpacing: tracking.titulo, fontFamily: fonts.light },
  amountInput: { color: theme.ink, fontSize: type.valor, letterSpacing: tracking.destaque, flex: 1, fontFamily: fonts.regular, fontVariant: ['tabular-nums'] },
  inputLabel: { fontFamily: fonts.regular, fontSize: type.legenda, letterSpacing: tracking.pequeno, color: theme.inkFaint, marginTop: spacing.xs },
  banksRow: { flexDirection: 'row', gap: 6, paddingVertical: 4 },
  bankChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: theme.paper,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  bankChipText: { fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, color: theme.inkSoft },
  bankDot: { width: 8, height: 8, borderRadius: 4 },
  /* A categoria é escolhida pelo usuário e pode ser mais longa que o rótulo
     fixo "Categoria" — sem `flexWrap`/`flexShrink` os dois coincidiam na
     mesma linha e colidiam em telas estreitas. */
  fieldRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    rowGap: 2,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.rule,
  },
  categoryRow: { flexWrap: 'nowrap', gap: spacing.md },
  categoryValue: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  categoryText: { flexGrow: 1, textAlign: 'right' },
  fieldKey: { color: theme.inkFaint, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  fieldVal: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  fieldValText: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular, flexShrink: 1 },
  dateFieldVal: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  dateFieldValText: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  dateQuickRow: { flexDirection: 'row', gap: 6, marginTop: 2 },
  dateQuickChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: theme.paper,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  dateQuickChipActive: { ...theme.seletorAtivo, borderTopColor: vidro.especular },
  dateQuickText: { color: theme.seletorInativo, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  dateQuickTextActive: { color: theme.ink },
  installmentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: touchTarget / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.paperRaised,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  stepperVal: { color: theme.ink, fontSize: type.apoio, letterSpacing: tracking.rotulo, minWidth: 26, textAlign: 'center', fontFamily: fonts.regular },
  installmentHint: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda), marginTop: 2, fontFamily: fonts.light, fontVariant: ['tabular-nums'] },
  formError: { color: theme.danger, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.regular, marginTop: spacing.xs },
  saveBtn: {
    backgroundColor: theme.ink,
    borderRadius: radius.md,
    minHeight: 50,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  saveBtnHover: { opacity: 0.88 },
  saveBtnText: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  savingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
});
