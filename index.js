/* Entrada do app.
 *
 * Existe (em vez de apontar `main` direto pra `expo-router/entry`) por causa
 * do widget Android de lançamento por voz: quando o Android inicia a tarefa
 * headless com o app fechado, ele carrega este bundle e procura uma tarefa
 * chamada `GranaVoiceTask` JÁ REGISTRADA. Registro feito dentro de um
 * componente chegaria tarde demais — não existe árvore React montada nesse
 * momento.
 *
 * O import do router vem depois, e continua sendo quem monta o app normal.
 *
 * Na web, `endereco-publico` limpa o endereço da landing antes do router: ele
 * guarda o endereço que leu na abertura e o regrava em seguida. */
import './lib/widget-voz-task';
import './lib/endereco-publico';
import 'expo-router/entry';
