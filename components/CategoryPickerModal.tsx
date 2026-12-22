import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import AppModal, { JanelaFlutuante } from './AppModal';
import { Alert } from '@/lib/alerta';
import Ionicons from '@expo/vector-icons/Ionicons';
import { theme, radius, spacing, PALETTE_30, fonts, type, hitSlopPara, touchTarget, tracking } from '@/lib/theme';
import { CATEGORIES } from '@/lib/types';
import { categoriaServeAoTipo } from '@/lib/heuristics';
import type { Category, TxType } from '@/lib/types';
import { addCategory, deleteCategory, fetchCategories, seedDefaultCategories, updateCategory } from '@/lib/data';
import { isLikelyNetworkError } from '@/lib/cache-de-tela';
import { useDemo } from '@/lib/demo-context';
import { useReducedMotion } from '@/lib/motion';
import { LIMITS } from '@/lib/limits';
import AppPressable from './AppPressable';
import AccessibleModalPanel from './AccessibleModalPanel';
import ColorGridPicker from './ColorGridPicker';
import IconeCategoria, { resolverIconeCategoria } from './IconeCategoria';
import type { NomeIconeGrana } from './IconeGrana';
import SeletorIconeCategoria from './SeletorIconeCategoria';
import { outrosPorUltimo } from '@/lib/ordem-categorias';
import { useKeyboardHeight } from './Sheet';

type ListItem = { id: string; name: string; color: string; icon?: string | null; isDefault: boolean };

