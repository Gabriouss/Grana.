import { useEffect, useRef, useState } from 'react';
import { PanResponder, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useWebLarga } from '@/lib/breakpoints';
import {
  FAIXAS, HOME_BLOCK_DESCRIPTIONS, HOME_BLOCK_ICONS, HOME_BLOCK_LABELS, MODELOS, layoutDoPreset, modeloDoLayout,
  type HomeBlockConfig, type HomeBlockKey, type HomePreset,
} from '@/lib/home-layout';
import { blocoSobOsDedos, passoDeRolagem, trocarPosicoes } from '@/lib/reordenar-blocos';
import { semViuva } from '@/lib/sem-viuva';
import { fonts, lh, radius, spacing, theme, touchTarget, type, tracking } from '@/lib/theme';
import AppModal from './AppModal';
import AppPressable from './AppPressable';
import ChipCategoria from './ChipCategoria';
import IconeGrana from './IconeGrana';
import Sheet from './Sheet';
import ToggleSwitch from './ToggleSwitch';

export function ModelosInicio({ escolha, selecionar, salvando }: {
  escolha: HomePreset;
  selecionar: (modelo: HomePreset) => void;
  salvando: boolean;
}) {
  return (
    <View style={styles.lista}>
      {MODELOS.map(({ key, label, desc }) => {
        const ativo = key === escolha;
        return (
          <AppPressable
            key={key}
            accessibilityRole="radio"
            accessibilityState={{ checked: ativo, disabled: salvando }}
            accessibilityLabel={label + '. ' + desc}
            disabled={salvando}
            onPress={() => selecionar(key)}
            style={({ hovered }) => [styles.opcao, hovered && styles.hover, ativo && styles.ativa]}
          >
            <View style={styles.miniatura} aria-hidden>
              {FAIXAS[key].map(linha => (
                <View key={linha[0][0]} style={styles.faixa}>
                  {linha.map(([bloco, peso]) => (
                    <View key={bloco} style={[styles.bloco, { flex: peso }, bloco === 'saldo' && styles.saldo]} />
                  ))}
                </View>
              ))}
            </View>
            <View style={styles.textos}>
              <View style={styles.nome}>
                <Text style={[styles.rotulo, ativo && styles.menta]}>{semViuva(label)}</Text>
                <Ionicons name={ativo ? 'checkmark-circle' : 'ellipse-outline'}
                  size={18} color={ativo ? theme.accent2 : theme.inkFaint} aria-hidden />
              </View>
              <Text style={styles.resumo}>{semViuva(desc)}</Text>
            </View>
          </AppPressable>
        );
      })}
    </View>
  );
}

type Props = {
  visible: boolean;
  config: HomeBlockConfig[];
  onChange: (novo: HomeBlockConfig[]) => Promise<void>;
  onClose: () => void;
  /** Gravação que falhou depois de a janela do celular fechar. */
  onFalhaFechado: () => void;
};

/** No computador, os três modelos da grade. No celular, o editor da Início do app. */
export default function HomeCustomizerModal(props: Props) {
  return useWebLarga() ? <ModelosDoComputador {...props} /> : <EditorDoCelular {...props} />;
}

function ModelosDoComputador({ visible, config, onChange, onClose }: Props) {
  const atual = modeloDoLayout(config);
  const [escolha, selecionar] = useState(atual);
  const [salvando, setSalvando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (!visible) {
      selecionar(atual);
      setFalhou(false);
    }
  }, [visible, atual]);

  async function salvar() {
    if (salvando) return;
    setSalvando(true);
    try {
      await onChange(layoutDoPreset(escolha));
      onClose();
    } catch {
      setFalhou(true);
    } finally {
      setSalvando(false);
    }
  }

  const fechar = () => { if (!salvando) onClose(); };
  return (
    <AppModal visible={visible} transparent onRequestClose={fechar}>
      <Sheet onClose={fechar} contentStyle={styles.painel}>
        <View style={styles.nome}>
          <Text style={styles.titulo}>{semViuva('Personalizar Início')}</Text>
          <AppPressable accessibilityLabel="Fechar" hitSlop={10} onPress={fechar} disabled={salvando}>
            <Ionicons name="close" size={22} color={theme.ink} />
          </AppPressable>
        </View>
        <Text style={styles.resumo}>{semViuva('Você pode trocar de modelo quando quiser.')}</Text>
        <ModelosInicio escolha={escolha} salvando={salvando} selecionar={key => {
          selecionar(key);
          setFalhou(false);
        }} />
        {falhou && <Text accessibilityRole="alert" style={styles.resumo}>
          {semViuva('Não foi possível salvar. Seu modelo anterior continua em uso.')}
        </Text>}
        <AppPressable disabled={salvando} onPress={salvar} style={({ hovered }) => [styles.botao, hovered && styles.botaoHover]}>
          <Text style={styles.acao}>{salvando ? 'Salvando…' : falhou ? 'Tentar novamente' : 'Usar este modelo'}</Text>
        </AppPressable>
      </Sheet>
    </AppModal>
  );
}

