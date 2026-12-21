/* Comparação estrutural para as recargas de foco (21/12/2026). Cada volta a
   uma aba busca de novo os mesmos dados, e cada lista nova, mesmo idêntica,
   fazia a tela inteira desenhar outra vez: medido no Pixel_8, a Início
   desenhava umas 7 vezes por visita, de 90 a 300 ms cada. Com `manterSeIgual`
   o estado só troca quando algum valor mudou de fato; com dado igual o React
   descarta a atualização sem desenhar. */

export function mesmoValor(a: unknown, b: unknown, ignorar?: readonly string[]): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const lb = b as unknown[];
    if (a.length !== lb.length) return false;
    for (let i = 0; i < a.length; i++) if (!mesmoValor(a[i], lb[i])) return false;
    return true;
  }
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set && b instanceof Set) || a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map && b instanceof Map) || a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !mesmoValor(v, b.get(k))) return false;
    return true;
  }
  /* Só objeto simples é comparado campo a campo; instância de classe conta
     como diferente, para nunca esconder uma mudança guardada fora dos campos. */
  const proto = Object.getPrototypeOf(a);
  if (proto !== Object.getPrototypeOf(b) || (proto !== Object.prototype && proto !== null)) return false;
  const oa = a as Record<string, unknown>;
  const ob = b as Record<string, unknown>;
  const chaves = Object.keys(oa).filter((k) => !ignorar?.includes(k));
  const chavesB = Object.keys(ob).filter((k) => !ignorar?.includes(k));
  if (chaves.length !== chavesB.length) return false;
  for (const k of chaves) {
    if (!Object.prototype.hasOwnProperty.call(ob, k)) return false;
    if (!mesmoValor(oa[k], ob[k])) return false;
  }
  return true;
}

/* Para usar como `setX(manterSeIgual(novo))`: devolve o valor anterior quando
   os dois são iguais, e o React não desenha de novo. */
export function manterSeIgual<T>(novo: T, ignorar?: readonly string[]): (anterior: T) => T {
  return (anterior) => (mesmoValor(anterior, novo, ignorar) ? anterior : novo);
}
