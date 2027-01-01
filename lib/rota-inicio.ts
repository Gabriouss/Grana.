import { Platform } from 'react-native';

/**
 * O endereço da Início.
 *
 * Na web ela mora em `/inicio`. Até 01/01/2027 dividia `/` com a landing, e o
 * atalho salvo na tela de início do celular guardava `/`: sem sessão, o ícone
 * abria a página de vendas. No app instalado nada muda: a Início segue sendo a
 * primeira tela do grupo `(app)`, e widgets e notificações apontam para ela.
 */
const NA_WEB = Platform.OS === 'web';

export const ROTA_INICIO = NA_WEB ? '/inicio' as const : '/(app)/' as const;
/** Nome da tela da Início dentro das abas. */
export const ABA_INICIO = NA_WEB ? 'inicio' as const : 'index' as const;

/** O nome da aba como as telas a conhecem: a Início é sempre `index`. */
export function nomeDaAba(rota: string): string {
  return rota === ABA_INICIO ? 'index' : rota;
}

/** A página abriu pelo ícone da tela de início, como app web? O script do
 *  `<head>` (app/+html.tsx) faz a mesma pergunta antes de desenhar. */
export function abertoComoApp(): boolean {
  if (!NA_WEB || typeof window === 'undefined') return false;
  if ((window.navigator as Navigator & { standalone?: boolean } | undefined)?.standalone === true) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
}

/* Ao sair da conta o navegador passa pela rota `/` antes de chegar a Entrar.
   Esta marca diz que a chegada a `/` é essa saída, e não uma visita: a página
   de vendas não aparece nem conta visita. Chegar a Entrar apaga a marca, e dali
   em diante `/` volta a ser a página de vendas. */
let saindo = false;
export function marcarSessaoAberta(): void { saindo = NA_WEB; }
export function chegouEmEntrar(): void { saindo = false; }
export function saindoDaConta(): boolean { return saindo; }
