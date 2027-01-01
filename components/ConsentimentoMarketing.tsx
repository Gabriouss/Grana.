import { createElement as h, useEffect, useRef, useState, type CSSProperties } from 'react';
import { fonts, theme } from '@/lib/theme';
import { ABRIR_PREFERENCIAS_MARKETING, VALIDADE_CONSENTIMENTO_MS, consentimentoMarketingAtual, escolherMarketing, lerConsentimento, ouvirConsentimento } from '@/lib/consentimento-marketing';
import { limparCookiesClarity } from '@/lib/clarity';
import { medicaoDaLanding, paginaMedivel } from '@/lib/medicao-landing';
import { limparIdsMeta, type PlanoPixel } from '@/lib/meta-pixel';

const CHECKOUT = 'grana:checkout-marketing';
export function registrarCheckoutMarketing(destino: string, plano: PlanoPixel) {
  try {
    const url = new URL(destino);
    if (url.protocol === 'https:' && (url.hostname === 'pay.cakto.com.br' || url.hostname === 'cakto.com.br')) {
      window.dispatchEvent(new CustomEvent(CHECKOUT, { detail: plano }));
    }
  } catch { /* Cadastro ou URL inválida não são início de checkout. */ }
}

// Copy da Entrega 6 do Beacon; ativação ainda depende da revisão da política.
const TEXTO = 'O Pixel da Meta mede visitas às páginas públicas, a visualização dos preços e o início do checkout. A Meta também pode receber a confirmação da compra da assinatura. A Meta pode receber identificadores do navegador e dados técnicos da conexão. Desligar não impede a navegação nem a compra.';
const RESUMO = 'A Meta mede suas visitas, a visualização dos preços e o início da compra, e pode receber identificadores do navegador e dados técnicos da conexão. Você pode desligar essa medição aqui.';
const botao: CSSProperties = { appearance: 'none', background: theme.paperRaised, color: theme.ink, border: `1px solid ${theme.inkFaint}`, borderRadius: 8, minHeight: 36, padding: '6px 12px', font: 'inherit', cursor: 'pointer', flex: '1 1 90px' };

