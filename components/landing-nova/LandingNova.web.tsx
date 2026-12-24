import { Fragment, useEffect, useRef, useState } from 'react';
import Head from 'expo-router/head';
import ConsentimentoMarketing from '@/components/ConsentimentoMarketing';
import landingMeta from '@/landing-meta.json';
import { abrirPreferenciasMarketing } from '@/lib/consentimento-marketing';
import { AVISO_IPHONE, FASE } from '@/lib/oferta-landing';
import AvisoIphone from './AvisoIphone';
import Demo from './Demo';
import { ESTILOS_LANDING } from './estilos';
import Granachat from './Granachat';
import Icone from './Icone';
import { Granabo, LinkSecao, PASTA, Tela, irPara } from './pecas';
import Planos from './Planos';

const HOJE = FASE === 'hoje';
/** No servidor local a dobra aparece para conferência; sem a função no ar, o envio avisa que não guardou. */
const MOSTRAR_AVISO = AVISO_IPHONE || __DEV__;
const NB = '\u00a0';
const reais = (v: string) => `R$${NB}${v}`;

const GASTOS: [string, string][] = [['Café', '9,50'], ['Pix do lanche', '12,00'], ['Estacionamento', '15,00'], ['Entrega', '38,90'], ['Farmácia', '27,40']];
const MES = [
  { nome: 'Cartões', diz: 'A fatura e as parcelas, mês a mês.', tela: 'cel-credito.webp', alt: 'Tela de crédito do Grana., com as faturas dos cartões e as compras parceladas' },
  { nome: 'Orçamento', diz: 'Um teto pra cada categoria, e quanto já foi.', tela: 'cel-orcamento.webp', alt: 'Tela inicial do Grana. no Orçamento do mês, com Alimentação, Moradia, Transporte e Lazer' },
  { nome: 'Próximos meses', diz: 'O que já está comprometido lá na frente.', tela: 'cel-futuro.webp', alt: 'Tela inicial do Grana. no Comprometimento futuro, de dezembro a maio' },
  { nome: 'Gráficos', diz: 'Pra onde o dinheiro foi, por categoria e por mês.', tela: 'cel-graficos.webp', alt: 'Tela de gráficos do Grana., com os gastos mês a mês e por categoria' },
];
const DUVIDAS: [string, string][][] = [
  [
    HOJE ? ['Vai ter opção grátis?', 'Vai, quando o app chegar à Play Store, com limites por mês. Hoje, o Grana. é por assinatura, mensal ou anual.'] : ['É grátis mesmo?', 'Dá pra usar de graça, com limites por mês. Quem quer mais espaço assina pelo app ou pela web.'],
    ['Como eu pago?', HOJE ? 'Pela web, aqui na página, com cartão ou Pix. O plano fica na sua conta, então vale no celular e no computador.' : 'No Android, dentro do app, pela Play Store. Pela web, aqui na página. O plano fica na sua conta, então vale no celular e no computador.'],
    ['Como ele lê as notificações do banco?', HOJE ? 'Esse recurso chega com o app na Play Store. Ele só lê se você ligar: você escolhe os bancos, confere cada gasto antes de salvar e pode desligar quando quiser.' : 'Só se você ligar. Você escolhe os bancos, confere cada gasto antes de salvar e pode desligar quando quiser.'],
    ['Preciso dar acesso à minha conta bancária?', HOJE ? 'Não. Você anota falando, fotografando a nota ou colando o Pix, e o Grana. não pede acesso à sua conta.' : 'Não. O Grana. lê a notificação que o banco já manda pro seu celular, e só se você ligar.'],
    ['Dá pra usar no computador?', HOJE ? 'Dá. É só entrar com a mesma conta do celular, e seu plano vale nos dois. A foto da nota e os widgets ficam no app de Android.' : 'Dá. É só entrar com a mesma conta do celular, e seu plano vale nos dois. A foto da nota, os widgets e a leitura das notificações do banco ficam no app de Android.'],
  ],
  [
    ['Mas eu já tentei planilha e larguei no meio.', 'Quase todo mundo larga. Planilha cobra disciplina de digitação todo dia, e é a digitação que cansa primeiro. Aqui você cola o texto de uma compra e o lançamento aparece pronto, com uma categoria sugerida que você ajusta se precisar.'],
    ['Mas e se ele entender meu gasto errado?', 'Acontece. O reconhecimento de valor, descrição e categoria é automático e acerta na maioria das vezes, mas pode errar. Todo lançamento é editável, e a categoria sugerida pode ser trocada a qualquer momento.'],
    ['Mas meus dados ficam seguros?', 'Só você acessa os dados da sua conta, e isso é reforçado no banco de dados, não só na tela. No aplicativo móvel a sessão fica criptografada no aparelho e dá pra ativar bloqueio por biometria. No Android, dá pra bloquear prints das telas com valores. Os detalhes completos estão na Política de Privacidade.'],
    ['Posso editar ou excluir meus dados?', 'Pode. Todo lançamento é editável, e você pode excluir sua conta e seus dados quando quiser, pelo próprio aplicativo.'],
    ['Já assino pelo site. E agora?', 'Seu acesso continua. É só entrar com a mesma conta.'],
  ],
];

