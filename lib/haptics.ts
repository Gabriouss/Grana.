import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/* expo-haptics não tem efeito na web (nem vibração física confiável para
   simular). No celular, dispara sem bloquear o fluxo e evita vibração dupla
   quando dois callbacks do mesmo gesto confirmam em seguida. */
const COOLDOWN_MS = 120;
let ultimoDisparo = 0;

function safe(fn: () => Promise<unknown>, protegerDuplo = false): void {
  if (Platform.OS === 'web') return;
  if (protegerDuplo) {
    const agora = Date.now();
    if (agora - ultimoDisparo < COOLDOWN_MS) return;
    ultimoDisparo = agora;
  }
  fn().catch(() => {});
}

/** Confirmação com dinheiro: salvar lançamento, pagar conta/fatura, guardar em cofrinho. */
export function hapticSuccess(): void {
  safe(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), true);
}

const INTERVALO_SELECAO_MS = 50;
let ultimaSelecao = 0;

/** Seleção: o tique mais curto do sistema, ao tocar botão fixo, aba, chip ou seta. */
export function hapticSelection(): void {
  const agora = Date.now();
  if (agora - ultimaSelecao < INTERVALO_SELECAO_MS) return;
  ultimaSelecao = agora;
  safe(() => Haptics.selectionAsync());
}

/** Toque leve para ações reversíveis de baixo impacto (ex.: reabrir conta paga). */
export function hapticTap(): void {
  safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/** Ação destrutiva confirmada (excluir lançamento, conta, parcela ou cartão). */
export function hapticDelete(): void {
  safe(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium), true);
}
