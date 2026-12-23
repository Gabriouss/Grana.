import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { TEMPO } from '@/lib/motion';
import { usePresenca } from '@/lib/presenca';
import { theme, radius, spacing, fonts, type, touchTarget, tracking, vidro } from '@/lib/theme';
import { formatMonthYear } from '@/lib/format';
import { useModalAccessibility } from '@/lib/modal-accessibility';
import AppPressable from './AppPressable';
import AppModal from './AppModal';
import TransicaoMes from './TransicaoMes';
import CamadaVidro from './CamadaVidro';
import IconeGrana from './IconeGrana';
import { ALTURA_CABECALHO } from './HeaderAction';

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const LARGURA_PAINEL = 336;

/** Chave `AAAA-MM` (mês de 1 a 12) dos meses que têm lançamento. */
export function chaveDoMes(ano: number, mes: number): string {
  return `${ano}-${String(mes + 1).padStart(2, '0')}`;
}

/** Próximo índice de foco na grade 3x4 para uma seta; atravessa o ano. */
export function moverNaGrade(ano: number, mes: number, tecla: string): { ano: number; mes: number } | null {
  const passo = tecla === 'ArrowLeft' ? -1 : tecla === 'ArrowRight' ? 1 : tecla === 'ArrowUp' ? -3 : tecla === 'ArrowDown' ? 3 : 0;
  if (!passo) return null;
  const total = ano * 12 + mes + passo;
  return { ano: Math.floor(total / 12), mes: ((total % 12) + 12) % 12 };
}

export type SeletorMesCompactoProps = {
  year: number;
  month: number;
  onChange: (year: number, month: number) => void;
  anoAtual: number;
  mesAtual: number;
  rotulo: string;
  mode: 'month' | 'invoice';
  anteriorDesabilitado: boolean;
  proximoDesabilitado: boolean;
  mesesComLancamento?: ReadonlySet<string>;
  /** Espaço abaixo do botão; a Início aproxima o botão do primeiro bloco. */
  margemInferior?: number;
  /** Na faixa do topo: 36 de altura, como os botões vizinhos, e sem margem. */
  noCabecalho?: boolean;
};

/**
 * Seletor de mês da web larga (fase 3, 07/12/2026, Opção 1 aprovada pelo
 * Gabriel). Um botão compacto "Dezembro 2026 ▾" no lugar da barra larga com
 * setas; o clique abre, colada ao botão, a grade dos 12 meses com troca de
 * ano e "Ir para o mês atual". Teclado: setas andam na grade (e atravessam o
 * ano), Enter escolhe, Escape fecha e o foco volta ao botão. Celular segue com
 * o `MonthSelector` de setas. Abre ancorado ao botão gatilho (85ms entrada / 68ms saída com
 * `UI_OUT`), rotaciona o chevron suavemente e preserva navegação na grade por
 * setas, Enter, Escape e devolução de foco ao gatilho.
 */