type PropsNotificacao = { cor: string; icone?: 'banco'; quando: string; titulo: string; texto: string; g?: boolean };
const Notificacao = ({ cor, icone, quando, titulo, texto, g }: PropsNotificacao) => (
  <div className={g ? 'av g' : 'av'}>
    <i style={{ background: cor }}>{icone ? <Icone nome={icone} classe="" /> : <img src={`${PASTA}g-icone.webp`} width={80} height={80} alt="" />}</i>
    <div><small>{quando}</small><strong>{titulo}</strong><span>{texto}</span></div>
  </div>
);

function Mes() {
  const [vez, setVez] = useState(0);
  const [montada, setMontada] = useState(false); // as outras telas só baixam depois que a página abriu
  useEffect(() => setMontada(true), []);
  return (
    <section className="sec claro mes"><div className="w">
      <div className="mes-in">
        <div>
          <h2>Tudo que você anota vira um mês fácil de entender.</h2>
          <div className="abas">{MES.map((m, i) => <button key={m.nome} type="button" aria-pressed={i === vez} onClick={() => setVez(i)}><b>{m.nome}</b><span>{m.diz}</span></button>)}</div>
        </div>
        <p className="diz">{MES[vez].diz}</p>
        <div className="telas js">
          {MES.map((m, i) => <img key={m.tela} className={i === vez ? 'on' : undefined} aria-hidden={i !== vez} src={PASTA + m.tela} width={848} height={1680} loading={montada ? 'eager' : 'lazy'} alt={m.alt} />)}
        </div>
      </div>
      <p className="mais">E ainda tem cofrinhos pra cada plano seu, contas a pagar com lembrete e a opção de importar o extrato do banco e conferir.</p>
    </div></section>
  );
}

