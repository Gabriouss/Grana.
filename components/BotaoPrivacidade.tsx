import { usePrivacy } from '@/lib/privacy-context';
import HeaderAction from './HeaderAction';
import ToggleSwitch from './ToggleSwitch';

type Aviso = { onAviso?: (mensagem: string) => void };

/**
 * Olho do cabeçalho: oculta e mostra os valores (22/12/2026).
 *
 * Lê o modo privacidade aqui dentro, como a `WalletPill` lê a carteira. Com a
 * leitura na tela, cada toque desenhava a tela inteira antes de os valores
 * sumirem (no Pixel_8, de 400 a 530 ms).
 */
export default function BotaoPrivacidade({ onAviso }: Aviso) {
  const { hidden, toggle } = usePrivacy();
  return (
    <HeaderAction
      icon={hidden ? 'eye-off-outline' : 'eye-outline'}
      onPress={() => {
        toggle();
        onAviso?.(hidden ? 'Valores visíveis' : 'Valores ocultos');
      }}
      accessibilityLabel={hidden ? 'Mostrar valores' : 'Ocultar valores'}
    />
  );
}

/** A mesma escolha em forma de chave, para o Perfil e a janela de carteiras. */
export function ChavePrivacidade({ onAviso, label }: Aviso & { label: string }) {
  const { hidden, toggle } = usePrivacy();
  return (
    <ToggleSwitch
      value={hidden}
      onToggle={() => {
        toggle();
        onAviso?.(hidden ? 'Valores visíveis' : 'Valores ocultos');
      }}
      label={label}
    />
  );
}