/* Faixa, dentro da lista, em que o dedo arrastando faz ela rolar sozinha: a
   janela é menor que a lista, e sem isto o último bloco não chega ao topo. */
const BORDA_AUTO_ROLAGEM = touchTarget;
/* Pixels por quadro na rolagem automática, com o dedo encostado na borda. */
const VELOCIDADE_AUTO_ROLAGEM = 8;
/* Deslocamento abaixo do qual soltar a alça conta como toque. */
const LIMIAR_DE_TOQUE = 8;
/* Fresta entre os cartões, usada no estilo e no cálculo das posições. */
const FRESTA_DOS_CARTOES = 8;

function EditorDoCelular({ visible, config, onChange, onClose, onFalhaFechado }: Props) {
  /* O dedo vê a mudança na hora, no rascunho. A Início só muda depois de
     gravado, então ela mostra sempre o que a conta tem. */
  const [rascunho, setRascunho] = useState(config);
  const [falhou, setFalhou] = useState(false);
  const [concluindo, setConcluindo] = useState(false);
  const rascunhoRef = useRef(config);
  const gravacao = useRef({ rodando: false, montado: true, fecharAoSalvar: false });
  /* Os responders nascem uma vez por bloco e a gravação atravessa renders. */
  const props = useRef({ visible, config, onChange, onClose, onFalhaFechado });
  props.current = { visible, config, onChange, onClose, onFalhaFechado };

  const [arrastando, setArrastando] = useState<HomeBlockKey | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<HomeBlockKey | null>(null);
  const escolhidoRef = useRef<HomeBlockKey | null>(null);

  const listaRef = useRef<ScrollView>(null);
  const alturas = useRef<Record<string, number>>({});
  const rolagem = useRef({ y: 0, conteudo: 0, visivel: 0 });
  const gesto = useRef({ chave: '', inicio: 0, dedo: 0, dy: 0, moveu: false, relogio: null as ReturnType<typeof setInterval> | null });
  const responders = useRef<Partial<Record<HomeBlockKey, ReturnType<typeof PanResponder.create>>>>({});

  function desenhar(novo: HomeBlockConfig[]) {
    rascunhoRef.current = novo;
    setRascunho(novo);
  }

  useEffect(() => {
    if (!gravacao.current.rodando && !falhou) desenhar(config);
  }, [config, falhou]);

  /* Fechar no meio de um gesto cancela tudo, e o que não foi salvo é descartado. */
  useEffect(() => {
    if (visible) return;
    encerrarGesto();
    escolher(null);
    setFalhou(false);
    concluirAoSalvar(false);
    rolagem.current.y = 0;
  }, [visible]);

  useEffect(() => {
    const atual = gravacao.current;
    atual.montado = true;
    return () => {
      atual.montado = false;
      pararAutoRolagem();
    };
  }, []);

  /* Uma gravação por vez, sempre com o rascunho mais novo: ligar três blocos
     seguidos nunca deixa a resposta de um atropelar a do outro. */
  async function gravar() {
    const g = gravacao.current;
    if (g.rodando) return;
    g.rodando = true;
    setFalhou(false);
    try {
      let enviado;
      do {
        enviado = rascunhoRef.current;
        await props.current.onChange(enviado);
      } while (g.montado && enviado !== rascunhoRef.current);
      g.rodando = false;
      if (g.montado && g.fecharAoSalvar) props.current.onClose();
    } catch {
      g.rodando = false;
      if (!g.montado) return;
      concluirAoSalvar(false);
      if (props.current.visible) setFalhou(true);
      else {
        desenhar(props.current.config);
        props.current.onFalhaFechado();
      }
    }
  }

  function concluirAoSalvar(sim: boolean) {
    gravacao.current.fecharAoSalvar = sim;
    setConcluindo(sim);
  }

  function mudar(novo: HomeBlockConfig[]) {
    if (novo === rascunhoRef.current) return;
    desenhar(novo);
    void gravar();
  }

  function concluir() {
    if (!falhou && !gravacao.current.rodando) return onClose();
    concluirAoSalvar(true);
    void gravar();
  }

  const alternar = (chave: HomeBlockKey) =>
    mudar(rascunhoRef.current.map((b) => (b.key === chave ? { ...b, visible: !b.visible } : b)));
  const trocar = (a: string, b: string) => mudar(trocarPosicoes(rascunhoRef.current, a, b));

  function mover(chave: HomeBlockKey, direcao: -1 | 1) {
    const lista = rascunhoRef.current;
    const vizinho = lista[lista.findIndex((b) => b.key === chave) + direcao];
    if (vizinho) trocar(chave, vizinho.key);
  }

  function escolher(chave: HomeBlockKey | null) {
    escolhidoRef.current = chave;
    setEscolhido(chave);
  }

  /* Alternativa sem arrastar (WCAG 2.2): toque numa alça escolhe o bloco, toque
     na alça de outro troca os dois, toque na mesma cancela. */
  function aoTocarNaAlca(chave: HomeBlockKey) {
    const antes = escolhidoRef.current;
    escolher(antes === null ? chave : null);
    if (antes !== null && antes !== chave) trocar(antes, chave);
  }

  /* Só a altura vem da medição. Na web o `onLayout` não dispara quando o cartão
     apenas muda de posição, então o topo sai da ordem atual. */
  function areasAtuais() {
    let topo = 0;
    return rascunhoRef.current.map(({ key }) => {
      const altura = alturas.current[key] ?? 0;
      const area = { chave: key as string, topo, altura };
      topo += altura + FRESTA_DOS_CARTOES;
      return area;
    });
  }

  function alvoSobODedo() {
    const g = gesto.current;
    const sob = blocoSobOsDedos(areasAtuais(), g.dedo, rolagem.current.y, rolagem.current.visivel);
    return sob === g.chave ? null : sob;
  }

  function pararAutoRolagem() {
    if (gesto.current.relogio) clearInterval(gesto.current.relogio);
    gesto.current.relogio = null;
  }

  function iniciarAutoRolagem() {
    pararAutoRolagem();
    gesto.current.relogio = setInterval(() => {
      const g = gesto.current;
      const r = rolagem.current;
      // Só rola na direção em que o dedo foi: segurar um cartão perto da borda não puxa a lista.
      const passo = g.moveu ? passoDeRolagem(g.dedo, 0, r.visivel, BORDA_AUTO_ROLAGEM, VELOCIDADE_AUTO_ROLAGEM) : 0;
      if (passo * g.dy <= 0) return;
      const proximo = Math.max(0, Math.min(r.y + passo, Math.max(0, r.conteudo - r.visivel)));
      if (proximo === r.y) return;
      r.y = proximo;
      listaRef.current?.scrollTo({ y: proximo, animated: false });
      setAlvo(alvoSobODedo());
    }, 16);
  }

  function encerrarGesto() {
    pararAutoRolagem();
    setArrastando(null);
    setAlvo(null);
  }

  function responderDe(chave: HomeBlockKey) {
    return (responders.current[chave] ??= PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        /* A alça fica no alto do cartão, então o gesto parte do centro dela e
           só o `dy` importa. Nada é medido na tela: a origem de `pageY` e a da
           janela diferem no Android. */
        const area = areasAtuais().find((a) => a.chave === chave);
        const inicio = area ? area.topo + spacing.sm + touchTarget / 2 - rolagem.current.y : 0;
        gesto.current = { ...gesto.current, chave, inicio, dedo: inicio, dy: 0, moveu: false };
        setArrastando(chave);
        iniciarAutoRolagem();
      },
      onPanResponderMove: (_e, { dx, dy }) => {
        const g = gesto.current;
        g.dy = dy;
        g.dedo = g.inicio + dy;
        g.moveu ||= Math.max(Math.abs(dy), Math.abs(dx)) > LIMIAR_DE_TOQUE;
        if (g.moveu) setAlvo(alvoSobODedo());
      },
      onPanResponderRelease: () => {
        const { moveu } = gesto.current;
        const destino = moveu ? alvoSobODedo() : null;
        encerrarGesto();
        if (!moveu) return aoTocarNaAlca(chave);
        escolher(null);
        if (destino) trocar(chave, destino);
      },
      onPanResponderTerminate: encerrarGesto,
    }));
  }

  const assinatura = (l: HomeBlockConfig[]) => l.map((b) => b.key + b.visible).join();
  const atual = assinatura(rascunho);

  return (
    <AppModal visible={visible} transparent onRequestClose={onClose}>
      <Sheet onClose={onClose} conteudoFixo>
        <View style={styles.nome}>
          <Text style={styles.titulo} accessibilityRole="header">{semViuva('Personalizar Início')}</Text>
          <AppPressable onPress={onClose} style={styles.fechar} accessibilityRole="button" accessibilityLabel="Fechar">
            <IconeGrana nome="fechar" tamanho={22} cor={theme.inkFaint} />
          </AppPressable>
        </View>
        <Text style={styles.resumo} accessibilityLiveRegion="polite">
          {semViuva(escolhido
            ? 'Agora toque na alça do bloco que vai trocar de lugar com este.'
            : 'Ligue os blocos que quer ver e arraste pela alça para mudar a ordem.')}
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sangria} contentContainerStyle={styles.chips}>
          {(['completo', 'essencial', 'metas'] as const).map((key) => (
            <ChipCategoria key={key} ativo={atual === assinatura(layoutDoPreset(key))} onPress={() => mudar(layoutDoPreset(key))}>
              {MODELOS.find((m) => m.key === key)!.label}
            </ChipCategoria>
          ))}
        </ScrollView>

        <ScrollView
          ref={listaRef}
          style={[styles.sangria, styles.rolagem]}
          contentContainerStyle={styles.blocos}
          nestedScrollEnabled
          scrollEnabled={!arrastando}
          scrollEventThrottle={16}
          onScroll={(e) => { rolagem.current.y = e.nativeEvent.contentOffset.y; }}
          onLayout={(e) => { rolagem.current.visivel = e.nativeEvent.layout.height; }}
          onContentSizeChange={(_w, h) => { rolagem.current.conteudo = h; }}
        >
          {rascunho.map(({ key, visible: ligado }) => {
            const rotulo = HOME_BLOCK_LABELS[key];
            const emUso = arrastando === key || escolhido === key;
            return (
              <View
                key={key}
                onLayout={(e) => { alturas.current[key] = e.nativeEvent.layout.height; }}
                style={[styles.cartao, emUso && styles.cartaoEmUso, alvo === key && styles.cartaoAlvo]}
              >
                <View style={styles.linha}>
                  {/* Só a alça arrasta. Em qualquer outro ponto o dedo rola a lista. */}
                  <View
                    {...responderDe(key).panHandlers}
                    accessible
                    focusable
                    accessibilityRole="button"
                    accessibilityLabel={`Reordenar ${rotulo}`}
                    accessibilityHint="Arraste para mover, ou toque aqui e depois na alça de outro bloco."
                    accessibilityState={{ selected: escolhido === key }}
                    accessibilityActions={[
                      { name: 'activate' },
                      { name: 'moveUp', label: `Mover ${rotulo} para cima` },
                      { name: 'moveDown', label: `Mover ${rotulo} para baixo` },
                    ]}
                    onAccessibilityAction={({ nativeEvent: { actionName } }) => {
                      if (actionName === 'activate') aoTocarNaAlca(key);
                      else mover(key, actionName === 'moveUp' ? -1 : 1);
                    }}
                    {...(Platform.OS === 'web' ? {
                      onKeyDown: (e: { key: string; preventDefault: () => void }) => {
                        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') mover(key, e.key === 'ArrowUp' ? -1 : 1);
                        else if (e.key === 'Enter' || e.key === ' ') aoTocarNaAlca(key);
                        else return;
                        e.preventDefault();
                      },
                    } as object : null)}
                    style={[
                      styles.alca,
                      emUso && styles.alcaEmUso,
                      Platform.OS === 'web' ? ({ cursor: arrastando === key ? 'grabbing' : 'grab', touchAction: 'none' } as object) : null,
                    ]}
                  >
                    <Ionicons name="reorder-two-outline" size={22} color={emUso ? theme.paper : theme.inkFaint} />
                  </View>
                  <View style={styles.rotuloComIcone}>
                    <View style={styles.icone}>
                      <IconeGrana nome={HOME_BLOCK_ICONS[key]} tamanho={18} cor={ligado ? theme.accent2 : theme.inkFaint} />
                    </View>
                    <Text style={[styles.rotulo, !ligado && styles.apagado]}>{semViuva(rotulo)}</Text>
                  </View>
                  <ToggleSwitch value={ligado} onToggle={() => alternar(key)} label={`Mostrar ${rotulo}`} />
                </View>
                <Text style={[styles.resumo, styles.descricao, !ligado && styles.apagado]}>{semViuva(HOME_BLOCK_DESCRIPTIONS[key])}</Text>
              </View>
            );
          })}
        </ScrollView>

        {falhou && <Text accessibilityRole="alert" style={styles.resumo}>
          {semViuva('Não foi possível salvar. A Início continua como estava.')}
        </Text>}
        <AppPressable disabled={concluindo} onPress={concluir} accessibilityRole="button" style={styles.botao}>
          <Text style={styles.acao} numberOfLines={1}>
            {concluindo ? 'Salvando…' : falhou ? 'Tentar novamente' : 'Concluir personalização'}
          </Text>
        </AppPressable>
      </Sheet>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  fechar: { width: touchTarget, height: touchTarget, marginRight: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
  /* De uma borda à outra do painel: o recuo do Sheet vira padding do conteúdo,
     e a faixa lateral também rola. */
  sangria: { marginHorizontal: -spacing.xl, flexGrow: 0, flexShrink: 0 },
  rolagem: { flexShrink: 1 },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.xl },
  blocos: { gap: FRESTA_DOS_CARTOES, paddingHorizontal: spacing.xl },
  // `solid` explícito: no Android a borda tracejada do destino não volta sozinha.
  cartao: { borderStyle: 'solid', gap: spacing.xs, padding: spacing.sm,
    borderRadius: radius.md, borderWidth: 1, borderColor: theme.rule, backgroundColor: theme.paper },
  cartaoEmUso: { opacity: 0.6 },
  /* A borda passa de 1 para 2 e o respiro cede 1, para nada refluir. */
  cartaoAlvo: { borderWidth: 2, borderColor: theme.accent2, borderStyle: 'dashed', padding: spacing.sm - 1 },
  alca: { width: touchTarget, height: touchTarget, marginRight: -spacing.sm, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  alcaEmUso: { backgroundColor: theme.accent2 },
  linha: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rotuloComIcone: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.icone },
  icone: { flexShrink: 0 },
  /* Na largura toda do cartão, alinhada com o traço da alça. */
  descricao: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  apagado: { color: theme.inkFaint },
  painel: { gap: spacing.md },
  lista: { gap: spacing.sm },
  opcao: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md,
    borderRadius: radius.lg, borderWidth: 1, borderColor: theme.rule },
  hover: { borderColor: theme.ruleStrong, backgroundColor: theme.hover },
  ativa: { borderColor: theme.accent2, backgroundColor: theme.hover },
  miniatura: { width: '22%', maxWidth: 84, aspectRatio: 1, padding: spacing.xs,
    backgroundColor: theme.paper, borderRadius: radius.sm, gap: 3 },
  faixa: { flex: 1, flexDirection: 'row', gap: 3 },
  bloco: { borderRadius: 2, backgroundColor: theme.ruleStrong },
  saldo: { backgroundColor: theme.accent2 },
  textos: { flex: 1, minWidth: 0, gap: spacing.xs },
  nome: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs },
  titulo: { fontFamily: fonts.regular, fontSize: type.titulo, letterSpacing: tracking.titulo, color: theme.ink, flexShrink: 1 },
  rotulo: { fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, color: theme.ink, flexShrink: 1 },
  menta: { color: theme.accent2 },
  resumo: { fontFamily: fonts.light, fontSize: type.legenda, letterSpacing: tracking.pequeno, lineHeight: lh(type.legenda, 'apoio'), color: theme.inkSoft },
  botao: { borderRadius: radius.lg, backgroundColor: theme.accent2, minHeight: touchTarget,
    justifyContent: 'center', alignItems: 'center' },
  botaoHover: { backgroundColor: theme.ink },
  acao: { fontFamily: fonts.regular, fontSize: type.apoio, letterSpacing: tracking.rotulo, color: theme.paper },
});
