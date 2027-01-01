import { ouvirConsentimento } from './consentimento-marketing';
import { medicaoDaLanding } from './medicao-landing';

/**
 * Liga a medição da landing antes de o pacote do site baixar, que no 4G lento leva vários segundos.
 * `scripts/gerar-medicao.cjs` monta este arquivo à parte, e só o HTML de `/` o carrega.
 * Não roda para quem vai sair da landing: app na tela de início ou sessão salva, como em `grana-espera`.
 */
function abreNoApp(): boolean {
  if ((navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches) return true;
  try {
    return Object.keys(window.localStorage).some(chave => /^sb-.+-auth-token$/.test(chave));
  } catch { return false; } // Sem armazenamento não há sessão salva.
}

if (window.location.pathname === '/' && !abreNoApp()) {
  const medicao = medicaoDaLanding();
  medicao.pixel.sincronizar();
  medicao.clarity.evento('PageView');
  // Até a tela assumir, acompanha a rota e a escolha salva em outra aba, inclusive durante uma nova tentativa.
  const conferir = () => {
    if (medicao.assumida) { clearInterval(vigia); parar(); return; }
    medicao.pixel.sincronizar();
    medicao.clarity.sincronizar();
  };
  const vigia = setInterval(conferir, 250);
  const parar = ouvirConsentimento(conferir);
}
