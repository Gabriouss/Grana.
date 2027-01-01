// Helpers de segurança e resiliência de rede compartilhados entre Edge
// Functions — extraídos porque as quatro/três cópias eram byte-idênticas
// (timingSafeEqual, fetchComTimeout) e uma correção aplicada só num lado
// deixaria as outras cópias com o mesmo defeito.

// Blocos de 512 cobrem inclusive os 500 caracteres aceitos pela Cakto.
// Compara todo o bloco e o comprimento (inclusive se houver NUL no fim).
export function timingSafeEqual(a: string, b: string): boolean {
  const largura = Math.ceil(Math.max(1, a.length, b.length) / 512) * 512;
  const esquerda = a.padEnd(largura, '\0');
  const direita = b.padEnd(largura, '\0');
  let diff = a.length ^ b.length;
  for (let i = 0; i < largura; i++) diff |= esquerda.charCodeAt(i) ^ direita.charCodeAt(i);
  return diff === 0;
}

export async function fetchComTimeout(url: string, init: RequestInit = {}, timeoutMs = 30_000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/** Janela deslizante em memória — best-effort, não confiável entre isolates. */
export function criarRateLimiter(janelaMs: number, maxPorJanela: number, maxChaves = 2048) {
  if (!Number.isSafeInteger(maxChaves) || maxChaves < 1) throw new RangeError('maxChaves inválido');
  const usoRecente = new Map<string, number[]>();
  return (userId: string): boolean => {
    const agora = Date.now();
    // Reinserir no fim ordena pelo último uso. As expiradas ficam sempre no início.
    for (const [chave, tempos] of usoRecente) {
      if (agora - tempos[tempos.length - 1] < janelaMs) break;
      usoRecente.delete(chave);
    }
    const anteriores = (usoRecente.get(userId) ?? []).filter((t) => agora - t < janelaMs);
    usoRecente.delete(userId);
    if (usoRecente.size >= maxChaves) usoRecente.delete(usoRecente.keys().next().value!);
    // Até as tentativas bloqueadas contam, mas só as N mais recentes importam.
    const excedeu = anteriores.length >= maxPorJanela;
    if (excedeu) anteriores.shift();
    anteriores.push(agora);
    usoRecente.set(userId, anteriores);
    return excedeu;
  };
}
