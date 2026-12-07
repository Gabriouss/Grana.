import NumberFlow from '@number-flow/react';

/**
 * Web (fase 2 da web desktop, 07/12/2026): o Livre para gastar e o saldo rolam
 * os dígitos ao trocar de mês ou de carteira, em vez de trocar num corte seco.
 * O NumberFlow (6 KB) herda fonte, tamanho e cor do `<Text>` de fora e, por
 * padrão, respeita "reduzir movimento" do sistema. Na primeira pintura o
 * número já aparece no lugar; só as MUDANÇAS animam.
 *
 * `texto` é o mesmo valor já formatado pelo app. Ele vale quando o número é
 * negativo, porque o app escreve o sinal do seu jeito ("− R$"), e o
 * NumberFlow escreveria "-R$".
 */
const FORMATO = { minimumFractionDigits: 2, maximumFractionDigits: 2 } as const;

export default function NumeroAnimado({ valor, texto }: { valor: number; texto: string }) {
  if (!Number.isFinite(valor) || valor < 0) return <>{texto}</>;
  return (
    <NumberFlow
      value={valor}
      locales="pt-BR"
      format={FORMATO}
      prefix={'R$ '}
      style={{ fontVariantNumeric: 'tabular-nums' }}
    />
  );
}
