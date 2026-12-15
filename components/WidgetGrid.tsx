import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { screenRhythm } from '@/lib/theme';
import { useBreakpoint } from '@/lib/breakpoints';
import { FAIXAS, type HomeBlockKey, type HomePreset } from '@/lib/home-layout';

type Widget = { chave: HomeBlockKey; conteudo: ReactNode };
type Props = { widgets: Widget[]; modelo: HomePreset };

export default function WidgetGrid({ widgets, modelo }: Props) {
  const { colunas } = useBreakpoint();
  const envolver = (w: Widget) => <View key={w.chave}>{w.conteudo}</View>;
  /* Celular: pilha com o mesmo respiro da grade. Antes era um fragmento, e
     como o pai (TransicaoMes) não tem gap, os blocos encostavam (0 px a 360). */
  if (colunas === 1) return <View style={styles.pilha}>{widgets.map(envolver)}</View>;
  if (Platform.OS === 'web' && colunas === 3) return <GradeCss widgets={widgets} modelo={modelo} />;
  return (
    <View style={styles.linha}>
      {Array.from({ length: colunas }, (_, i) => (
        <View key={i} style={styles.coluna}>
          {widgets.filter((_, j) => j % colunas === i).map(envolver)}
        </View>
      ))}
    </View>
  );
}

// Uma funcionalidade desligada cede suas colunas aos vizinhos da mesma faixa.
export function lugaresDoModelo(modelo: HomePreset, ativos: HomeBlockKey[]) {
  return FAIXAS[modelo].map(linha => linha.filter(([key]) => ativos.includes(key)))
    .filter(linha => linha.length)
    .flatMap((linha, faixa) => {
      const total = linha.reduce((soma, [, peso]) => soma + peso, 0);
      return linha.map(([chave, peso]) => ({ chave, faixa, colunas: 12 * peso / total }));
    });
}

function molduraDe(miolo: HTMLElement | null): HTMLElement | null {
  let no = miolo?.firstElementChild as HTMLElement | null;
  for (let nivel = 0; no && nivel < 6; nivel++) {
    if (getComputedStyle(no).borderTopWidth === '1px') return no;
    no = no.firstElementChild as HTMLElement | null;
  }
  return null;
}

/** Conteúdo de um bloco que cresceu além de 8 colunas fica na largura de 8:
    a moldura enche a faixa, mas linhas de lista e de valor não atravessam
    1100 px (adendo 15). Marca o que limitou para desfazer na próxima passada.
    Filho marcado com `data-largura-cheia` (o cabeçalho de Últimos lançamentos,
    com o "Ver todos" na borda direita) não é limitado. */
function limitarConteudo(moldura: HTMLElement | null, limite: number | null) {
  if (!moldura) return;
  for (const filho of Array.from(moldura.children) as HTMLElement[]) {
    if (filho.dataset.limiteGrade) { filho.style.maxWidth = ''; delete filho.dataset.limiteGrade; }
    if (limite !== null && !filho.dataset.larguraCheia && getComputedStyle(filho).position !== 'absolute') {
      filho.style.maxWidth = `${limite}px`;
      filho.dataset.limiteGrade = '1';
    }
  }
}

/** Linhas opcionais de um bloco (marcadas com `dataSet={{ opcionalGrade: '1' }}`
    e escondidas por padrão): dado real que só aparece no espaço que o card
    ganhou ao esticar até a base da faixa, como as próximas contas em Vence
    esta semana e o vencimento de cada fatura (item 16). Nunca aumentam a
    faixa: entram uma a uma, na ordem, enquanto o bloco couber na altura que
    já teria. */
function opcionaisDe(miolo: HTMLElement | null): HTMLElement[] {
  return miolo ? (Array.from(miolo.querySelectorAll('[data-opcional-grade]')) as HTMLElement[]) : [];
}

function alturaNatural(no: HTMLElement | null): number {
  if (!no) return 0;
  return Math.max(no.offsetHeight ?? 0, Math.ceil(no.getBoundingClientRect().height));
}

function GradeCss({ widgets, modelo }: Props) {
  const gradeRef = useRef<View>(null);
  const lugares = lugaresDoModelo(modelo, widgets.map(w => w.chave));
  const chaves = lugares.map(l => l.chave).join('|');
  useEffect(() => {
    const grade = gradeRef.current as unknown as HTMLElement | null;
    if (!grade || typeof ResizeObserver === 'undefined') return;
    // O CSS estica as células. Só a moldura interna e os detalhes opcionais precisam de medida.
    function medir() {
      const celulas = Array.from(grade!.children) as HTMLElement[];
      const miolos = celulas.map(c => c.firstElementChild as HTMLElement);
      const molduras = miolos.map(molduraDe);
      const extras = miolos.map(opcionaisDe);
      for (const m of molduras) if (m) m.style.minHeight = '';
      for (const lista of extras) for (const o of lista) o.style.display = '';
      const oito = (grade!.clientWidth + screenRhythm.gap) * 2 / 3 - screenRhythm.gap;
      molduras.forEach((m, i) => {
        if (!m) return;
        const s = getComputedStyle(m);
        const recuo = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + 2;
        limitarConteudo(m, celulas[i].dataset.bloco === 'lancamentos' ? Math.floor(oito - recuo) : null);
      });
      const limites = celulas.map(c => c.offsetHeight);
      const naturais = miolos.map(alturaNatural);
      const alturas = molduras.map(alturaNatural);
      molduras.forEach((m, i) => {
        const sobra = limites[i] - naturais[i];
        if (!m || sobra <= 0) return;
        for (const o of extras[i]) {
          o.style.display = 'flex';
          if (alturaNatural(miolos[i]) > limites[i]) { o.style.display = ''; break; }
        }
        m.style.minHeight = (alturas[i] + sobra) + 'px';
      });
    }
    let quadro = 0;
    const agendar = () => {
      if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; medir(); });
    };
    const observador = new ResizeObserver(agendar);
    observador.observe(grade);
    Array.from(grade.children).forEach(c => observador.observe(c));
    const mutacoes = new MutationObserver(agendar);
    mutacoes.observe(grade, { childList: true, subtree: true, characterData: true });
    medir();
    return () => {
      cancelAnimationFrame(quadro);
      mutacoes.disconnect();
      observador.disconnect();
    };
  }, [chaves]);

  return (
    <View ref={gradeRef} style={styles.gradeCss}>
      {lugares.map(({ chave, colunas, faixa }) => (
        <View key={chave} {...({ dataSet: { bloco: chave } } as object)}
          style={[styles.celulaCss, { gridColumn: 'span ' + colunas, gridRowStart: faixa + 1 } as any]}>
          <View>{widgets.find(w => w.chave === chave)?.conteudo}</View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  pilha: { gap: screenRhythm.gap },
  linha: { flexDirection: 'row', alignItems: 'flex-start', gap: screenRhythm.gap },
  /* flexBasis 0: colunas de largura igual mesmo com conteúdos de larguras
     naturais diferentes. Sem isso o flex reparte a sobra proporcionalmente ao
     conteúdo e as colunas saem desiguais. */
  coluna: { flex: 1, flexBasis: 0, minWidth: 0, gap: screenRhythm.gap },
  /* `display: grid` e as propriedades `grid*` passam direto para o CSS no
     react-native-web; o tipo do RN não as conhece, daí o `as any`. */
  gradeCss: {
    display: 'grid',
    gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
    gridAutoFlow: 'row',
    columnGap: screenRhythm.gap,
    rowGap: screenRhythm.gap,
    alignItems: 'stretch',
  } as any,
  celulaCss: { width: '100%', minWidth: 0 },
});
