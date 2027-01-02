// Complementa o HTML do export SPA com metadados que precisam existir antes
// do JavaScript rodar. A mesma fonte (`landing-meta.json`) alimenta a rota e
// este arquivo para impedir descrições divergentes entre navegador e crawler.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const meta = require('../landing-meta.json');
const { gerar: gerarMedicao } = require('./gerar-medicao.cjs');

// Outra pasta só nos testes; no build é sempre `dist`.
const dist = path.resolve(process.argv[2] ?? path.join(__dirname, '..', 'dist'));
const vercelPath = path.join(__dirname, '..', 'vercel.json');
const imagemAbsoluta = `${meta.siteUrl}${meta.ogImage}`;

const META_POR_ROTA = {
  '/': meta,
  '/assinar': {
    title: 'Assinar o Grana. | Controle financeiro sem planilha',
    description: 'Assine o Grana. para registrar gastos por voz, Pix ou nota fiscal e saber quanto sobra para gastar hoje.',
    ogTitle: 'Assinar o Grana. | Controle financeiro sem planilha',
    ogDescription: 'Registre seus gastos em segundos por voz ou colando o Pix, e acompanhe quanto pode gastar hoje. Sem planilha e sem complicação.',
  },
  '/baixar': {
    title: 'Baixar o Grana. para Android',
    description: 'Baixe o aplicativo Android do Grana. e registre seus gastos por voz, por texto ou fotografando a nota fiscal, com leitura no aparelho e revisão antes de salvar.',
    ogTitle: 'Baixar o Grana. para Android',
    ogDescription: 'Leve o controle financeiro para o bolso: registre gastos por voz, por texto ou fotografando a nota fiscal, com leitura no aparelho e revisão antes de salvar.',
  },
  '/termos': {
    title: 'Termos de serviço | Grana.',
    description: 'Leia os termos de serviço do Grana., aplicativo de registro de finanças pessoais.',
    ogTitle: 'Termos de serviço | Grana.',
    ogDescription: 'Termos de serviço do Grana.',
  },
  '/privacidade': {
    title: 'Política de privacidade | Grana.',
    description: 'Leia a política de privacidade do Grana. e entenda como seus dados são tratados.',
    ogTitle: 'Política de privacidade | Grana.',
    ogDescription: 'Política de privacidade do Grana.',
  },
  '/exclusao-de-dados': {
    title: 'Exclusão de dados | Grana.',
    description: 'Veja como solicitar a exclusão dos seus dados e da sua conta do Grana.',
    ogTitle: 'Exclusão de dados | Grana.',
    ogDescription: 'Instruções para exclusão de dados e conta do Grana.',
  },
};

const jsonLd = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'Grana.',
  url: `${meta.siteUrl}/`,
  description: meta.description,
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Web, Android',
  provider: {
    '@type': 'Organization',
    name: 'Grana.',
  },
}).replace(/</g, '\\u003c');

const jsonLdHash = crypto.createHash('sha256').update(jsonLd).digest('base64');
const vercel = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
// Toda CSP do vercel.json, não só a primeira: a do teste da landing (`/experimentar`)
// é uma cópia da geral que só troca o `frame-ancestors`, e as duas andam juntas.
const csps = vercel.headers?.flatMap((item) => item.headers ?? []).filter((header) => header.key === 'Content-Security-Policy').map((header) => header.value) ?? [];
if (!csps.length || csps.some((csp) => !csp.includes(`'sha256-${jsonLdHash}'`))) {
  console.error(`[inject-og-meta] CSP sem o hash atual do JSON-LD: sha256-${jsonLdHash}`);
  process.exit(1);
}