/** Montado somente em ConteudoWeb, nunca no layout compartilhado ou no app. */
export default function ConsentimentoMarketing() {
  const [aberto, setAberto] = useState(false);
  const [configurar, setConfigurar] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [erro, setErro] = useState('');
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (aberto && configurar) titulo.current?.focus({ preventScroll: true }); }, [aberto, configurar]);

  useEffect(() => {
    // Pode já estar ligada: `medicao-inicial` começa antes de este pacote baixar. Daqui em diante, a tela responde.
    const medicao = medicaoDaLanding();
    medicao.assumida = true;
    medicao.permitido = consentimentoMarketingAtual;
    const { pixel, clarity } = medicao;
    let vencimento: ReturnType<typeof setTimeout>;
    let medindo = false;
    function sincronizar() {
      clearTimeout(vencimento);
      medindo = paginaMedivel();
      let escolha = null;
      try { escolha = lerConsentimento(window.localStorage); } catch { /* Sem storage, segue o padrão ligado. */ }
      // Sem banner (autor, 26/10/2026): o painel só abre pelo link do rodapé, para quem quiser desligar.
      setMarketing(consentimentoMarketingAtual());
      pixel.sincronizar();
      clarity.evento('PageView'); // Sincroniza, e conta a visita uma vez só.
      // O navegador limita setTimeout a ~24 dias; 180 dias direto virariam 1 ms.
      if (escolha) vencimento = setTimeout(sincronizar, Math.min(86400000, Math.max(1, escolha.data + VALIDADE_CONSENTIMENTO_MS - Date.now())));
    }
    const abrir = () => { setAberto(true); setConfigurar(true); setMarketing(consentimentoMarketingAtual()); };
    const checkout = (evento: Event) => {
      const plano = (evento as CustomEvent).detail as PlanoPixel;
      pixel.evento('InitiateCheckout', plano);
      clarity.evento(`InitiateCheckout_${plano}`);
    };
    const alvo = document.getElementById('precos');
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) {
        pixel.evento('ViewContent');
        clarity.evento('ViewContent');
      }
    }, { threshold: 0.25 });
    if (alvo) observer?.observe(alvo);
    const desligar = ouvirConsentimento(sincronizar);
    window.addEventListener(ABRIR_PREFERENCIAS_MARKETING, abrir);
    window.addEventListener(CHECKOUT, checkout);
    document.addEventListener('visibilitychange', sincronizar);
    /* O roteador troca o endereço sem avisar, às vezes depois de montar a página. Assim a medição liga quando
       ele chega a `/` e desliga quando sai. O `popstate` limpa na hora uma âncora trocada com a página aberta. */
    const conferir = () => { if (paginaMedivel() !== medindo) sincronizar(); };
    const vigia = setInterval(conferir, 500);
    window.addEventListener('popstate', conferir);
    sincronizar();
    return () => {
      clearTimeout(vencimento); clearInterval(vigia); desligar(); observer?.disconnect(); pixel.parar(); clarity.parar();
      window.removeEventListener(ABRIR_PREFERENCIAS_MARKETING, abrir);
      window.removeEventListener(CHECKOUT, checkout);
      document.removeEventListener('visibilitychange', sincronizar);
      window.removeEventListener('popstate', conferir);
    };
  }, []);

  function salvar(valor: boolean) {
    if (!valor) {
      limparIdsMeta(window, document);
      limparCookiesClarity(window, document);
    }
    if (!escolherMarketing(valor)) { setErro('Não foi possível guardar sua escolha neste navegador. A medição fica desligada só até você recarregar a página. Tente novamente.'); return; }
    setErro(''); setAberto(false); setConfigurar(false);
    document.getElementById('preferencias-privacidade')?.focus({ preventScroll: true });
  }
  if (!aberto) return null;
  return h('section', { role: 'region', 'aria-label': 'Preferências de privacidade', style: { position: 'fixed', bottom: 16, left: 16, right: 16, marginLeft: 'auto', marginRight: 'auto', zIndex: 10000, maxWidth: configurar ? 640 : 480, maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', boxSizing: 'border-box', background: theme.paper, color: theme.ink, border: `1px solid ${theme.inkFaint}`, borderRadius: 10, padding: '12px 14px', fontFamily: `${fonts.brandLight}, sans-serif`, fontSize: 13, lineHeight: 1.45 } as CSSProperties },
    h('style', null, '.grana-consentimento-acoes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:10px}'),
    h('h2', { ref: titulo, tabIndex: -1, style: { margin: '0 0 4px', fontSize: 15, fontFamily: fonts.brandRegular } }, configurar ? 'Preferências de privacidade' : 'Você decide sobre a medição da Meta'),
    h('p', { style: { margin: 0 } }, RESUMO, ' ', h('span', { style: { color: theme.inkSoft } }, 'Mude depois em Preferências de privacidade, no rodapé. ', h('a', { href: '/privacidade', style: { color: theme.ink, textDecoration: 'underline' } }, 'Política de Privacidade.'))),
    configurar && h('p', { style: { color: theme.inkSoft } }, 'Role as opções abaixo para ler os detalhes.'),
    h('div', { style: configurar ? { maxHeight: '38vh', overflowY: 'auto', paddingBottom: 8 } : undefined },
    configurar && h('div', { style: { marginBottom: 12 } },
      h('p', null, TEXTO),
      h('p', null, 'A medição da Meta e os cookies do Clarity vêm ligados. Desmarque e salve para desligar. Com isso, o Clarity continua medindo a página sem cookies, e os códigos de anúncio do Google e da Meta deixam de acompanhar o link da compra. A navegação e a compra continuam disponíveis.'),
      h('p', null, 'Necessários: sempre ativos para lembrar sua escolha, que fica guardada neste navegador por 180 dias. Depois disso, ou sem acesso ao armazenamento do navegador, a medição volta ligada na próxima visita.'),
      h('label', { style: { display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 } }, h('input', { type: 'checkbox', checked: marketing, onChange: (e) => setMarketing(e.currentTarget.checked) }), 'Medição da Meta e cookies do Clarity'),
      h('button', { type: 'button', style: botao, onClick: () => salvar(marketing) }, 'Salvar minhas escolhas')),
    erro && h('p', { role: 'alert' }, erro)),
    h('div', { className: 'grana-consentimento-acoes' },
      h('button', { type: 'button', style: botao, onClick: () => salvar(false) }, 'Desligar'),
      h('button', { type: 'button', style: botao, onClick: () => salvar(true) }, 'Manter ligado'),
      h('button', { type: 'button', className: 'grana-consentimento-configurar', style: botao, onClick: () => setConfigurar(true) }, 'Configurar')));
}