export default function SeletorMesCompacto({
  year, month, onChange, anoAtual, mesAtual, rotulo, mode,
  anteriorDesabilitado, proximoDesabilitado, mesesComLancamento, margemInferior, noCabecalho = false,
}: SeletorMesCompactoProps) {
  const [aberto, setAberto] = useState(false);
  const [anoVisivel, setAnoVisivel] = useState(year);
  const [focoMes, setFocoMes] = useState<number | null>(null);
  const [ancora, setAncora] = useState<{ top: number; left: number; origemX: number } | null>(null);
  const botaoRef = useRef<View>(null);
  const painelRef = useRef<View>(null);
  const { width } = useWindowDimensions();
  const fechar = () => setAberto(false);
  const { presente, progresso, reduzir } = usePresenca(aberto, TEMPO.menu);
  useModalAccessibility(painelRef, aberto, fechar);

  const selecionado = year * 12 + month;
  const desabilitado = (ano: number, mes: number) => {
    const alvo = ano * 12 + mes;
    return (anteriorDesabilitado && alvo < selecionado) || (proximoDesabilitado && alvo > selecionado);
  };

  function abrir() {
    setAnoVisivel(year);
    setFocoMes(month);
    const no = botaoRef.current;
    if (!no) return setAberto(true);
    no.measureInWindow((x, y, w, h) => {
      const left = Math.max(spacing.md, Math.min(x, width - LARGURA_PAINEL - spacing.md));
      const origemX = Math.max(16, Math.min(LARGURA_PAINEL - 16, Math.round(x + (w || 96) / 2 - left)));
      setAncora({ top: y + h + spacing.sm, left, origemX });
      setAberto(true);
    });
  }

  function escolher(ano: number, mes: number) {
    if (desabilitado(ano, mes)) return;
    setAberto(false);
    if (ano !== year || mes !== month) onChange(ano, mes);
  }

  /* O hook de acessibilidade põe o foco no primeiro controle do painel; aqui
     ele vai para o mês escolhido (ou para onde as setas levaram). Só ao abrir
     e quando as setas mudam o mês: trocar o ano pelos botões do topo deixa o
     foco no botão, para um segundo Enter avançar mais um ano em vez de
     escolher o mês (auditoria M3). Toda seta muda o mês, inclusive ao
     atravessar o ano, então o ano não precisa estar nas dependências. */
  useEffect(() => {
    if (!aberto || focoMes === null || typeof document === 'undefined') return;
    const t = setTimeout(() => {
      const painel = painelRef.current as unknown as HTMLElement | null;
      painel?.querySelector<HTMLElement>(`[data-mes="${focoMes}"]`)?.focus({ preventScroll: true });
    }, 30);
    return () => clearTimeout(t);
  }, [aberto, focoMes]);

  useEffect(() => {
    if (!aberto || typeof document === 'undefined') return;
    const aoTeclar = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      const mesDoAlvo = alvo?.getAttribute?.('data-mes');
      if (mesDoAlvo == null) return;
      const mes = Number(mesDoAlvo);
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        escolher(anoVisivel, mes);
        return;
      }
      const destino = moverNaGrade(anoVisivel, mes, e.key);
      if (!destino) return;
      e.preventDefault();
      setAnoVisivel(destino.ano);
      setFocoMes(destino.mes);
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  });

  const irParaAtual = mode === 'invoice' ? 'Ir para a fatura atual' : 'Ir para o mês atual';
  const CaixaAnimada = Animated?.View ?? View;
  const escala = !reduzir && progresso?.interpolate
    ? progresso.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] })
    : null;
  const giro = !reduzir && progresso?.interpolate
    ? progresso.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] })
    : aberto ? '180deg' : '0deg';

  return (
    <>
      <View ref={botaoRef} collapsable={false} style={[styles.ancoraBotao, margemInferior !== undefined && { marginBottom: margemInferior }, noCabecalho && styles.ancoraNoCabecalho]}>
        <AppPressable
          onPress={() => (aberto ? fechar() : abrir())}
          accessibilityRole="button"
          accessibilityLabel={`${rotulo}. Escolher ${mode === 'invoice' ? 'fatura' : 'mês'}`}
          accessibilityState={{ expanded: aberto }}
          scaleOnPress={false}
          style={({ hovered }) => [styles.botao, noCabecalho && styles.botaoNoCabecalho, hovered && styles.botaoHover]}
        >
          <TransicaoMes ano={year} mes={month}>
            <Text style={styles.botaoTexto}>{rotulo}</Text>
          </TransicaoMes>
          <CaixaAnimada style={{ transform: [{ rotate: giro }] }}>
            <IconeGrana nome="expandir" tamanho={14} cor={theme.inkFaint} />
          </CaixaAnimada>
        </AppPressable>
      </View>
      {presente && (
        <AppModal visible transparent animationType="none" onRequestClose={fechar}>
          <Pressable style={StyleSheet.absoluteFill} onPress={fechar} accessible={false} />
          <CaixaAnimada
            ref={painelRef}
            pointerEvents={aberto ? 'auto' : 'none'}
            style={[
              styles.painel,
              ancora ? { top: ancora.top, left: ancora.left } : styles.painelSemAncora,
              Platform.OS !== 'web' && progresso ? { opacity: progresso } : null,
              escala ? { transform: [{ scale: escala }] } : null,
              Platform.OS === 'web'
                ? ({ transformOrigin: ancora ? `${ancora.origemX}px top` : 'left top' } as object)
                : null,
            ]}
            accessibilityViewIsModal
            accessibilityLabel={mode === 'invoice' ? 'Escolher fatura' : 'Escolher mês'}
            role="dialog"
            focusable
          >
            {/* Vidro B flutuante como camada irmã, ao fundo da grade. */}
            <CamadaVidro raio={vidro?.raioFlutuante ?? 18} nativo="janela" borda={vidro?.bordaSutil} />
            <View style={styles.anoLinha}>
              <AppPressable
                accessibilityRole="button"
                accessibilityLabel="Ano anterior"
                scaleOnPress={false}
                style={({ hovered }) => [styles.anoSeta, hovered && styles.hover]}
                onPress={() => setAnoVisivel((a) => a - 1)}
              >
                <IconeGrana nome="voltar" tamanho={18} cor={theme.inkSoft} />
              </AppPressable>
              <Text style={styles.anoTexto} accessibilityRole="header">{anoVisivel}</Text>
              <AppPressable
                accessibilityRole="button"
                accessibilityLabel="Próximo ano"
                scaleOnPress={false}
                style={({ hovered }) => [styles.anoSeta, hovered && styles.hover]}
                onPress={() => setAnoVisivel((a) => a + 1)}
              >
                <IconeGrana nome="avancar" tamanho={18} cor={theme.inkSoft} />
              </AppPressable>
            </View>

            <View style={styles.grade}>
              {MESES_CURTOS.map((curto, mes) => {
                const ehSelecionado = anoVisivel === year && mes === month;
                const ehAtual = anoVisivel === anoAtual && mes === mesAtual;
                const temDado = mesesComLancamento?.has(chaveDoMes(anoVisivel, mes)) ?? false;
                const off = desabilitado(anoVisivel, mes);
                return (
                  <AppPressable
                    key={curto}
                    {...({ dataSet: { mes: String(mes) } } as object)}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatMonthYear(anoVisivel, mes)}${ehAtual ? ', atual' : ''}${temDado ? ', com lançamentos' : ''}`}
                    accessibilityState={{ selected: ehSelecionado, disabled: off }}
                    disabled={off}
                    scaleOnPress={false}
                    style={({ hovered }) => [
                      styles.mes,
                      hovered && !ehSelecionado && !off && styles.hover,
                      ehAtual && !ehSelecionado && styles.mesAtual,
                      ehSelecionado && styles.mesSelecionado,
                      off && styles.mesDesligado,
                    ]}
                    onPress={() => escolher(anoVisivel, mes)}
                  >
                    <Text style={[styles.mesTexto, ehSelecionado && styles.mesTextoSelecionado]}>{curto}</Text>
                    {temDado && <View style={[styles.ponto, styles.pontoNaGrade, ehSelecionado && styles.pontoSelecionado]} />}
                  </AppPressable>
                );
              })}
            </View>

            <View style={styles.rodape}>
              {mesesComLancamento ? (
                <View style={styles.legenda}>
                  <View style={styles.ponto} />
                  <Text style={styles.legendaTexto}>tem lançamentos</Text>
                </View>
              ) : <View />}
              <AppPressable
                accessibilityRole="button"
                scaleOnPress={false}
                style={({ hovered }) => [styles.irAtual, hovered && styles.hover]}
                onPress={() => escolher(anoAtual, mesAtual)}
              >
                <Text style={styles.irAtualTexto}>{irParaAtual}</Text>
              </AppPressable>
            </View>
          </CaixaAnimada>
        </AppModal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  ancoraBotao: { alignSelf: 'flex-start', marginBottom: spacing.md },
  ancoraNoCabecalho: { alignSelf: 'center', marginBottom: 0 },
  botaoNoCabecalho: { height: ALTURA_CABECALHO },
  botao: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: touchTarget,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: theme.paperSelected,
  },
  botaoHover: { backgroundColor: theme.hover },
  botaoTexto: { color: theme.ink, fontSize: type.corpo, letterSpacing: tracking.corpo, fontFamily: fonts.regular },
  painel: {
    position: 'absolute',
    width: LARGURA_PAINEL,
    /* Fundo, borda, sombra e desfoque moram na `CamadaVidro` irmã. */
    borderRadius: vidro?.raioFlutuante ?? 18,
    padding: spacing.md,
  },
  painelSemAncora: { top: 120, left: 260 },
  anoLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  anoSeta: { width: touchTarget, height: touchTarget, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  anoTexto: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  hover: { backgroundColor: theme.hover },
  grade: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mes: {
    width: (LARGURA_PAINEL - spacing.md * 2 - 2 - 12) / 3,
    height: touchTarget,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  mesAtual: { borderColor: theme.ruleStrong },
  mesSelecionado: { backgroundColor: theme.itemFlutuanteAtivoFundo ?? 'rgba(31,169,141,0.10)', borderColor: theme.itemFlutuanteAtivoBorda ?? 'rgba(174,255,227,0.36)' },
  mesDesligado: { opacity: 0.35 },
  mesTexto: { color: theme.inkSoft, fontSize: type.apoio, letterSpacing: tracking.rotulo, fontFamily: fonts.regular },
  mesTextoSelecionado: { color: theme.accent2 },
  ponto: { width: 4, height: 4, borderRadius: 2, backgroundColor: theme.accent },
  pontoNaGrade: { position: 'absolute', bottom: 6 },
  pontoSelecionado: { backgroundColor: theme.accent2 },
  rodape: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.rule,
  },
  legenda: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendaTexto: { color: theme.inkFaint, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.light },
  irAtual: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radius.sm },
  irAtualTexto: { color: theme.accent2, fontSize: type.legenda, letterSpacing: tracking.pequeno, fontFamily: fonts.regular },
});
