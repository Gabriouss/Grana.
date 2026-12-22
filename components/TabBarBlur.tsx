import { useLayoutEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { BlurView } from 'expo-blur';
import type { TabBlurRef } from './TabBlurTarget';

const INTENSIDADE = 45;

/** Uma camada de desfoque presa a um alvo. O desfoque fica SEMPRE ligado
 * (decisão do Gabriel, 21/12/2026): nada aqui desmonta, pausa ou espera quadro
 * por trava, segundo plano ou troca de tela.
 *
 * O expo-blur recria o desfoque ao receber o alvo e apaga o desenho anterior,
 * mas não pede para a camada se redesenhar: ela ficava nítida até algo a mexer
 * por acaso (0,1 a 1,1 s no vídeo do Gabriel). O alvo entra no `componentDidMount`
 * ou `DidUpdate` do BlurView; o efeito daqui roda logo depois, no mesmo commit,
 * e muda a intensidade em um valor invisível, que obriga o redesenho. */
export default function TabBarBlur({ target, visivel = true }: { target: TabBlurRef | null; visivel?: boolean }) {
  const ultimo = useRef<TabBlurRef | null>(null);
  if (target?.current) ultimo.current = target;
  const alvo = ultimo.current;
  const [acordado, setAcordado] = useState<unknown>(null);
  useLayoutEffect(() => { setAcordado(alvo?.current ?? null); }, [alvo]);
  // Só antes de existir a primeira tela: não há o que borrar.
  if (Platform.OS === 'android' && !alvo) return null;
  /* `dark` pinta um véu cinza #191919 a ~31% por cima do desfoque e deixa o
     petróleo com cara de preto acinzentado. O material escuro "chrome" vela
     com preto puro (só escurece, sem tirar o matiz); a tinta petróleo da
     CamadaVidro devolve o verde por cima. */
  return <BlurView
    intensity={Platform.OS === 'android' && acordado !== alvo?.current ? INTENSIDADE - 0.1 : INTENSIDADE}
    tint="systemChromeMaterialDark" blurReductionFactor={4} collapsable={false}
    style={[StyleSheet.absoluteFill, { display: visivel ? 'flex' : 'none' }]}
    blurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
    blurTarget={Platform.OS === 'android' ? alvo ?? undefined : undefined} />;
}

/** O desfoque da barra: uma camada fixa por aba já aberta, e a troca de aba só
 * escolhe qual aparece. Trocar o alvo de uma camada única recriava o desfoque a
 * cada toque e deixava um ouvinte de desenho preso por troca. Enquanto a tela
 * nova não publica o alvo, a camada anterior continua à vista.
 *
 * As outras saem do desenho com `display: 'none'`, não com `opacity: 0`: o
 * Android borra a tela inteira de cada camada transparente a cada quadro, e seis
 * camadas dobravam o gasto do app parado (medido em 22/12/2026). */
export function BlurDasAbas({ alvos, ativa }: { alvos: Record<string, TabBlurRef>; ativa: string }) {
  const ultima = useRef(ativa);
  if (alvos[ativa]) ultima.current = ativa;
  if (Platform.OS !== 'android') return <TabBarBlur target={null} />;
  const chaves = Object.keys(alvos);
  const visivel = alvos[ultima.current] ? ultima.current : chaves[chaves.length - 1];
  return <>{chaves.map(chave => <TabBarBlur key={chave} target={alvos[chave]} visivel={chave === visivel} />)}</>;
}