/** Barra de vidro: borda que entorta o fundo onde o navegador desenha, brilho que segue o mouse e tom conforme a seção de trás. */
function ligarVidro(pagina: HTMLElement, vidro: HTMLElement, mapa: SVGFEImageElement | null): () => void {
  const lente = () => {
    const w = Math.round(vidro.offsetWidth), h = Math.round(vidro.offsetHeight);
    if (!w || !h || !mapa) return;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    if (!x) return;
    const d = x.createImageData(w, h), r = h / 2, faixa = h * 0.42;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const cx = Math.min(Math.max(i + 0.5, r), w - r), dx = i + 0.5 - cx, dy = j + 0.5 - r;
      const dist = Math.hypot(dx, dy) || 1, borda = r - dist, k = (j * w + i) * 4;
      const f = borda < faixa ? Math.pow(1 - Math.max(borda, 0) / faixa, 2) : 0;
      d.data[k] = 128 - 127 * f * dx / dist; d.data[k + 1] = 128 - 127 * f * dy / dist; d.data[k + 2] = 128; d.data[k + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    const url = c.toDataURL(), teste = new Image();
    teste.onload = () => {
      mapa.setAttribute('href', url); mapa.setAttribute('width', String(w)); mapa.setAttribute('height', String(h));
      vidro.classList.add('lente');
    };
    teste.src = url;
  };
  let espera: ReturnType<typeof setTimeout> | undefined;
  const mudouTamanho = () => { clearTimeout(espera); espera = setTimeout(lente, 160); };
  const temLente = /Chrome\/\d/.test(navigator.userAgent) && !/Android|Mobile/.test(navigator.userAgent);
  if (temLente) { lente(); window.addEventListener('resize', mudouTamanho); }

  const brilho = (e: PointerEvent) => {
    const q = vidro.getBoundingClientRect();
    vidro.style.setProperty('--x', `${((e.clientX - q.left) / q.width * 100).toFixed(1)}%`);
  };
  let quadro = 0;
  const tom = () => {
    quadro = 0;
    const y = vidro.getBoundingClientRect().top + vidro.offsetHeight / 2;
    vidro.classList.toggle('escuro', [...pagina.querySelectorAll('.claro,.menta')].some((s) => { const q = s.getBoundingClientRect(); return q.top < y && q.bottom > y; }));
  };
  const rolou = () => { if (!quadro) quadro = requestAnimationFrame(tom); };
  vidro.addEventListener('pointermove', brilho);
  pagina.addEventListener('scroll', rolou, { passive: true });
  tom();
  return () => {
    clearTimeout(espera); cancelAnimationFrame(quadro);
    window.removeEventListener('resize', mudouTamanho);
    vidro.removeEventListener('pointermove', brilho);
    pagina.removeEventListener('scroll', rolou);
  };
}

/** Entradas ao rolar e barra de baixo no celular. Sem observador, tudo já nasce à vista. */
function ligarCenas(pagina: HTMLElement): () => void {
  if (!('IntersectionObserver' in window)) return () => {};
  const olhos: IntersectionObserver[] = [];
  const achar = (s: string) => pagina.querySelector(s);
  const barra = achar('.barra');
  const aVista = new Set<Element>([achar('.hero')!]);
  const semBarra = new IntersectionObserver((vs) => {
    vs.forEach((v) => { if (v.isIntersecting) aVista.add(v.target); else aVista.delete(v.target); });
    barra?.classList.toggle('on', aVista.size === 0);
  }, { root: pagina });
  ['.hero', '#baixar', '#planos', '#aviso'].forEach((s) => { const el = achar(s); if (el) semBarra.observe(el); });
  olhos.push(semBarra);

  if (!window.matchMedia('(prefers-reduced-motion:reduce)').matches) {
    const itens = [...pagina.querySelectorAll('.surge')].filter((el) => el.getBoundingClientRect().top > window.innerHeight);
    itens.forEach((el) => el.classList.add('espera'));
    const surge = new IntersectionObserver((vs) => vs.forEach((v) => { if (v.isIntersecting) { v.target.classList.add('on'); surge.unobserve(v.target); } }), { root: pagina, rootMargin: '0px 0px -8% 0px' });
    itens.forEach((el) => surge.observe(el));
    olhos.push(surge);
    const umaVez = (el: Element | null, classe: string, threshold: number) => {
      if (!el) return;
      const o = new IntersectionObserver((vs) => { if (vs.some((v) => v.isIntersecting)) { el.classList.add(classe); o.disconnect(); } }, { root: pagina, threshold });
      o.observe(el);
      olhos.push(o);
    };
    umaVez(achar('.android'), 'chega', 0.35);
    umaVez(achar('.ofertas'), 'enche', 0.2);
  }
  return () => olhos.forEach((o) => o.disconnect());
}

const LINKS_RODAPE: [string, string][] = [['Instagram', 'https://www.instagram.com/granaponto/'], ['Entrar', '/sign-in'], ['Termos', '/termos'], ['Privacidade', '/privacidade'], ['Excluir dados', '/exclusao-de-dados']];

export default function LandingNova() {
  const pagina = useRef<HTMLDivElement>(null);
  const vidro = useRef<HTMLDivElement>(null);
  const mapa = useRef<SVGFEImageElement>(null);
  // O HTML pronto é o de Android e computador; no iPhone os textos trocam ao abrir.
  const [ios, setIos] = useState(false);

  useEffect(() => {
    document.documentElement.lang = 'pt-BR';
    setIos(/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    const destino = decodeURIComponent(window.location.hash.slice(1));
    if (destino) requestAnimationFrame(() => irPara(destino));
    const p = pagina.current, v = vidro.current;
    if (!p || !v) return;
    const largar = [ligarVidro(p, v, mapa.current), ligarCenas(p)];
    return () => largar.forEach((f) => f());
  }, []);

  const botaoInicial = <LinkSecao para="planos" classe="btn">{HOJE || ios ? 'Ver os planos' : 'Começar grátis'}</LinkSecao>;
  const aviso = MOSTRAR_AVISO ? <AvisoIphone key="aviso" /> : null;
  const duvidas = (
    <section key="faq" className="sec claro faq" id="faq"><div className="w">
      <h2>Dúvidas</h2>
      <div className="faq-c">{DUVIDAS.map((coluna, c) => <div key={c}>{coluna.map(([p, r], i) => <details key={p} open={c === 0 && i === 0}><summary>{p}</summary><p>{r}</p></details>)}</div>)}</div>
    </div></section>
  );

  return (
    <div className={ios ? 'gl ios' : 'gl'} data-fase={FASE} ref={pagina}>
      <Head>
        <title>{landingMeta.title}</title>
        <meta name="description" content={landingMeta.description} />
        <meta name="theme-color" content={landingMeta.themeColor} />
        <meta name="color-scheme" content="dark" />
        <link rel="canonical" href={`${landingMeta.siteUrl}/`} />
        <meta property="og:site_name" content="Grana." />
        <meta property="og:title" content={landingMeta.ogTitle} />
        <meta property="og:description" content={landingMeta.ogDescription} />
        <meta property="og:url" content={`${landingMeta.siteUrl}/`} />
        <meta property="og:image" content={`${landingMeta.siteUrl}${landingMeta.ogImage}`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={landingMeta.ogTitle} />
        <meta name="twitter:description" content={landingMeta.ogDescription} />
        <meta name="twitter:image" content={`${landingMeta.siteUrl}${landingMeta.ogImage}`} />
      </Head>
      <style id="estilos-landing" dangerouslySetInnerHTML={{ __html: ESTILOS_LANDING }} />
      <LinkSecao para="conteudo-principal" classe="pula">Pular para o conteúdo</LinkSecao>
      <svg className="lente-svg" aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
        <filter id="gl-lente" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage ref={mapa} x="0" y="0" width="100" height="60" preserveAspectRatio="none" result="mapa" />
          <feDisplacementMap in="SourceGraphic" in2="mapa" scale="14" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      <header className="topo"><div className="vidro" ref={vidro}>
        <img src={`${PASTA}logo.svg`} width={128} height={33} alt="Grana." />
        <div className="topo-b"><LinkSecao para="planos" classe="btn">Ver os planos</LinkSecao></div>
      </div></header>

      <main id="conteudo-principal" tabIndex={-1}>
        <section className="hero" id="inicio"><div className="w">
          <div>
            <h1>O gasto anotado <span>antes de você esquecer.</span></h1>
            <p className="lead">Você fala, fotografa a nota ou cola o Pix, e o Grana. organiza o mês pra você. No celular e no computador, com a mesma conta.</p>
            <div className="acoes">{botaoInicial}</div>
            {ios
              ? <p className="fino">No iPhone, o Grana. funciona pela web. {HOJE ? 'Foto da nota e widgets ficam só no app de Android.' : 'Foto da nota, widgets e notificações do banco ficam só no app de Android.'}{MOSTRAR_AVISO && <> <LinkSecao para="aviso">Me avisa quando sair no iPhone</LinkSecao></>}</p>
              : <p className="fino">{HOJE ? 'Já dá pra assinar pela web. Em breve, o app também chega à Play Store.' : 'Grátis para começar, no Android. No computador, é só entrar com a mesma conta.'}</p>}
            <LinkSecao para="reconhece" classe="desce">Role para conhecer<Icone nome="desce" /></LinkSecao>
          </div>
          <div className="hero-cena"><img src={`${PASTA}hero.webp`} srcSet={`${PASTA}hero-900.webp 900w, ${PASTA}hero.webp 1760w`} sizes="(min-width:980px) 60vw, 100vw" width={1760} height={1178} fetchPriority="high" alt="O Grana. aberto num celular e num notebook. No notebook, a tela inicial aparece com o Granachat aberto do lado direito" /></div>
        </div></section>

        <section className="sec claro onde" id="reconhece" tabIndex={-1}><div className="w">
          <div className="onde-in">
            <div>
              <h2><em>Reconhece isso?</em> Pra onde foi o dinheiro?</h2>
              <p className="lead">Você olha o saldo e não sabe explicar a diferença. Acontece com muita gente, e tem explicação: gasto pequeno some da memória antes do fim do dia.</p>
            </div>
            <ul className="some" aria-label="Exemplos de gastos pequenos do dia">
              {GASTOS.map(([nome, valor]) => <li key={nome}><span>{nome}</span><span>{reais(valor)}</span></li>)}
              <li aria-hidden="true"><span>O que era mesmo?</span><span>{reais('22,00')}</span></li>
            </ul>
          </div>
          <div className="tres">
            <div className="surge"><h3>O extrato não explica</h3><p>Você olha a lista de débitos e não reconhece boa parte do que está ali.</p></div>
            <div className="surge"><h3>O gasto pequeno some</h3><p>{`Café, entrega, um Pix de${NB}${reais('12')}. Um por um não pesa, e somados viram o mês.`}</p></div>
            <div className="surge"><h3>O mês fecha no escuro</h3><p>Sem ver o quadro inteiro, fica difícil guardar alguma coisa pra você.</p></div>
          </div>
        </div></section>

        <section className="sec anotar"><div className="w">
          <h2>Do jeito que for mais fácil na hora.</h2>
          <p className="lead">Três jeitos de anotar, e em todos você pode conferir e ajustar.</p>
          <div className="jeitos">
            <div className="jeito"><h3><Icone nome="voz" />Falando</h3><p>“Pão na padaria, três e cinquenta e sete.” Pelo app ou pelo widget, sem sair da tela inicial.</p><div className="corta"><Tela arquivo="cel-voz.webp" alt="Tela inicial de um Android com os widgets do Grana., enquanto o gasto falado é lançado" /></div></div>
            <div className="jeito"><h3><Icone nome="foto" />Fotografando</h3><p>Uma foto da nota, e o valor já vem preenchido.</p><div className="corta"><Tela arquivo="cel-nota.webp" alt={`Celular fotografando um cupom de mercado de${NB}${reais('69,00')}`} /></div></div>
            <div className="jeito"><h3><Icone nome="colar" />Colando o Pix</h3><p>Copiou o comprovante, é só colar. Valor, data e categoria já vêm no lugar.</p><div className="corta"><Tela arquivo="cel-pix.webp" alt={`Lançamento da Padaria do Bairro preenchido a partir de um Pix de${NB}${reais('32,50')}`} /></div></div>
          </div>
        </div></section>

        <section className="sec menta banco"><div className="w banco-in">
          <div>
            <span className="pilula">{HOJE ? 'Em breve, com o app na Play Store' : 'Nos planos semestral e anual, no Android'}</span>
            <h2>{HOJE ? 'Passou o cartão, o gasto vai aparecer pra você conferir.' : 'Passou o cartão, o gasto já aparece pra você conferir.'}</h2>
            <p className="lead">{HOJE ? 'Quando chegar a notificação da compra, o Grana. vai separar o valor e a loja. Você dá uma olhada, ajusta se precisar e salva.' : 'Quando chega a notificação da compra, o Grana. separa o valor e a loja. Você dá uma olhada, ajusta se precisar e salva.'}</p>
            <p className="bancos"><small>{HOJE ? 'Vai funcionar com' : 'Funciona com'}</small>Nubank, Itaú, Inter, Bradesco, Santander, C6 Bank, Mercado Pago, Caixa, Banco do Brasil e BTG Pactual.</p>
            <p className="fino">{HOJE ? 'Você vai escolher quais bancos ligar, e o texto das notificações fica só no seu aparelho.' : 'Você escolhe quais bancos ligar, e o texto das notificações fica só no seu aparelho.'}</p>
            <div className="acoes"><LinkSecao para="planos" classe="btn">Comparar os planos</LinkSecao></div>
          </div>
          <div className="android" role="img" aria-label={`Tela de bloqueio de um Android com as notificações de compra do Nubank e do Itaú e, por cima, a do Grana. pedindo para conferir o gasto de${NB}${reais('86,40')}`}>
            <Tela arquivo="cel-bloqueio.webp" classe="" alt="" />
            <div className="bandeja" aria-hidden="true">
              <Notificacao g cor="#052229" quando="Grana. · agora" titulo="Novo aviso para conferir" texto={reais('86,40')} />
              <Notificacao cor="#7a2bbf" icone="banco" quando="Nubank · agora" titulo="Compra no crédito aprovada" texto={`${reais('86,40')} em Mercado do Bairro`} />
              <Notificacao cor="#e8710a" icone="banco" quando="Itaú · 12:08" titulo="Compra no débito" texto={`${reais('18,90')} em Padaria Central`} />
            </div>
          </div>
        </div></section>

        <Granachat />
        <Mes />
        <Demo />

        <section className="sec claro lemb"><div className="w">
          <h2>Um lembrete na hora certa. Um placar que não julga.</h2>
          <div className="par">
            <div className="quadro q1">
              <div className="q-t"><h3>No horário que você escolher</h3><p>O Grana. pergunta se faltou anotar algo e avisa das contas e faturas antes de vencer.</p></div>
              <div className="noite" role="img" aria-label="Notificações do Grana. num Android, às 20:30: uma pergunta se teve algum gasto hoje, uma conta e uma fatura que vencem em 3 dias">
                <div aria-hidden="true"><p className="hora">20:30</p><p className="data">qui., 24 de dez.</p></div>
                <Granabo pose="tresQuartos" classe="bo" lado={256} />
                <div className="avs" aria-hidden="true">
                  <Notificacao g cor="#052229" quando="Grana. · agora" titulo="Fechando o dia?" texto="Teve algum gasto hoje? Se teve, dá pra registrar agora 👀" />
                  <Notificacao cor="#052229" quando="Grana. · 18:00" titulo="Conta vence em 3 dias" texto="Internet vence em 3 dias." />
                  <Notificacao cor="#052229" quando="Grana. · 18:00" titulo="Fatura vence em 3 dias" texto="Fatura do Nubank Ultravioleta." />
                </div>
              </div>
            </div>
            <div className="quadro q2">
              <div className="q-t"><h3>No seu ritmo</h3><p>O Score de hábito mostra como anda a sua constância. Pulou um dia? No outro dá pra continuar.</p></div>
              <div className="q-cel"><Tela arquivo="cel-desafios.webp" alt="Tela de Desafios do Grana., com o Score de hábito em 264 de 1000 e o calendário dos dias com registro" /></div>
            </div>
          </div>
        </div></section>

        <Planos ios={ios} />
        <Fragment>{ios ? [aviso, duvidas] : [duvidas, aviso]}</Fragment>

        <section className="sec fim" id="baixar"><div className="w">
          <h2>O próximo gasto já pode ficar anotado.</h2>
          <div className="acoes">{botaoInicial}</div>
          {!ios && <p className="fino">{HOJE ? 'Hoje pela web. Em breve, também na Play Store.' : 'Grátis para começar. Você decide o resto depois.'}</p>}
          <Granabo pose="feliz" classe="mascote" lado={400} />
        </div></section>
      </main>

      <footer><div className="w">
        <div><img src={`${PASTA}logo.svg`} width={110} height={28} alt="Grana." /><p style={{ marginTop: 12 }}>Controle financeiro que cabe na sua rotina.</p></div>
        <nav aria-label="Rodapé">
          {LINKS_RODAPE.map(([nome, href]) => <a key={nome} href={href} target="_blank" rel="noopener">{nome}</a>)}
          <button type="button" id="preferencias-privacidade" onClick={abrirPreferenciasMarketing}>Preferências de privacidade</button>
        </nav>
      </div></footer>
      <div className="barra"><LinkSecao para="planos" classe="btn">Ver os planos</LinkSecao></div>
      <ConsentimentoMarketing />
    </div>
  );
}
