import { useSession } from '@/lib/auth-context';
import { useEntitlement } from '@/lib/entitlement-context';
import { ROTA_INICIO } from '@/lib/rota-inicio';

/**
 * Para onde mandar quem já entrou, seguindo as guardas de app/_layout.tsx.
 *
 * Nunca '/': o endereço resolve para a landing (`index`), que fecha com sessão
 * aberta, e o roteador ignora calado a ida para rota fechada. O toque parecia
 * não fazer nada.
 *
 * `null` quer dizer "sem sessão" ou "o acesso ainda não respondeu"; cada tela
 * decide o que fazer nesses dois casos.
 */
export function useDestinoDaSessao() {
  const { session, emRecuperacao } = useSession();
  const { estado } = useEntitlement();
  if (!session) return null;
  if (emRecuperacao) return '/nova-senha' as const;
  if (!estado) return null;
  return estado.allowed ? ROTA_INICIO : '/assinar' as const;
}