export default function CategoryPickerModal({
  visible,
  currentCategory = '',
  onClose,
  onSelectCategory,
  mode = 'pick',
  tipo,
  categoriasLocais,
}: {
  visible: boolean;
  /** Só faz sentido no modo "pick" — o modo "manage" não tem uma categoria "atual" pra destacar. */
  currentCategory?: string;
  onClose: () => void;
  /** Obrigatório no modo "pick" (padrão); ignorado no modo "manage". */
  onSelectCategory?: (category: { name: string; color: string }) => void;
  /** "pick": tocar numa linha seleciona e fecha (uso normal, dentro de um formulário).
      "manage": lista só de consulta/edição, sem seleção — usado em Perfil → Categorias. */
  mode?: 'pick' | 'manage';
  /** Na entrada, todas as categorias; na saída, só Salário padrão fica oculto. */
  tipo?: TxType;
  /** Seleção local, sem semeadura, busca nem gerenciamento no servidor. */
  categoriasLocais?: { name: string; color: string; is_default?: boolean }[];
}) {
  const { isDemoMode } = useDemo();
  const keyboardHeight = useKeyboardHeight();

  const [loading, setLoading] = useState(false);
  const [custom, setCustom] = useState<Category[]>([]);

  const [creatingNew, setCreatingNew] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(PALETTE_30[0]);
  const [newCatIcon, setNewCatIcon] = useState<NomeIconeGrana>('outros');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(PALETTE_30[0]);
  const [editIcon, setEditIcon] = useState<NomeIconeGrana>('outros');
  /* O formulário de edição abre DENTRO da lista rolável, logo abaixo da
     linha. Sem rolar até ele, numa linha perto do fim da lista a paleta e
     "Salvar categoria" ficavam abaixo da área visível, por baixo do teclado
     (T18, 24/09/2026). Guardamos onde cada linha começa para levar a linha
     editada ao topo da lista assim que o formulário aparece. */
  const listaRef = useRef<ScrollView>(null);
  const reduzirMovimento = useReducedMotion();
  const topoDaLinha = useRef<Record<string, number>>({});

  /* Tanto as 8 categorias padrão quanto as criadas pelo usuário vêm do banco
     — as padrão chegam aqui semeadas por seedDefaultCategories(), marcadas
     com is_default. Como a semeadura roda a cada abertura e casa pelo nome,
     padrão só troca de cor: sem lixeira e sem renomear (achados G10 e G10b). */
  const items: ListItem[] = categoriasLocais
    ? categoriasLocais.map((c) => ({ id: c.name, name: c.name, color: c.color, isDefault: c.is_default ?? false }))
    : custom.map((c) => ({ id: c.id, name: c.name, color: c.color, icon: c.icon, isDefault: c.is_default }));
  const itemsVisiveis = outrosPorUltimo(mode === 'manage' || !tipo
    ? items
    : items.filter((item) => categoriaServeAoTipo(item.name, item.isDefault, tipo)), (item) => item.name);

  function resetForms() {
    setCreatingNew(false);
    setNewCatName('');
    setNewCatColor(PALETTE_30[0]);
    setNewCatIcon('outros');
    setEditingId(null);
    setEditName('');
    setEditColor(PALETTE_30[0]);
    setEditIcon('outros');
  }

  useEffect(() => {
    if (!visible) {
      resetForms();
      return;
    }
    if (isDemoMode || categoriasLocais !== undefined) return;
    setLoading(true);
    /* A lista sai cedo, do cache, sem esperar getUser e upsert da semeadura
       (item 48, 20/11/2026: duas respostas lentas deixavam o seletor vazio).
       Depois da semeadura busca de novo, para a primeira conta e uma padrão
       nova aparecerem; resposta mais velha nunca sobrescreve a mais nova. */
    let ativo = true;
    let aplicada = 0;
    let pedidas = 0;
    const buscar = () => {
      const pedido = ++pedidas;
      return fetchCategories().then((lista) => {
        if (!ativo || pedido < aplicada) return;
        aplicada = pedido;
        setCustom(lista);
        // Conta ainda sem semeadura: a primeira lista vem vazia e o carregando continua.
        if (lista.length > 0 || pedido > 1) setLoading(false);
      });
    };
    const logarBusca = (erro: unknown) => {
      if (!isLikelyNetworkError(erro)) console.error('[categorias] fetchCategories falhou', erro);
    };
    buscar().catch(logarBusca);
    /* Falha em `seedDefaultCategories` não pode ficar muda: RLS negada ou
       erro de servidor faz as 8 categorias padrão nunca existirem para essa
       conta, e antes disso resolvia normalmente como se nada tivesse dado
       errado (achado do Codex, 19/09/2026). O gerenciador segue de qualquer
       jeito e mostra o que `fetchCategories()` trouxer. */
    seedDefaultCategories()
      .catch((erro) => {
        if (!isLikelyNetworkError(erro)) console.error('[categorias] seedDefaultCategories falhou', erro);
      })
      .then(buscar)
      .catch((erro) => {
        logarBusca(erro);
        if (ativo && aplicada === 0) setCustom([]);
      })
      .finally(() => { if (ativo) setLoading(false); });
    return () => { ativo = false; };
  }, [visible, isDemoMode, categoriasLocais]);

  function blockInDemo(): boolean {
    if (categoriasLocais !== undefined) return true;
    if (!isDemoMode) return false;
    Alert.alert(
      'Modo de exemplo ativo',
      'Desative "Dados de exemplo" no Perfil para criar ou editar categorias na sua conta.'
    );
    return true;
  }

  function avisarCategoriaRepetida(item: ListItem) {
    const oculta = !itemsVisiveis.some((visivel) => visivel.id === item.id);
    Alert.alert('Categoria já existe', oculta
      ? `A categoria "${item.name}" já existe. Ela é de entrada e não aparece na lista de saída.`
      : `A categoria "${item.name}" já existe. Escolha a categoria na lista ou use outro nome.`);
  }

  async function handleCreateCategory() {
    if (blockInDemo()) return;
    const name = newCatName.trim();
    if (!name) {
      Alert.alert('Nome obrigatório', 'Digite o nome da nova categoria.');
      return;
    }
    const repetida = items.find((i) => i.name.toLowerCase() === name.toLowerCase());
    if (repetida) {
      avisarCategoriaRepetida(repetida);
      return;
    }
    setSaving(true);
    try {
      const created = await addCategory({ name, color: newCatColor, icon: newCatIcon });
      setCustom((prev) => [...prev, created]);
      resetForms();
      if (mode === 'pick') {
        onSelectCategory?.({ name: created.name, color: created.color });
        onClose();
      }
    } catch (e: any) {
      Alert.alert('Erro ao criar categoria', e.message);
    } finally {
      setSaving(false);
    }
  }

  function openEdit(item: ListItem) {
    setCreatingNew(false);
    setEditingId(item.id);
    setEditName(item.name);
    setEditColor(item.color);
    setEditIcon(resolverIconeCategoria(item.name, item.icon));
  }

  async function handleSaveEdit() {
    if (blockInDemo() || !editingId) return;
    const oldItem = custom.find((c) => c.id === editingId);
    if (!oldItem) return;
    // Padrão nunca muda de nome (ver o formulário de edição abaixo).
    const name = oldItem.is_default ? oldItem.name : editName.trim();
    if (!name) {
      Alert.alert('Nome obrigatório', 'Digite o nome da categoria.');
      return;
    }
    const repetida = items.find((i) => i.id !== editingId && i.name.toLowerCase() === name.toLowerCase());
    if (repetida) {
      avisarCategoriaRepetida(repetida);
      return;
    }
    setSaving(true);
    try {
      // Ícone intocado não vai na gravação: quem nunca escolheu segue com o padrão do nome.
      const icon = editIcon === resolverIconeCategoria(oldItem.name, oldItem.icon) ? oldItem.icon : editIcon;
      await updateCategory(editingId, oldItem.name, { name, color: editColor, icon });
      setCustom((prev) => prev.map((c) => (c.id === editingId ? { ...c, name, color: editColor, icon } : c)));
      // Se a categoria em edição era a selecionada na tela de origem, mantém a seleção sincronizada.
      if (mode === 'pick' && oldItem.name === currentCategory) {
        onSelectCategory?.({ name, color: editColor });
      }
      resetForms();
    } catch (e: any) {
      Alert.alert('Erro ao salvar categoria', e.message);
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete(item: ListItem) {
    if (blockInDemo()) return;
    Alert.alert(
      `Excluir "${item.name}"?`,
      'Lançamentos, contas e orçamentos que usam essa categoria serão reclassificados para "Outros".',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteCategory(item.id, item.name);
              setCustom((prev) => prev.filter((c) => c.id !== item.id));
              if (mode === 'pick' && item.name === currentCategory) {
                const outros = CATEGORIES.find((c) => c.name === 'Outros')!;
                onSelectCategory?.(outros);
              }
              if (editingId === item.id) resetForms();
            } catch (e: any) {
              Alert.alert('Erro ao excluir categoria', e.message);
            }
          },
        },
      ]
    );
  }

  const usedByExcept = (exceptName?: string) =>
    items.filter((i) => i.name !== exceptName).map((i) => ({ color: i.color, label: i.name }));

  return (
    <AppModal visible={visible} transparent onRequestClose={onClose}>
      <JanelaFlutuante>{({ aoMedirFundo, scrimStyle, sheetStyle: flutuanteStyle }) => (
      <Pressable style={[styles.modalScrim, scrimStyle]} onLayout={aoMedirFundo} onPress={onClose}>
        <AccessibleModalPanel ativo={visible} onClose={onClose} style={[styles.sheet, flutuanteStyle, { paddingBottom: spacing.xl }]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{mode === 'manage' ? 'Gerenciar categorias' : 'Categoria'}</Text>
            <AppPressable onPress={onClose} hitSlop={hitSlopPara(22)} accessibilityRole="button" accessibilityLabel="Fechar">
              <Ionicons name="close" size={22} color={theme.inkFaint} />
            </AppPressable>
          </View>

          {!loading && !creatingNew && itemsVisiveis.length > 6 && (
            <Text style={styles.scrollHint}>Role para ver todas as categorias.</Text>
          )}

          {!creatingNew && <ScrollView
            ref={listaRef}
            style={[styles.catList, mode === 'manage' && styles.catListTall, editingId !== null && styles.areaDoFormulario]}
            contentContainerStyle={{ gap: 2 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator
          >
            {loading && <ActivityIndicator color={theme.ink} style={{ marginVertical: 10 }} />}
            {itemsVisiveis.map((item) => {
              const selected = item.name === currentCategory;
              const isEditing = editingId === item.id;
              return (
                <View key={item.id} onLayout={(e) => { topoDaLinha.current[item.id] = e.nativeEvent.layout.y; }}>
                  {/* Contêiner só de layout (não é Pressable): os botões de
                      editar/excluir precisam ser IRMÃOS do botão de
                      selecionar, não filhos dele. Um <button> HTML não pode
                      conter outro <button> — react-native-web renderiza
                      qualquer Pressable com papel de botão como <button>
                      de verdade, e aninhar dois quebra o hit-test nativo
                      do navegador (só `.click()` programático funcionava;
                      toque/clique real não chegava a nenhum dos dois). */}
                  <View style={[styles.catRow, selected && styles.catRowSelected]}>
                    <AppPressable
                      style={({ hovered }) => [styles.catRowMain, hovered && styles.catRowHover]}
                      onPress={() => {
                        if (mode === 'manage') return;
                        onSelectCategory?.(item);
                        onClose();
                      }}
                    >
                      <View style={[styles.emblema, { backgroundColor: item.color + '20' }]}>
                        <IconeCategoria nome={item.name} icone={item.icon} cor={item.color} tamanho={16} />
                      </View>
                      <Text style={[styles.catName, selected && { color: theme.ink}]}>
                        {item.name}
                      </Text>
                      {selected && <Ionicons name="checkmark" size={16} color={theme.accent2} />}
                      {item.isDefault && <Text style={styles.defaultTag}>padrão</Text>}
                    </AppPressable>
                    {categoriasLocais === undefined && <View style={styles.rowActions}>
                      <AppPressable
                        onPress={() => openEdit(item)}
                        style={styles.rowActionBtn}
                        accessibilityLabel={`Editar categoria ${item.name}`}
                      >
                        <Ionicons name="pencil-outline" size={15} color={theme.inkFaint} />
                      </AppPressable>
                      {/* Categoria padrão não tem lixeira. `seedDefaultCategories`
                          roda a cada abertura deste gerenciador e recria as
                          padrão que faltam, então excluir uma era uma promessa
                          falsa: ela voltava na próxima vez. O que não voltava
                          era o orçamento dela, que `excluir_categoria` apaga
                          de vez. "Outros" ainda é o destino de toda categoria
                          excluída. Achado G10, 18/09/2026. */}
                      {!item.isDefault && (
                        <AppPressable
                          onPress={() => confirmDelete(item)}
                          style={styles.rowActionBtn}
                          accessibilityLabel={`Excluir categoria ${item.name}`}
                        >
                          <Ionicons name="trash-outline" size={15} color={theme.inkFaint} />
                        </AppPressable>
                      )}
                    </View>}
                  </View>

                  {isEditing && (
                    <View
                      style={styles.newForm}
                      onLayout={() => listaRef.current?.scrollTo({ y: topoDaLinha.current[item.id] ?? 0, animated: !reduzirMovimento })}
                    >
                      {/* Padrão troca só o ícone e a cor. Renomear mudava o nome da
                          linha, e `seedDefaultCategories`, que casa pelo nome,
                          recriava a original na próxima abertura: a pessoa
                          ficava com "Comida" e "Alimentação" (achado G10b,
                          19/09/2026). É a mesma razão da lixeira ausente. */}
                      {item.isDefault ? (
                        <Text style={styles.nomeFixo}>
                          Categoria padrão: o nome fica, o ícone e a cor você escolhe.
                        </Text>
                      ) : (
                        <TextInput
                          accessibilityLabel="Nome da categoria"
                          maxLength={LIMITS.category}
                          style={styles.newInput}
                          placeholder="Nome da categoria"
                          placeholderTextColor={theme.inkFaint}
                          value={editName}
                          onChangeText={setEditName}
                          autoFocus
                        />
                      )}
                      <SeletorIconeCategoria value={editIcon} cor={editColor} onChange={setEditIcon} />
                      <ColorGridPicker
                        value={editColor}
                        onChange={setEditColor}
                        usedBy={usedByExcept(item.name)}
                      />
                      <View style={styles.formActionsRow}>
                        <AppPressable onPress={resetForms} style={styles.cancelBtn}>
                          <Text style={styles.cancelBtnText} numberOfLines={1}>Cancelar</Text>
                        </AppPressable>
                        <AppPressable
                          style={({ hovered }) => [styles.addBtn, { flex: 1 }, hovered && styles.addBtnHover]}
                          onPress={handleSaveEdit}
                          disabled={saving}
                        >
                          {saving ? (
                            <ActivityIndicator color={theme.paper} />
                          ) : (
                            <Text style={styles.addBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Salvar categoria</Text>
                          )}
                        </AppPressable>
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </ScrollView>}

          {categoriasLocais === undefined && (!creatingNew ? (
            <AppPressable onPress={() => { resetForms(); setCreatingNew(true); }}>
              <Text style={styles.createToggle}>+ Criar categoria</Text>
            </AppPressable>
          ) : (
            <>
              {/* Nome, ícone e cor não cabem abaixo da lista num celular: ao
                  criar, o formulário toma o lugar dela e rola sozinho, com os
                  botões sempre à vista acima do teclado (21/12/2026). */}
              <ScrollView
                style={[styles.catList, styles.areaDoFormulario]}
                contentContainerStyle={styles.newForm}
                keyboardShouldPersistTaps="handled"
              >
                <TextInput accessibilityLabel="Nome da nova categoria" maxLength={LIMITS.category}
                  style={styles.newInput}
                  placeholder="Nome da categoria"
                  placeholderTextColor={theme.inkFaint}
                  value={newCatName}
                  onChangeText={setNewCatName}
                  autoFocus
                />
                <SeletorIconeCategoria value={newCatIcon} cor={newCatColor} onChange={setNewCatIcon} />
                <ColorGridPicker value={newCatColor} onChange={setNewCatColor} usedBy={usedByExcept()} />
              </ScrollView>
              <View style={styles.formActionsRow}>
                <AppPressable onPress={resetForms} style={styles.cancelBtn}>
                  <Text style={styles.cancelBtnText} numberOfLines={1}>Cancelar</Text>
                </AppPressable>
                <AppPressable
                  style={({ hovered }) => [styles.addBtn, { flex: 1 }, hovered && styles.addBtnHover]}
                  onPress={handleCreateCategory}
                  disabled={saving}
                >
                  {saving ? <ActivityIndicator color={theme.paper} /> : <Text style={styles.addBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Adicionar categoria</Text>}
                </AppPressable>
              </View>
            </>
          ))}
        </AccessibleModalPanel>
      </Pressable>
      )}</JanelaFlutuante>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  modalScrim: { flex: 1, backgroundColor: theme.scrimFlutuante, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: theme.paperRaised,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    gap: spacing.md,
    maxHeight: '85%',
  },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sheetTitle: { color: theme.ink, fontSize: type.titulo, letterSpacing: tracking.titulo, fontFamily: fonts.regular },
  scrollHint: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  /* flexShrink: com o teclado aberto o painel encolhe (teto de
     `useSheetFlutuante`), e a lista precisa encolher junto em vez de empurrar
     o fim do painel para baixo do teclado. */
  catList: { maxHeight: 280, flexShrink: 1 },
  catListTall: { maxHeight: 420 },
  /* Com formulário aberto, só o teto do painel limita: ícones e cores pedem altura. */
  areaDoFormulario: { maxHeight: undefined },
  /* Contêiner de layout — não é Pressable. Ver o comentário no ponto de uso
     sobre por que os botões de ação não podem ser filhos do botão da linha. */
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  catRowSelected: {
    backgroundColor: theme.itemFlutuanteAtivoFundo,
    borderColor: theme.itemFlutuanteAtivoBorda,
  },
  catRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
  },
  catRowHover: { backgroundColor: theme.hover },
  emblema: { width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  catName: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, flex: 1, flexShrink: 1, fontFamily: fonts.light },
  defaultTag: { color: theme.inkFaint, fontSize: type.micro, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  /* Cada botão é uma caixa de `touchTarget` no fluxo da linha, sem `hitSlop`: as
     duas áreas tocáveis nunca se sobrepõem, então errar o lápis não cai na lixeira. */
  rowActions: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.xs },
  rowActionBtn: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  createToggle: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, paddingVertical: 6, fontFamily: fonts.light },
  newForm: { gap: 10, paddingVertical: 10, paddingHorizontal: 4 },
  nomeFixo: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, lineHeight: type.apoio * 1.4, fontFamily: fonts.light },
  newInput: { borderBottomWidth: 1, borderBottomColor: theme.rule, color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, paddingVertical: 6, fontFamily: fonts.regular },
  formActionsRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  cancelBtn: { paddingVertical: 12, paddingHorizontal: 14 },
  cancelBtnText: { color: theme.inkFaint, fontSize: type.acaoSecundaria, letterSpacing: tracking.rotulo, fontFamily: fonts.light },
  addBtn: { backgroundColor: theme.ink, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center', marginTop: 4 },
  addBtnHover: { opacity: 0.88 },
  addBtnText: { color: theme.paper, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
});
