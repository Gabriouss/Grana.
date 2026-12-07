import type { OrigemCofrinho } from '@/lib/cofrinho-origem';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View, Platform } from 'react-native';
import AppModal from './AppModal';
import { Alert } from '@/lib/alerta';
import { ESPACO_ALCA } from './WidgetGrid';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, fonts, type, touchTarget, menta, hitSlopPara } from '@/lib/theme';
import { formatMoney, formatDateLabel, parseAmount, todayISO, formatMoneyInput } from '@/lib/format';
import { semViuva } from '@/lib/sem-viuva';
import { LIMITS } from '@/lib/limits';
import { PALETTE_30 } from '@/lib/theme';
import type { Goal } from '@/lib/types';
import AppPressable from './AppPressable';
import BotaoOpcoesItem from './BotaoOpcoesItem';
import ColorGridPicker from './ColorGridPicker';
import DatePickerModal from './DatePickerModal';
import GoalDepositModal from './GoalDepositModal';
import ItemActionSheet from './ItemActionSheet';
import PrivacyValue from './PrivacyValue';
import { usePrivacy } from '@/lib/privacy-context';
import Sheet from './Sheet';
import { useFlags } from '@/lib/feature-flags';
import { corVisivel } from '@/lib/cor-visivel';

const ICONES: string[] = ['flag', 'airplane', 'car-sport', 'home', 'gift', 'shield-checkmark', 'school', 'heart'];

/* O nome do ícone é a única informação que cada bolinha do seletor carrega —
   um leitor de tela anunciando "car-sport" (o id do Ionicons) não ajuda. */
const NOME_ICONE: Record<string, string> = {
  flag: 'Meta',
  airplane: 'Viagem',
  'car-sport': 'Carro',
  home: 'Casa',
  gift: 'Presente',
  'shield-checkmark': 'Reserva de emergência',
  school: 'Estudos',
  heart: 'Saúde',
};

export type NovaMeta = { title: string; target_amount: number; color: string; icon: string; deadline: string | null };

