import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { Dimensions, Platform, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

type PrivacyContextValue = { hidden: boolean; toggle: () => void };

const PrivacyContext = createContext<PrivacyContextValue | null>(null);
/* Contexto SEPARADO de propósito: um provider do mesmo contexto por dentro não
   isola nada no React 19, que propaga a mudança do de fora para todos os
   leitores abaixo, inclusive os cobertos pelo de dentro (medido em 22/12/2026). */
const CenaContext = createContext<PrivacyContextValue | null>(null);
const BlocoContext = createContext<PrivacyContextValue | null>(null);

const CHAVE = 'grana_privacy_hidden';

/**
 * Na web, lida de forma SÍNCRONA do localStorage antes da primeira pintura —
 * um `useState(false)` seguido de `AsyncStorage.getItem` num `useEffect`
 * deixaria os valores reais visíveis por um instante a cada F5, exatamente o
 * vazamento que a pessoa está tentando evitar ao ativar o modo privacidade.
 * No nativo não existe "reload" de página, então a leitura assíncrona do
 * AsyncStorage no efeito abaixo é inofensiva.
 */
function lerInicial(): boolean {
  if (Platform.OS !== 'web') return false;
  try {
    return globalThis.localStorage?.getItem(CHAVE) === '1';
  } catch {
    return false;
  }
}

/** Resolve quando a preferência já foi lida: antes disso, no nativo, `hidden`
    ainda é o `false` inicial. Quem mostra valor guardado no aparelho espera por
    ela; se a leitura falhar, fica pendente e o valor guardado não aparece. */
let avisarPrivacidadeLida = () => {};
export const privacidadeConhecida: Promise<void> = Platform.OS === 'web'
  ? Promise.resolve() : new Promise((resolve) => { avisarPrivacidadeLida = resolve; });

export function usePrivacy() {
  /* `use` condicional: o leitor só depende do mais próximo (bloco, aba, app). */
  const value = use(BlocoContext) ?? use(CenaContext) ?? use(PrivacyContext);
  if (!value) throw new Error('usePrivacy precisa estar dentro de um <PrivacyProvider />');
  return value;
}

export function PrivacyProvider({ children }: PropsWithChildren) {
  const [hidden, setHiddenState] = useState(lerInicial);
  /* Estado mais recente sem depender do desenho: `toggle` fica estável e dois
     toques seguidos alternam certo. */
  const atual = useRef(hidden);

  useEffect(() => {
    if (Platform.OS === 'web') return; // já leu de forma síncrona em lerInicial()
    AsyncStorage.getItem(CHAVE).then((v) => {
      if (v === '1') {
        atual.current = true;
        setHiddenState(true);
      }
      avisarPrivacidadeLida();
    });
  }, []);

  const toggle = useCallback(() => {
    const value = !atual.current;
    atual.current = value;
    setHiddenState(value);
    if (Platform.OS === 'web') {
      try {
        globalThis.localStorage?.setItem(CHAVE, value ? '1' : '0');
      } catch {
        // Sem acesso ao localStorage, a preferência só não sobrevive a um reload — não crítico.
      }
    } else {
      /* Depois do desenho (22/12/2026): gravar não disputa o quadro do toque.
         Falha aqui só faz a preferência não sobreviver a reabrir o app. */
      setTimeout(() => { AsyncStorage.setItem(CHAVE, value ? '1' : '0').catch(() => {}); }, 0);
    }
  }, []);
  const valor = useMemo(() => ({ hidden, toggle }), [hidden, toggle]);

  return <PrivacyContext value={valor}>{children}</PrivacyContext>;
}

/**
 * MOSTRAR os valores acontece por ordem de quem está na tela (22/12/2026). As
 * telas visitadas continuam montadas atrás da atual, e todas trocavam no mesmo
 * toque: a Início escondida segurava o olho do Crédito.
 *
 * A cena em foco troca na hora; as outras, logo depois, uma de cada vez. Quem
 * voltar antes disso já encontra a tela certa: ao ganhar foco, a cena assume o
 * estado atual no mesmo desenho.
 *
 * OCULTAR nunca espera: com o modo ligado, nenhum valor real pode continuar na
 * árvore, nem em tela de trás, nem abaixo da dobra. Não crie atraso ali.
 */
const ESPERA_CENA_FORA = 400;

export function PrivacidadeDaCena({ ativa, indice = 0, children }: PropsWithChildren<{ ativa: boolean; indice?: number }>) {
  const geral = usePrivacy();
  const [cena, setCena] = useState(geral);
  const naHora = ativa || geral.hidden;
  if (naHora && cena !== geral) setCena(geral);

  useEffect(() => {
    if (naHora || cena === geral) return;
    const id = setTimeout(() => setCena(geral), ESPERA_CENA_FORA + 120 * Math.max(0, indice));
    return () => clearTimeout(id);
  }, [naHora, cena, geral, indice]);

  return <CenaContext value={naHora ? geral : cena}>{children}</CenaContext>;
}

/**
 * O mesmo, por bloco de uma tela comprida: ao mostrar, o que está à vista troca
 * no quadro do toque e o que está fora da tela, no seguinte. Só no nativo; na
 * web a tela inteira troca de uma vez sem peso.
 */
export function PrivacidadeDoBloco({ children }: PropsWithChildren) {
  return Platform.OS === 'web' ? <>{children}</> : <BlocoNativo>{children}</BlocoNativo>;
}

function BlocoNativo({ children }: PropsWithChildren) {
  const geral = usePrivacy();
  const [bloco, setBloco] = useState(geral);
  const caixa = useRef<View>(null);
  if (geral.hidden && bloco !== geral) setBloco(geral);

  useLayoutEffect(() => {
    if (geral.hidden || bloco === geral) return;
    /* Leitura síncrona da nova arquitetura; sem ela, troca na hora. */
    const r = (caixa.current as unknown as { getBoundingClientRect?: () => { top: number; bottom: number } } | null)?.getBoundingClientRect?.();
    if (!r || (r.bottom > 0 && r.top < Dimensions.get('window').height)) { setBloco(geral); return; }
    const id = setTimeout(() => setBloco(geral), 32);
    return () => clearTimeout(id);
  }, [bloco, geral]);

  return (
    <View ref={caixa} collapsable={false}>
      <BlocoContext value={geral.hidden ? geral : bloco}>{children}</BlocoContext>
    </View>
  );
}
