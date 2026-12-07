/**
 * Valor em reais que, na web, rola os dígitos quando muda (ver
 * NumeroAnimado.web.tsx). No app nativo é só o texto já formatado: o
 * NumberFlow é DOM, e o celular não muda nesta fase.
 *
 * Vai sempre DENTRO de um `<Text>`, que dá fonte, tamanho e cor.
 */
export default function NumeroAnimado({ texto }: { valor: number; texto: string }) {
  return <>{texto}</>;
}