export default function GoalsCarousel({
  goals,
  lifetimeXp,
  abrirDepositoGoalId,
  onAbrirDepositoConcluido,
  onCreateGoal,
  onUpdateGoal,
  onDeposit,
  onDeleteGoal,
  emCard = false,
}: {
  goals: Goal[];
  lifetimeXp: number;
  abrirDepositoGoalId?: string | null;
  onAbrirDepositoConcluido?: () => void;
  onCreateGoal: (input: NovaMeta) => Promise<void>;
  onUpdateGoal: (goal: Goal, input: NovaMeta) => Promise<void>;
  onDeposit: (goal: Goal, delta: number, origem: OrigemCofrinho) => Promise<void>;
  onDeleteGoal: (goal: Goal) => Promise<void>;
  /** Web larga: o carrossel mora dentro do card padrão da Início. O rótulo
      vira o de card, e os cofrinhos descem para o fundo da tela (`paper`)
      para não sumirem sobre um card da mesma cor. */
  emCard?: boolean;
}) {
  const { ligado } = useFlags();
  const { hidden } = usePrivacy();
  const concluidas = goals.filter(g => Number(g.current_amount) >= Number(g.target_amount)).length;

  const scrollRef = useRef<ScrollView>(null);
  const scrollX = useRef(0);
  const [larguraTrilho, setLarguraTrilho] = useState(0);
  const [larguraConteudo, setLarguraConteudo] = useState(0);
  const temOverflow = !emCard || (larguraTrilho > 0 && larguraConteudo > larguraTrilho + 2);
  function scrollByCards(dir: 1 | -1) {
    const larguraCard = emCard ? CARD_WIDTH_COMPACTO : CARD_WIDTH;
    const delta = (larguraCard + spacing.sm) * 2 * dir;
    scrollRef.current?.scrollTo({ x: Math.max(0, scrollX.current + delta), animated: true });
  }

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [color, setColor] = useState(PALETTE_30[0]);
  const [icon, setIcon] = useState(ICONES[0]);
  const [deadline, setDeadline] = useState<string | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [actionTarget, setActionTarget] = useState<Goal | null>(null);
  const [actionOpen, setActionOpen] = useState(false);

  const [depositTarget, setDepositTarget] = useState<Goal | null>(null);
  const [depositing, setDepositing] = useState(false);

  /* Deep link do widget: abre o MESMO modal usado pelo card do cofrinho. Se
     a meta foi removida desde o snapshot, apenas consome o pedido e deixa a
     pessoa na lista atual — nunca movimenta outro cofrinho por aproximação. */
  useEffect(() => {
    if (!abrirDepositoGoalId) return;
    const alvo = goals.find((goal) => goal.id === abrirDepositoGoalId);
    if (alvo) setDepositTarget(alvo);
    onAbrirDepositoConcluido?.();
  }, [abrirDepositoGoalId, goals, onAbrirDepositoConcluido]);

  function resetCreateForm() {
    setTitle('');
    setTargetAmount('');
    setColor(PALETTE_30[0]);
    setIcon(ICONES[0]);
    setDeadline(null);
    setEditingGoal(null);
    setFormError(null);
  }

  function abrirEdicao(goal: Goal) {
    setEditingGoal(goal);
    setTitle(goal.title);
    setTargetAmount(formatMoneyInput(String(Math.round(Number(goal.target_amount) * 100))));
    setColor(goal.color);
    setIcon(goal.icon);
    setDeadline(goal.deadline ?? null);
    setCreateOpen(true);
  }

  function abrirAcoes(goal: Goal) {
    setActionTarget(goal);
    setActionOpen(true);
  }

  async function handleCreate() {
    const parsed = parseAmount(targetAmount);
    if (!title.trim()) {
      setFormError('Dê um nome para a meta.');
      return;
    }
    if (!parsed || parsed <= 0) {
      setFormError('Informe um valor alvo válido.');
      return;
    }
    setCreating(true);
    try {
      const entrada = { title: title.trim(), target_amount: parsed, color, icon, deadline };
      if (editingGoal) await onUpdateGoal(editingGoal, entrada);
      else await onCreateGoal(entrada);
      resetCreateForm();
      setCreateOpen(false);
    } catch (e: any) {
      Alert.alert('Erro ao criar meta', e.message);
    } finally {
      setCreating(false);
    }
  }

  async function handleDeposit(delta: number, origem: OrigemCofrinho) {
    if (!depositTarget) return;
    setDepositing(true);
    try {
      await onDeposit(depositTarget, delta, origem);
      setDepositTarget(null);
    } catch (e: any) {
      Alert.alert('Erro ao movimentar cofrinho', e.message);
    } finally {
      setDepositing(false);
    }
  }

  function confirmDelete(goal: Goal) {
    Alert.alert('Excluir meta', `Remover "${goal.title}"? O valor guardado não volta sozinho para o saldo.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          onDeleteGoal(goal).catch((e: any) => Alert.alert('Erro ao excluir', e.message));
        },
      },
    ]);
  }

  /* Cofrinhos desligado esconde o carrossel inteiro da Início. O dinheiro
     guardado continua no banco e volta a aparecer quando religar — o
     interruptor esconde a entrada, nunca apaga dado. */
  if (!ligado('cofrinhos')) return null;

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.headRow}>
        <Text style={emCard ? styles.cardLabel : styles.sectionLabel}>Cofrinhos & metas</Text>
        <View style={styles.levelActions}>
          <View style={styles.levelPill}>
            <Ionicons name="checkmark-circle-outline" size={13} color={theme.accent2} />
            <Text style={styles.levelPillText} numberOfLines={1}>
              {semViuva(`${concluidas} ${concluidas === 1 ? 'meta concluída' : 'metas concluídas'}`)}
            </Text>
          </View>
          {/* No toque (nativo e touch na web) arrastar a fileira já funciona
              sozinho — é o padrão de ScrollView. No mouse da web não existe
              gesto de "arrastar" nenhum, e um scrollbar do sistema por baixo
              da fileira ficava fora da identidade visual do app (relatado
              pelo autor) e sobrepunha as caixinhas. Duas setinhas, no mesmo
              estilo do MonthSelector, dão a mesma pista sem nenhuma das
              duas encrencas — só aparecem na web, onde o toque não existe. */}
          {Platform.OS === 'web' && temOverflow && (
            <View style={{ flexDirection: 'row', gap: 2 }}>
              <AppPressable
                style={({ hovered }) => [styles.carouselArrow, emCard && styles.carouselArrowCompacta, hovered && styles.carouselArrowHover]}
                onPress={() => scrollByCards(-1)}
                hitSlop={emCard ? 6 : 8}
                accessibilityRole="button"
                accessibilityLabel="Cofrinhos anteriores"
              >
                <Ionicons name="chevron-back" size={16} color={theme.inkSoft} />
              </AppPressable>
              <AppPressable
                style={({ hovered }) => [styles.carouselArrow, emCard && styles.carouselArrowCompacta, hovered && styles.carouselArrowHover]}
                onPress={() => scrollByCards(1)}
                hitSlop={emCard ? 6 : 8}
                accessibilityRole="button"
                accessibilityLabel="Próximos cofrinhos"
              >
                <Ionicons name="chevron-forward" size={16} color={theme.inkSoft} />
              </AppPressable>
            </View>
          )}
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        onScroll={(e) => {
          scrollX.current = e.nativeEvent.contentOffset.x;
        }}
        scrollEventThrottle={16}
        onLayout={emCard ? (e) => setLarguraTrilho(e.nativeEvent.layout.width) : undefined}
        onContentSizeChange={emCard ? (w) => setLarguraConteudo(w) : undefined}
        contentContainerStyle={[styles.row, emCard && styles.rowCompacta]}
      >
        {goals.map((g) => {
          const atual = Number(g.current_amount);
          const alvo = Number(g.target_amount);
          const pct = alvo > 0 ? Math.min(100, Math.round((atual / alvo) * 100)) : 0;
          const batida = atual >= alvo;
          if (emCard) {
            /* Web larga: card paisagem. Ícone e título na mesma linha, valor e
               alvo lado a lado, para o bloco ficar da altura do Livre para gastar. */
            return (
              <View key={g.id} style={{ position: 'relative', width: CARD_WIDTH_COMPACTO }}>
                <AppPressable
                  style={({ hovered }) => [styles.card, styles.cardCompacto, styles.cardEmCard, hovered && styles.cardHover]}
                  onPress={() => setDepositTarget(g)}
                  onLongPress={() => abrirAcoes(g)}
                  accessibilityHint="Abre o depósito neste cofrinho. Para excluir, use o botão de opções."
                >
                  <View style={styles.cardTopCompacto}>
                    <View style={[styles.iconCircleCompacto, { backgroundColor: g.color + '30' }]}>
                      <Ionicons name={g.icon as any} size={14} color={corVisivel(g.color)} />
                    </View>
                    <Text style={styles.cardTitleCompacto} numberOfLines={1}>{g.title}</Text>
                    {batida && <Ionicons name="checkmark-circle" size={14} color={theme.up} />}
                    <View style={{ width: 28, height: 28 }} />
                  </View>
                  <View style={styles.valoresCompactos}>
                    <PrivacyValue>
                      <Text style={styles.cardAmountCompacto}>{`R$ ${formatMoney(atual)}`}</Text>
                    </PrivacyValue>
                    <PrivacyValue>
                      <Text style={styles.cardTargetCompacto}>{`de R$ ${formatMoney(alvo)}`}</Text>
                    </PrivacyValue>
                  </View>
                  <View style={[styles.track, styles.trackEmCard, styles.trackCompacta]}>
                    {!hidden && <View style={[styles.fill, { width: `${pct}%`, backgroundColor: corVisivel(g.color) }]} />}
                  </View>
                  <View style={styles.cardBottomRow}>
                    <PrivacyValue style={styles.cardPctBox}><Text style={[styles.cardPct, styles.textoMicro]} numberOfLines={1}>{pct}%</Text></PrivacyValue>
                    {g.deadline && <Text style={[styles.cardDeadline, styles.textoMicro]}>{formatDateLabel(g.deadline)}</Text>}
                  </View>
                </AppPressable>
                <View style={[styles.botaoOpcoesFlutuante, styles.botaoOpcoesCompacto]}>
                  <BotaoOpcoesItem accessibilityLabel={`Opções de ${g.title}`} onPress={() => abrirAcoes(g)} />
                </View>
              </View>
            );
          }
          return (
            // `BotaoOpcoesItem` é `<button>` de verdade na web (react-native-web
            // mapeia accessibilityRole="button" pra a tag nativa) e não pode
            // morar DENTRO de outro `<button>` (esta `AppPressable` do cofrinho)
            // — `<button><button>` é inválido, e o navegador conserta a árvore
            // fechando o de fora antes da hora. Vira irmão, por cima.
            <View key={g.id} style={{ position: 'relative', width: CARD_WIDTH }}>
              <AppPressable
                style={({ hovered }) => [styles.card, emCard && styles.cardEmCard, hovered && styles.cardHover]}
                onPress={() => setDepositTarget(g)}
                onLongPress={() => abrirAcoes(g)}
                accessibilityHint="Abre o depósito neste cofrinho. Para excluir, use o botão de opções."
              >
                <View style={styles.cardTop}>
                  <View style={[styles.iconCircle, { backgroundColor: g.color + '30' }]}>
                    <Ionicons name={g.icon as any} size={18} color={corVisivel(g.color)} />
                  </View>
                  <View style={styles.cardTopFim}>
                    {batida && <Ionicons name="checkmark-circle" size={16} color={theme.up} />}
                    {/* Espaço reservado do tamanho do botão real (28×28), que
                        agora fica fora desta árvore — ver abaixo. */}
                    <View style={{ width: 28, height: 28 }} />
                  </View>
                </View>
                <Text style={styles.cardTitle} numberOfLines={2}>{g.title}</Text>
                <PrivacyValue>
                  <Text style={styles.cardAmount}>{`R$ ${formatMoney(atual)}`}</Text>
                </PrivacyValue>
                <PrivacyValue>
                  <Text style={styles.cardTarget}>{`de R$ ${formatMoney(alvo)}`}</Text>
                </PrivacyValue>
                <View style={[styles.track, emCard && styles.trackEmCard]}>
                  {/* Oculto, o comprimento do preenchimento entregaria o percentual que o
                      texto acima mascara (V7): a trilha fica vazia. */}
                  {!hidden && <View style={[styles.fill, { width: `${pct}%`, backgroundColor: corVisivel(g.color) }]} />}
                </View>
                <View style={styles.cardBottomRow}>
                  <PrivacyValue style={styles.cardPctBox}><Text style={styles.cardPct} numberOfLines={1}>{pct}%</Text></PrivacyValue>
                  {g.deadline && <Text style={styles.cardDeadline}>{formatDateLabel(g.deadline)}</Text>}
                </View>
              </AppPressable>
              <View style={styles.botaoOpcoesFlutuante}>
                <BotaoOpcoesItem accessibilityLabel={`Opções de ${g.title}`} onPress={() => abrirAcoes(g)} />
              </View>
            </View>
          );
        })}

        <AppPressable
          style={({ hovered }) => [styles.card, styles.addCard, emCard && styles.cardEmCard, emCard && styles.addCardCompacto, hovered && styles.cardHover]}
          onPress={() => setCreateOpen(true)}
        >
          <Ionicons name="add-circle-outline" size={emCard ? 20 : 24} color={theme.inkSoft} />
          <Text style={[styles.addCardText, emCard && styles.addCardTextCompacto]}>Nova meta</Text>
        </AppPressable>
      </ScrollView>

      {/* Sheet: Nova Meta */}
      <AppModal visible={createOpen} transparent onRequestClose={() => { setCreateOpen(false); resetCreateForm(); }}>
        <Sheet onClose={() => { setCreateOpen(false); resetCreateForm(); }}>
          <View style={styles.header}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{editingGoal ? 'Editar meta' : 'Nova meta'}</Text>
            <AppPressable onPress={() => { setCreateOpen(false); resetCreateForm(); }} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
              <Ionicons name="close" size={22} color={theme.inkFaint} />
            </AppPressable>
          </View>

          <TextInput
            accessibilityLabel="Nome da meta"
            maxLength={LIMITS.goalTitle}
            style={styles.descInput}
            /* Curto para caber inteiro no campo, e sem travessão (regra de texto
               do projeto). O de antes cortava no meio de "emergência" (G4). */
            placeholder="Nome da meta, ex.: Viagem"
            placeholderTextColor={theme.inkFaint}
            value={title}
            onChangeText={(value) => { setTitle(value); if (formError) setFormError(null); }}
          />

          <View style={styles.amountRow}>
            <Text style={styles.amountPrefix}>R$</Text>
            <TextInput
              accessibilityLabel="Valor alvo da meta em reais"
              maxLength={LIMITS.amount}
              style={styles.amountInput}
              placeholder="0,00"
              placeholderTextColor={theme.inkFaint}
              keyboardType="number-pad"
              value={targetAmount}
              onChangeText={(t) => { setTargetAmount(formatMoneyInput(t)); if (formError) setFormError(null); }}
            />
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.fieldLabel}>Ícone</Text>
            <View style={styles.iconRow}>
              {ICONES.map((i) => (
                <AppPressable
                  key={i}
                  onPress={() => setIcon(i)}
                  style={[styles.iconChip, icon === i && { borderColor: color, backgroundColor: color + '25' }]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: icon === i }}
                  accessibilityLabel={NOME_ICONE[i] ?? i}
                >
                  <Ionicons name={i as any} size={18} color={icon === i ? corVisivel(color) : theme.inkFaint} />
                </AppPressable>
              ))}
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={styles.fieldLabel}>Cor</Text>
            <ColorGridPicker value={color} onChange={setColor} />
          </View>

          <AppPressable style={styles.fieldRow} onPress={() => setDatePickerOpen(true)}>
            <Text style={styles.fieldKey}>Prazo (opcional)</Text>
            <View style={styles.fieldVal}>
              <Text style={styles.fieldValText}>{deadline ? formatDateLabel(deadline) : 'Sem prazo'}</Text>
              <Ionicons name="calendar-outline" size={16} color={theme.inkSoft} />
            </View>
          </AppPressable>
          {deadline && (
            <AppPressable onPress={() => setDeadline(null)}>
              <Text style={styles.removeDeadlineText}>Remover prazo</Text>
            </AppPressable>
          )}

          <AppPressable
            style={({ hovered }) => [styles.saveBtn, hovered && styles.saveBtnHover]}
            onPress={handleCreate}
            disabled={creating}
          >
            <Text style={styles.saveBtnText}>{creating ? 'Salvando...' : editingGoal ? 'Salvar alterações' : 'Criar meta'}</Text>
          </AppPressable>
          {formError && (
            <Text style={styles.formError} role="alert" accessibilityLiveRegion="assertive">
              {formError}
            </Text>
          )}
        </Sheet>
      </AppModal>

      <DatePickerModal
        visible={datePickerOpen}
        currentISO={deadline || todayISO()}
        title="Prazo da meta"
        onClose={() => setDatePickerOpen(false)}
        onSelectDate={(iso) => setDeadline(iso)}
      />

      <GoalDepositModal
        visible={!!depositTarget}
        goal={depositTarget}
        saving={depositing}
        onClose={() => setDepositTarget(null)}
        onSubmit={handleDeposit}
      />

      <ItemActionSheet
        visible={actionOpen}
        title={actionTarget?.title ?? 'Meta'}
        onClose={() => setActionOpen(false)}
        onEdit={() => {
          if (actionTarget) abrirEdicao(actionTarget);
        }}
        onDelete={() => {
          if (actionTarget) confirmDelete(actionTarget);
        }}
      />
    </View>
  );
}

const CARD_WIDTH = 152;
const CARD_WIDTH_COMPACTO = 256;

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs, ...(Platform.OS === 'web' ? { paddingRight: ESPACO_ALCA } : null) },
  levelActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.xs, flexShrink: 1, maxWidth: '70%' },
  sectionLabel: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: 0.5, fontFamily: fonts.light },
  levelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    backgroundColor: menta(0.08),
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  levelPillText: { color: theme.accent2, fontSize: type.legenda, fontFamily: fonts.regular },
  carouselArrow: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carouselArrowCompacta: { width: 28, height: 28 },
  carouselArrowHover: { backgroundColor: theme.hover },
  cardCompacto: { width: CARD_WIDTH_COMPACTO, padding: 10, gap: 4 },
  cardTopCompacto: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconCircleCompacto: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitleCompacto: { flex: 1, minWidth: 0, color: theme.ink, fontSize: type.legenda, fontFamily: fonts.regular },
  valoresCompactos: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 4 },
  cardAmountCompacto: { color: theme.ink, fontSize: type.nota, fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  cardTargetCompacto: { color: theme.inkFaint, fontSize: type.micro, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  trackCompacta: { height: 4, marginTop: 0 },
  textoMicro: { fontSize: type.micro, fontFamily: fonts.light },
  botaoOpcoesCompacto: { top: 10, right: 10 },
  addCardCompacto: { width: 120, padding: 10, gap: 4 },
  /* Sem o recuo à direita: dois cofrinhos e o "Nova meta" cabem inteiros a 1280. */
  rowCompacta: { paddingRight: 0 },
  addCardTextCompacto: { fontSize: type.legenda, fontFamily: fonts.light },
  row: { gap: spacing.sm, paddingVertical: 4, paddingRight: spacing.sm },
  card: {
    width: CARD_WIDTH,
    backgroundColor: theme.paperRaised,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: theme.rule,
    padding: spacing.md,
    gap: 6,
  },
  cardHover: { borderColor: theme.ruleStrong },
  cardEmCard: { backgroundColor: theme.paper },
  /* Só existe com `emCard` (web larga): mesmo tamanho do rótulo compacto dos outros cards. */
  cardLabel: { color: theme.ink, fontSize: type.legenda, fontFamily: fonts.regular },
  botaoOpcoesFlutuante: { position: 'absolute', top: spacing.md, right: spacing.md, pointerEvents: 'box-none' },
  cardTopFim: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  iconCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: theme.ink, fontSize: type.apoio, fontFamily: fonts.regular },
  cardAmount: { color: theme.ink, fontSize: type.corpo, fontVariant: ['tabular-nums'], fontFamily: fonts.regular },
  cardTarget: { color: theme.inkFaint, fontSize: type.legenda, fontVariant: ['tabular-nums'], fontFamily: fonts.light },
  track: { height: 5, borderRadius: 3, backgroundColor: theme.paper, overflow: 'hidden', marginTop: 2 },
  trackEmCard: { backgroundColor: theme.paperRaised },
  fill: { height: '100%', borderRadius: 3 },
  cardBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', columnGap: spacing.sm },
  /* Oculto, o % vira a máscara "R$ 0.000,00", bem mais larga que "12%" e
     capaz de empurrar o prazo para fora do card. A caixa encolhe e recorta a
     máscara, e o prazo (flexShrink 0) mantém o lugar dele. */
  formError: { color: theme.danger, fontSize: type.legenda, fontFamily: fonts.regular, marginTop: spacing.xs },
  cardPctBox: { flexShrink: 1, minWidth: 0, overflow: 'hidden' },
  cardPct: { color: theme.inkFaint, fontSize: type.legenda, fontFamily: fonts.light },
  cardDeadline: { color: theme.inkFaint, fontSize: type.legenda, fontFamily: fonts.light, flexShrink: 0 },
  addCard: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  addCardText: { color: theme.inkSoft, fontSize: type.nota, fontFamily: fonts.light },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { color: theme.ink, fontSize: type.titulo, fontFamily: fonts.regular },
  descInput: { borderBottomWidth: 1, borderBottomColor: theme.rule, color: theme.ink, fontSize: type.corpo, paddingVertical: 8, fontFamily: fonts.regular },
  amountRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderBottomWidth: 1, borderBottomColor: theme.ruleStrong, paddingBottom: 10 },
  amountPrefix: { color: theme.inkFaint, fontSize: type.destaque, fontFamily: fonts.light },
  amountInput: { color: theme.ink, fontSize: type.valor, flex: 1, fontFamily: fonts.regular },
  fieldLabel: { color: theme.inkFaint, fontSize: type.nota, fontFamily: fonts.light },
  iconRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  iconChip: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.paper,
    borderWidth: 1,
    borderColor: theme.rule,
  },
  fieldRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.rule },
  fieldKey: { color: theme.inkFaint, fontSize: type.apoio, fontFamily: fonts.light },
  fieldVal: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldValText: { color: theme.ink, fontSize: type.apoio, fontFamily: fonts.regular },
  removeDeadlineText: { color: theme.inkFaint, fontSize: type.nota, paddingVertical: 2, fontFamily: fonts.light },
  saveBtn: { backgroundColor: theme.ink, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center', marginTop: spacing.xs },
  saveBtnHover: { opacity: 0.88 },
  saveBtnText: { color: theme.paper, fontSize: type.corpo, fontFamily: fonts.regular },
});