function escaparHtml(valor) {
  return String(valor).replace(/[&<>"']/g, (caractere) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[caractere]);
}

function listarHtml(diretorio) {
  return fs.readdirSync(diretorio, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = path.join(diretorio, entrada.name);
    return entrada.isDirectory() ? listarHtml(caminho) : entrada.name.endsWith('.html') ? [caminho] : [];
  });
}

function rotaDoArquivo(caminho) {
  const relativo = path.relative(dist, caminho).replaceAll(path.sep, '/');
  if (relativo === 'index.html') return '/';
  return `/${relativo.replace(/\/index\.html$/, '').replace(/\.html$/, '').replace(/(?:^|\/)\([^/]+\)(?=\/|$)/g, '')}` || '/';
}

// Rota privada: sem canonical, sem og/twitter e com noindex já no HTML
// estático, antes de o JavaScript rodar (o X-Robots-Tag do vercel.json cobre
// o cabeçalho; este cobre quem lê só o HTML).
const ROTAS_PRIVADAS = {
  '/admin': { title: 'Painel administrativo | Grana.', description: 'Área restrita.' },
};

// Entrada do app na web: fora dos buscadores (noindex, sem canonical e fora do
// sitemap), mas com prévia, porque as pessoas compartilham este endereço.
const PAGINA_INICIO = {
  endereco: '/inicio',
  title: 'Início | Grana.',
  description: 'Entre na sua conta do Grana. para registrar gastos por voz ou Pix e saber quanto sobra para gastar hoje.',
};
const ROTAS_SEM_BUSCA = {
  '/inicio': PAGINA_INICIO,
  '//inicio': PAGINA_INICIO, // a cópia de dist/(app)/inicio.html
};

function gerarMetaTags(rota) {
  if (ROTAS_PRIVADAS[rota]) {
    return `
    <title>${escaparHtml(ROTAS_PRIVADAS[rota].title)}</title>
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="${meta.themeColor}" />
    <meta name="color-scheme" content="dark" />
    <link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg?v=grana-gradiente-20260830" />
  `;
  }
  const semBusca = ROTAS_SEM_BUSCA[rota];
  const atual = semBusca ?? META_POR_ROTA[rota] ?? meta;
  const url = `${meta.siteUrl}${semBusca?.endereco ?? rota}`;
  const schema = rota === '/' ? `<script type="application/ld+json">${jsonLd}</script>` : '';
  return `
    <title>${escaparHtml(atual.title)}</title>
    <meta name="description" content="${escaparHtml(atual.description)}" />
${semBusca ? '    <meta name="robots" content="noindex, nofollow" />\n' : ''}    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Grana." />
    <meta property="og:title" content="${escaparHtml(atual.ogTitle ?? atual.title)}" />
    <meta property="og:description" content="${escaparHtml(atual.ogDescription ?? atual.description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${imagemAbsoluta}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escaparHtml(atual.ogTitle ?? atual.title)}" />
    <meta name="twitter:description" content="${escaparHtml(atual.ogDescription ?? atual.description)}" />
    <meta name="twitter:image" content="${imagemAbsoluta}" />
    <meta name="theme-color" content="${meta.themeColor}" />
    <meta name="color-scheme" content="dark" />
    <meta name="facebook-domain-verification" content="tmjp4xpzl7euabyjjdk0hfrvcgsi2i" />
${semBusca ? '' : `    <link rel="canonical" href="${url}" />\n`}    <link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg?v=grana-gradiente-20260830" />
    <link rel="icon" type="image/png" sizes="512x512" href="/favicon.png?v=grana-gradiente-20260830" />
    <link rel="apple-touch-icon" href="/favicon.png?v=grana-gradiente-20260830" />
    ${schema}
  `;
}

function gerarFallback(rota) {
  const atual = ROTAS_PRIVADAS[rota] ?? ROTAS_SEM_BUSCA[rota] ?? META_POR_ROTA[rota] ?? meta;
  return `
    <noscript>
      <main style="max-width:720px;margin:48px auto;padding:24px;font:16px sans-serif;color:#effffa;background:#052229">
        <h1>${escaparHtml(atual.title)}</h1>
        <p>${escaparHtml(atual.description)}</p>
        <p>Ative o JavaScript para continuar.</p>
      </main>
    </noscript>
  `;
}

// O WhatsApp lê só o começo do HTML. Título, descrição e og entram logo depois
// do viewport, antes do CSS embutido, que tem dezenas de KB.
const LIMITE_PREVIA = 4096;

function porNoTopo(html, tags) {
  const viewport = html.match(/<meta\b[^>]*\bname=(['"])viewport\1[^>]*>/i);
  if (!viewport) {
    console.error('[inject-og-meta] HTML sem <meta name="viewport">.');
    process.exit(1);
  }
  const corte = viewport.index + viewport[0].length;
  return html.slice(0, corte) + tags + html.slice(corte);
}

// Anotação interna não vai ao ar. Texto entre aspas e url() ficam como estão.
function limparComentariosCss(html) {
  return html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, abre, css, fecha) => abre
    + css.replace(/("(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\([^"')]*\))|\/\*[\s\S]*?\*\//g, (_trecho, manter) => manter ?? '')
    + fecha);
}

// Prova de posse do site no Google Search Console: é uma linha de texto com nome
// .html, não uma página. Precisa chegar ao ar byte a byte e ficar para sempre.
const ARQUIVO_GOOGLE = 'googlef6201a538b13ab82.html';

// Só a página de vendas carrega a medição antecipada.
const medicao = gerarMedicao(dist);

for (const caminho of listarHtml(dist)) {
  if (path.relative(dist, caminho) === ARQUIVO_GOOGLE) continue;
  const rota = rotaDoArquivo(caminho);
  let html = fs.readFileSync(caminho, 'utf8');
  if (!html.includes('</head>') || !html.includes('</body>')) {
    console.error(`[inject-og-meta] HTML inválido em ${rota}: faltam </head> ou </body>.`);
    process.exit(1);
  }

  html = html.replace(/<html([^>]*?)\slang=(['"])[^'"]*\2/i, '<html$1 lang="pt-BR"');
  if (!/<html[^>]*\slang=/i.test(html)) html = html.replace(/<html/i, '<html lang="pt-BR"');

  html = html
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<link[^>]+rel=(['"])canonical\1[^>]*>/gi, '')
    .replace(/<script[^>]+type=(['"])application\/ld\+json\1[\s\S]*?<\/script>/gi, '')
    .replace(/<link[^>]+rel=(['"])(?:shortcut icon|alternate icon|apple-touch-icon|icon)\1[^>]*>/gi, '')
    .replace(/<meta[^>]+(?:name|property)=(['"])(?:description|theme-color|color-scheme|facebook-domain-verification|og:type|og:site_name|og:title|og:description|og:url|og:image|og:image:width|og:image:height|twitter:card|twitter:title|twitter:description|twitter:image)\1[^>]*>/gi, '')
    .replace(/<noscript>[\s\S]*?<\/noscript>/gi, '')
    .replace('</body>', `${gerarFallback(rota)}</body>`);

  // O painel fica byte a byte como sempre foi: tags no fim do <head> e CSS intocado.
  if (ROTAS_PRIVADAS[rota]) {
    html = html.replace('</head>', `${gerarMetaTags(rota)}</head>`);
  } else {
    html = html.replace(/<head\b[\s\S]*?<\/head>/i, (head) => head.replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, ''));
    html = limparComentariosCss(porNoTopo(html, gerarMetaTags(rota)));
    if (rota === '/') html = html.replace('</head>', `<script src="${medicao}" async></script></head>`);
  }

  const atual = ROTAS_PRIVADAS[rota] ?? ROTAS_SEM_BUSCA[rota] ?? META_POR_ROTA[rota] ?? meta;
  const esperados = ROTAS_PRIVADAS[rota]
    ? [`<title>${escaparHtml(atual.title)}</title>`, '<meta name="robots" content="noindex, nofollow" />']
    : [`<title>${escaparHtml(atual.title)}</title>`, ROTAS_SEM_BUSCA[rota]
      ? '<meta name="robots" content="noindex, nofollow" />'
      : `href="${meta.siteUrl}${rota === '/' ? '/' : rota}"`];
  if (ROTAS_PRIVADAS[rota] && /rel="canonical"|property="og:/.test(html)) {
    console.error(`[inject-og-meta] rota privada ${rota} com canonical ou og.`);
    process.exit(1);
  }
  if (ROTAS_SEM_BUSCA[rota] && /rel="canonical"/.test(html)) {
    console.error(`[inject-og-meta] ${rota} fica fora dos buscadores e não pode ter canonical.`);
    process.exit(1);
  }
  if (!ROTAS_PRIVADAS[rota]) {
    const previa = Buffer.from(html).subarray(0, LIMITE_PREVIA).toString().split('<style')[0];
    if (!/<title>[^<]+<\/title>/.test(previa) || !previa.includes('name="description"') || !previa.includes('name="twitter:image"')) {
      console.error(`[inject-og-meta] prévia de ${rota} fora dos primeiros ${LIMITE_PREVIA} bytes ou depois do CSS.`);
      process.exit(1);
    }
  }
  for (const esperado of esperados) {
    if (!html.includes(esperado)) {
      console.error(`[inject-og-meta] falha ao injetar em ${rota}: ${esperado}`);
      process.exit(1);
    }
  }
  if (!/<html\s+lang="pt-BR"/i.test(html)) {
    console.error(`[inject-og-meta] idioma ausente em ${rota}.`);
    process.exit(1);
  }
  // Todo script inline executável (hoje só o `__EXPO_ROUTER_HYDRATE__` do
  // expo-router) precisa estar liberado por hash no script-src. Sem isso a
  // CSP o bloqueia em silêncio e a página renderiza do zero no cliente em vez
  // de hidratar. Se o Expo mudar o conteúdo, o build para aqui.
  for (const [, atributos, corpo] of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!corpo.trim() || /application\/ld\+json/i.test(atributos)) continue;
    const hash = crypto.createHash('sha256').update(corpo).digest('base64');
    if (csps.some((csp) => !csp.includes(`'sha256-${hash}'`))) {
      console.error(`[inject-og-meta] script inline sem hash na CSP em ${rota}: sha256-${hash}`);
      process.exit(1);
    }
  }
  if (rota === '/' && !html.includes('application/ld+json')) {
    console.error('[inject-og-meta] JSON-LD ausente na home.');
    process.exit(1);
  }
  fs.writeFileSync(caminho, html);
}

console.log(`[inject-og-meta] SEO, canonical, JSON-LD e fallback injetados em ${listarHtml(dist).length} rotas.`);
