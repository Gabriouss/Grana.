import Ionicons from '@expo/vector-icons/Ionicons';
import IconeGrana, { type NomeIconeGrana } from './IconeGrana';

// Apenas a landing: preserva pictogramas sem equivalente no catálogo oficial.
const EQUIVALENTES: Partial<Record<keyof typeof Ionicons.glyphMap, NomeIconeGrana>> = {
  'chevron-down': 'expandir',
  'arrow-down': 'expandir',
  'arrow-forward': 'avancar',
  'receipt-outline': 'recibo',
  'clipboard-outline': 'recibo',
  'cafe-outline': 'cafe',
  'alarm-outline': 'relogio',
  'speedometer-outline': 'limite',
  'trophy-outline': 'trofeu',
  'card-outline': 'credito',
  'chatbubble-ellipses-outline': 'chat',
  'checkmark-circle': 'pago',
  'add': 'novo',
  'repeat': 'repetir',
  'mic': 'voz',
  'camera-outline': 'camera',
  'wallet-outline': 'carteira',
  'pie-chart-outline': 'rosca',
  'airplane': 'viagem',
  'play-circle-outline': 'play',
  close: 'fechar',
  menu: 'menu',
};

export default function IconeLanding({ name, size = 20, color }: {
  name: keyof typeof Ionicons.glyphMap;
  size?: number;
  color?: string;
}) {
  const nome = EQUIVALENTES[name];
  return nome
    ? <IconeGrana nome={nome} tamanho={size} cor={color} />
    : <Ionicons name={name} size={size} color={color} aria-hidden />;
}
