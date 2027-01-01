const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const assert = require('node:assert/strict');
let checks = 0;
const check = (value, expected, why) => { checks++; assert.deepEqual(value, expected, why); };
const storage = () => { const values = new Map(); return { getItem: k => values.get(k) ?? null, setItem: (k,v) => values.set(k,v) }; };
function load(file, extra = {}) {
  const module = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module, exports: module.exports, URL, URLSearchParams, Date, Event, console, ...extra });
  return module.exports;
}
const win = new EventTarget(); win.localStorage = storage();
const consent = load('lib/consentimento-marketing.ts', { window: win });
const semEspera = { ESPERAS_MS: [], insistirNosScripts: () => () => {} };
const pixel = load('lib/meta-pixel.ts', { require: id => id === './insistir-script' ? semEspera : consent });
const now = Date.now();
check(consent.lerConsentimento(storage(), now), null, 'ausência falha fechado');
for (const value of ['{', '{}', 'null', JSON.stringify({versao:2,marketing:true,data:now}), JSON.stringify({versao:1,marketing:'true',data:now}), JSON.stringify({versao:1,marketing:true,data:now+1}), JSON.stringify({versao:1,marketing:true,data:now-consent.VALIDADE_CONSENTIMENTO_MS})]) {
  const s = storage(); s.setItem(consent.CHAVE_CONSENTIMENTO,value); check(consent.lerConsentimento(s,now),null,'inválido/corrompido/vencido não autoriza');
}
const s = storage();
check(consent.salvarConsentimento(s,true,now),true);
check(consent.lerConsentimento(s,now).marketing,true);
check(consent.salvarConsentimento(s,false,now),true);
check(consent.lerConsentimento(s,now).marketing,false);
const broken = { getItem(){throw Error('fixture');}, setItem(){throw Error('fixture');} };
check(consent.lerConsentimento(broken),null);
check(consent.salvarConsentimento(broken,true),false);
check(consent.consentimentoMarketingAtual(),true,'sem escolha salva, medição ligada por padrão (autor, 26/10)');
win.localStorage = broken; check(consent.consentimentoMarketingAtual(),true); win.localStorage = storage();
let notices = 0; const off = consent.ouvirConsentimento(() => notices++);
check(consent.escolherMarketing(true),true); check(consent.consentimentoMarketingAtual(),true); check(notices,1);
win.localStorage = broken;
check(consent.escolherMarketing(false),false); check(consent.consentimentoMarketingAtual(),false);
win.localStorage = storage(); consent.escolherMarketing(false); off();

const campaign = '?utm_source=meta&utm_campaign=outubro_16&fbclid=abcDEF123&gclid=12345678901&utm_term=pessoa%40exemplo.test&utm_content=%7B%22saldo%22%3A1%7D&email=fixture';
check(consent.atribuirCampanha('/sign-up?utm_source=velho',campaign,false),'/sign-up');
check(consent.atribuirCampanha('/sign-up',campaign,true),'/sign-up?utm_source=meta&utm_campaign=outubro_16&fbclid=abcDEF123');
check(consent.atribuirCampanha('https://pay.cakto.com.br/oferta?fbclid=velho',campaign,false),'https://pay.cakto.com.br/oferta');
const clean = { pathname:'/',search:'',hash:'' };
check(pixel.paginaPublicaLimpa(clean,''),true);
for(const pathname of ['/admin','/sign-up','/sign-in','/baixar','/app']) check(pixel.paginaPublicaLimpa({...clean,pathname},''),false);
check(pixel.paginaPublicaLimpa({...clean,search:'?email=fixture'},''),false);
// Barreira final: só parâmetros de campanha válidos passam; um intruso que escape da limpeza derruba.
const fbclidLongo = 'IwZXh0bgNhZW0CMTEAAR2' + 'a'.repeat(150) + '_aem_xYz-12';
check(pixel.paginaPublicaLimpa({...clean,search:`?utm_source=meta&utm_campaign=lancamento&fbclid=${fbclidLongo}`},''),true);
check(pixel.paginaPublicaLimpa({...clean,search:'?utm_source=meta&email=fixture'},''),false);
check(pixel.paginaPublicaLimpa({...clean,search:'?utm_term=pessoa%40exemplo.test'},''),false);
check(pixel.paginaPublicaLimpa({...clean,search:'?gclid=12345678901'},''),false);
check(consent.atribuirCampanha('/sign-up',`?fbclid=${fbclidLongo}`,true),`/sign-up?fbclid=${fbclidLongo}`);
check(pixel.paginaPublicaLimpa({...clean,hash:'#token'},''),false);
check(pixel.paginaPublicaLimpa({...clean,hash:'#precos'},''),true,'botão que rola até os preços não desliga o Pixel');
check(pixel.paginaPublicaLimpa({...clean,hash:'#access_token=abc'},''),false);
check(pixel.paginaPublicaLimpa(clean,'https://outro.test/conta?email=fixture'),false);

// As tags leem a URL inteira. Só o formato da campanha e o campo de ID têm exceções.
const nome = encodeURIComponent('Grana. Janeiro 2027 1.3.1');
const idMeta = '120234567890123456'; // sintético
const anuncio = '?utm_source=meta&utm_medium=pago&utm_campaign=' + nome + '&utm_id=' + idMeta + '&fbclid=' + fbclidLongo;
for (const search of ['?utm_campaign=' + nome, '?utm_campaign=' + nome.replaceAll('%20', '+'),
  '?utm_id=campanha_teste', '?utm_id=' + idMeta, anuncio]) {
  check(pixel.paginaPublicaLimpa({...clean,search}, 'https://l.instagram.com/'), true, search);
  check(pixel.paginaPublicaLimpa({...clean,search,hash:'#precos'}, ''), true);
}
for (const search of [
  '?utm_source=meta&utm_source=outra', '?utm_source=meta&%75tm_source=meta', '?utm_id=campanha_teste&utm_id=' + idMeta,
  anuncio + '&token=fixture', anuncio + '&utm_content=pessoa%40exemplo.test', anuncio + '&outra=1',
  '?utm_id=', '?utm_id=pessoa_ficticia', '?utm_id=123456789012345678', '?utm_id=12023456789012345',
  '?utm_id=campanha_pessoaficticia', '?utm_id=campanha_tokenABC', '?utm_id=campanha_teste2',
  '?utm_id=1202345678901234567', '?utm_id=12345678909', '?utm_id=11-99999-0000', '?utm_id=tel_11999990000',
  '?utm_source=' + idMeta, '?utm_medium=' + idMeta, '?fbclid=' + idMeta, '?utm_term=' + nome, '?utm_campaign=Pessoa+Ficticia',
  '?utm_campaign=Grana.+Pessoa+2027+1.3.1', '?utm_campaign=' + nome + '+extra', '?utm_campaign=%7B%7Bcampaign.name%7D%7D',
  '?utm_campaign=123.456.789-09', '?utm_content=123_456_789-09', '?utm_term=11%2D99999%2D0000',
  '?utm_campaign=tel_11999990000', '?fbclid=11-99999-0000', '?utm_medium=access_token_abc123',
  '?utm_content=api_key_exemplo', '?utm_source=api%2Dkey%2Dexemplo', '?utm_term=refresh_token_exemplo',
  '?utm_content=pessoa%2540exemplo.test', '?utm_term=https%3A%2F%2Fexemplo.test%2F%3Ftoken%3Dx',
  '?utm_id=https%253A%252F%252Fexemplo.test', '?utm_campaign=' + nome + '%0A', '?fbclid=' + 'a'.repeat(513)
]) check(pixel.paginaPublicaLimpa({...clean,search}, ''), false, search);
for (const origem of ['https://origem.test/?token=x', 'https://origem.test/#conta', 'https://perfil@origem.test/',
  'https://origem.test/privado/..', 'javascript:/', 'file:///', 'invalido']) {
  check(pixel.paginaPublicaLimpa({...clean,search:anuncio}, origem), false, origem);
}
check(pixel.paginaPublicaLimpa(new URL('https://perfil@landing.test/' + anuncio), ''), false);
check(pixel.paginaPublicaLimpa({...clean,search:anuncio,pathname:'/app'}, ''), false);
check(pixel.paginaPublicaLimpa({...clean,search:anuncio,hash:'#access_token=x'}, ''), false);
// Códigos automáticos da Meta: 120 mais 15 dígitos, nos quatro campos em que ela os põe.
for (const chave of ['utm_campaign', 'utm_term', 'utm_content', 'utm_id']) {
  check(pixel.paginaPublicaLimpa({...clean,search:`?${chave}=${idMeta}`}, ''), true, chave);
  for (const ruim of ['12023456789012345', '1202345678901234567', '121234567890123456', '12345678909', '11999990000', idMeta + 'a']) {
    check(pixel.paginaPublicaLimpa({...clean,search:`?${chave}=${ruim}`}, ''), false, chave + ruim);
  }
}

// Limpar e medir: o que não está na lista sai do endereço e da origem; o resto fica e a visita conta.
function pagina(search, { hash = '', pathname = '/', referrer = '', fixa = false } = {}) {
  const url = new URL('https://landing.test' + pathname + search + hash);
  const doc = {}; Object.defineProperty(doc, 'referrer', { configurable: !fixa, get: () => referrer });
  const trocas = [];
  const win = { location: url, history: { state: { id: 'r1' }, replaceState(estado, _, destino) { trocas.push([estado, destino]); url.href = new URL(destino, url).href; } } };
  pixel.limparEnderecoDaMedicao(win, doc);
  return { trocas, doc, win, mede: pixel.paginaPublicaLimpa(url, doc.referrer), final: url.pathname + url.search + url.hash, origem: doc.referrer };
}
const auto = `?utm_source=ig&utm_medium=paid&utm_id=${idMeta}&utm_campaign=${idMeta}&utm_term=${idMeta}&utm_content=${idMeta}&fbclid=${fbclidLongo}`;
for (const limpo of ['', anuncio, auto, '?utm_id=campanha_teste']) {
  const p = pagina(limpo, { hash: '#precos', referrer: 'https://l.instagram.com/' });
  check([p.trocas.length, p.mede, p.origem], [0, true, 'https://l.instagram.com/'], 'endereço válido não é regravado');
}
for (const intruso of ['brid=abcDEF', 'email=pessoa%40exemplo.test', 'utm_term=pessoa%40exemplo.test', 'telefone=11999990000',
  'utm_term=11-99999-0000', 'cpf=123.456.789-09', 'utm_term=12345678909', 'token=exemplo', 'token_hash=exemplo', 'utm_term=access_token_abc',
  'utm_term=a&utm_term=b', 'utm_term=%7B%7Badset.name%7D%7D', 'utm_term=pessoa%2540exemplo.test', 'utm_term=']) {
  for (const search of [`?${intruso}&utm_source=ig&fbclid=${fbclidLongo}`, `?utm_source=ig&fbclid=${fbclidLongo}&${intruso}`]) {
    const p = pagina(search, { hash: '#precos' });
    check([p.mede, p.final, p.trocas.length], [true, `/?utm_source=ig&fbclid=${fbclidLongo}#precos`, 1], intruso);
    check(p.trocas[0][0], { id: 'r1' }, 'o estado do roteador fica');
    pixel.limparEnderecoDaMedicao(p.win, p.doc); check(p.trocas.length, 1, 'limpar de novo não regrava');
    check(consent.atribuirCampanha('https://pay.cakto.com.br/o', p.win.location.search, true), consent.atribuirCampanha('https://pay.cakto.com.br/o', search, true), 'checkout recebe o mesmo de antes');
  }
}
check(pagina('?email=pessoa%40exemplo.test').final, '/');
// Fora da página de vendas nada é tocado nem medido.
for (const pathname of ['/app', '/sign-in', '/auth/callback', '/auth/recuperar', '/admin', '/inicio']) {
  const p = pagina('?code=abc&email=x', { pathname, hash: '#access_token=abc', referrer: 'https://origem.test/conta' });
  check([p.trocas.length, p.mede, p.origem], [0, false, 'https://origem.test/conta'], pathname);
}
// Na página de vendas, âncora de fora da lista e campo de login saem do endereço, e a visita conta.
for (const [search, hash, final] of [['', '#oferta', '/'], ['?brid=x', '#oferta', '/'], ['', '#access_token=abc&refresh_token=x', '/'], ['?brid=x', '#conta', '/'],
  ['?code=abc&brid=x', '', '/'], ['?access_token=abc', '', '/'], ['?refresh_token=abc', '#planos', '/#planos'], ['?error=x&error_description=y', '', '/'],
  ['?error_code=x', '', '/'], ['', '#%E0%A4%A', '/'], ['', '#Precos', '/'], [auto + '&code=abc', '#precos?email=x', '/' + auto]]) {
  const p = pagina(search, { hash, referrer: 'android-app://com.instagram.android/' });
  check([p.mede, p.final, p.trocas.length], [true, final, 1], search + hash);
}
// Toda seção da página é uma âncora válida: o link que já circula continua rolando até ela.
const pastaLanding = 'components/landing-nova/';
const secoes = fs.readdirSync(pastaLanding).filter(f => f.endsWith('.tsx')).flatMap(f => [...fs.readFileSync(pastaLanding + f, 'utf8').matchAll(/\bid="([a-z-]+)"/g)].map(m => m[1]))
  .filter(id => !/^(?:[el]-|pf-|estilos-)/.test(id));
check(secoes.length >= 10, true);
for (const id of secoes) { const p = pagina('', { hash: '#' + id }); check([p.mede, p.final, p.trocas.length], [true, '/#' + id, 0], id); }

// Varredura: todas as combinações de parâmetro, parâmetro, âncora e origem. Mede sempre, e nada proibido fica.
const PROIBIDO = /plantad|%40|@|11987654321|98765|52998224725|982\.247|token|code=|error/i;
const params = ['', 'utm_source=ig', 'utm_medium=paid', `utm_id=${idMeta}`, `utm_campaign=${idMeta}`, `utm_term=${idMeta}`, `utm_content=${idMeta}`, `utm_campaign=${nome}`,
  `fbclid=${fbclidLongo}`, 'brid=abc', 'gclid=12345678901', 'utm_source=', 'utm_term=%7B%7Badset.name%7D%7D', 'email=plantado%40exemplo.test', 'utm_term=plantado%2540exemplo.test', 'utm_content=plantado@exemplo.test',
  'tel=11987654321', 'utm_term=11-98765-4321', 'cpf=529.982.247-25', 'utm_content=52998224725', 'token=plantado', 'utm_source=access_token_plantado', 'code=plantado', 'access_token=plantado',
  'error=plantado', '%E0%A4%A', '=plantado', '&&', 'utm_source=ig&utm_source=plantado', '%75tm_source=plantado@x', 'UTM_SOURCE=plantado', 'x=' + 'plantado'.repeat(300)];
const ancoras = ['', '#', '#precos', '#planos', '#oferta', '#access_token=plantado&type=recovery', '#%E0%A4%A', '#precos?email=plantado%40x', '#plantado@exemplo.test'];
const origens = ['', 'https://l.instagram.com/', 'https://l.facebook.com/l.php?u=plantado', 'https://origem.test/conta?email=plantado%40exemplo.test#t', 'https://plantado:plantado@origem.test/a',
  'android-app://com.instagram.android/', 'android-app://com.outro.plantado/', 'plantado', 'javascript:plantado'];
let combinacoes = 0; const perdidas = [], vazou = [];
for (const a of params) for (const b of params) for (const hash of ancoras) for (const referrer of origens) {
  combinacoes++; const p = pagina('?' + [a, b].filter(Boolean).join('&'), { hash, referrer });
  if (!p.mede) perdidas.push([a, b, hash, referrer]);
  if (PROIBIDO.test(p.win.location.href) || PROIBIDO.test(p.origem)) vazou.push([p.win.location.href, p.origem]);
}
check([perdidas.slice(0, 3), vazou.slice(0, 3)], [[], []], 'varredura');
console.log(`varredura: ${combinacoes} combinações, ${combinacoes - perdidas.length} medidas, ${vazou.length} com dado proibido`);
for (const [de, para] of [['', ''], ['https://l.instagram.com/', 'https://l.instagram.com/'], ['https://l.facebook.com/l.php?u=x', 'https://l.facebook.com/'],
  ['https://origem.test/conta?email=pessoa%40exemplo.test#x', 'https://origem.test/'], ['https://perfil:senha@origem.test/a', 'https://origem.test/'],
  ['android-app://com.instagram.android/', 'android-app://com.instagram.android/'], ['android-app://com.facebook.katana', 'android-app://com.facebook.katana'],
  ['android-app://com.facebook.katana/https/pessoa', 'android-app://com.facebook.katana/'], ['android-app://com.outro.app/', ''],
  ['android-app://com.instagram.android.falso/', ''], ['javascript:/', ''], ['file:///c/pessoa', ''], ['invalido', '']]) {
  const p = pagina('', { referrer: de }); check([p.origem, p.mede, p.trocas.length], [para, true, 0], de);
}
check(pagina('', { referrer: 'https://origem.test/conta', fixa: true }).mede, false, 'se a origem não puder ser limpa, nada é medido');
check(pagina('', { referrer: 'https://l.instagram.com/', fixa: true }).mede, true);
// A limpeza roda na entrada, antes do roteador, e de novo a cada sincronização das tags.
const entrada = fs.readFileSync('index.js', 'utf8');
check(entrada.indexOf("import './lib/endereco-publico'") > 0 && entrada.indexOf("import './lib/endereco-publico'") < entrada.indexOf("import 'expo-router/entry'"), true);
check((fs.readFileSync('lib/medicao-landing.ts', 'utf8').match(/medicao\.permitido\(\),\s+paginaMedivel,/g) ?? []).length, 2);
for (const globais of [{}, { window: {} }, { window: {}, document: {} }]) load('lib/endereco-publico.ts', { ...globais, require: () => ({ limparEnderecoDaMedicao() { throw Error('sem página, não limpa'); } }) });
let limpezas = 0; load('lib/endereco-publico.ts', { window: { location: {} }, document: {}, require: () => ({ limparEnderecoDaMedicao() { limpezas++; } }) }); check(limpezas, 1);

// O aceite não transforma os formatos novos em parâmetros do checkout ou do aviso de iPhone.
const oferta = 'https://pay.cakto.com.br/oferta?coupon=teste';
check(consent.atribuirCampanha(oferta, anuncio, true), oferta + '&utm_source=meta&utm_medium=pago&fbclid=' + fbclidLongo);
check(consent.atribuirCampanha(oferta + '&utm_id=velho&fbclid=velho', anuncio, false), oferta);
check(consent.atribuirCampanha(oferta, '?utm_source=meta&%75tm_source=outra&utm_term=11-99999-0000&utm_content=access_token_abc123', true), oferta);
check(consent.atribuirCampanha(oferta, '?utm_source=meta&utm_content=api_key_exemplo&utm_id=campanha_teste', true), oferta + '&utm_source=meta');
check(consent.valorDeCampanhaValido(decodeURIComponent(nome)), false);
check(consent.CHAVES_CAMPANHA.includes('utm_id'), false);

let accepted=false, publicPage=true, ready=true, calls=[];
const transport = { iniciar: id=>calls.push(['start',id]), pronto:()=>ready, enviar:(id,event,data,eid)=>calls.push(['send',id,event,data,eid]), parar:()=>calls.push(['stop']) };
const create=(config={id:'123456789',liberado:true})=>pixel.criarPixel(config,()=>accepted,()=>publicPage,transport,()=>`evento-${calls.length}`);
for(const config of [{liberado:true},{id:'placeholder',liberado:true},{id:'123456789',liberado:false}]) {
  accepted=true;calls=[];const p=create(config);p.sincronizar();p.evento('PageView');check(calls.length,0);check(p.estado(),'Não configurado');
}
accepted=false;calls=[];const p=create();
p.sincronizar(); check(p.evento('PageView'),false);check(calls.length,0,'sem consentimento: zero start/envio');
accepted=true;ready=false;p.sincronizar();check(calls.length,1);check(p.evento('ViewContent'),false,'não guarda evento enquanto carrega');
ready=true;check(calls.length,1,'pronto não reenvia evento perdido');
check(p.evento('PageView'),true);check(p.evento('PageView'),false,'uma visita por entrada');
check(p.evento('ViewContent'),true);check(p.evento('ViewContent'),false,'preços só uma vez');
check(p.evento('Purchase'),false,'Purchase bloqueado em runtime');
check(p.evento('InitiateCheckout','email@fixture'),false,'plano livre bloqueado');
check(p.evento('InitiateCheckout','mensal'),true);check(p.evento('InitiateCheckout','anual'),true);
const sent = calls.filter(c=>c[0]==='send');
check(JSON.parse(JSON.stringify(sent[0][3])),{});
check(JSON.parse(JSON.stringify(sent[1][3])),{content_type:'product',content_ids:['grana-assinatura']});
check(JSON.parse(JSON.stringify(sent[2][3])),{content_type:'product',content_ids:['grana-mensal']});
check(p.evento('InitiateCheckout','semestral'),true);
check(JSON.parse(JSON.stringify(calls.filter(c=>c[0]==='send').at(-1)[3])),{content_type:'product',content_ids:['grana-semestral']});
check(new Set(sent.map(c=>c[4])).size,sent.length,'event_id por ocorrência');
accepted=false; const before = calls.filter(c=>c[0]==='send').length;p.sincronizar();check(p.evento('InitiateCheckout','mensal'),false);
check(calls.filter(c=>c[0]==='send').length,before,'revogação interrompe envio');
accepted=true;publicPage=false;check(p.evento('PageView'),false,'rota privada interrompe envio');

// Adaptador DOM REAL: SDK não é baixado neste teste. Todas as chamadas são dublês.
const browser={location:{hostname:'www.fixture.test'}}, cookies=[], scripts=[], sdkCalls=[];
const doc={querySelector:()=>null, createElement:()=>({remove(){this.removed=true;}}),head:{appendChild:s=>scripts.push(s)},set cookie(v){cookies.push(v);}};
const adapter=pixel.transportePixelWeb(browser,doc);
check(scripts.length,0);adapter.iniciar('123456789');check(scripts.length,1);check(adapter.pronto(),false);check(browser.fbq.disablePushState,true,'sem PageView automático da Meta no pushState');
browser.fbq.callMethod=(...args)=>sdkCalls.push(args);scripts[0].onload();check(adapter.pronto(),true);
adapter.enviar('123456789','ViewContent',{content_type:'product',content_ids:['grana-assinatura']},'event-fixture');
check(sdkCalls[0][0],'trackSingle');
adapter.parar();check(adapter.pronto(),false);check(browser.fbq,undefined);check(scripts[0].removed,true);check(scripts[0].onload,null);check(sdkCalls[1][1],'revoke');check(cookies.length>0,true);
for(const cookie of cookies)check(/^_fb[pc]=; Max-Age=0;/.test(cookie),true,'limpa só IDs de marketing');

// Microsoft Clarity: inicia na landing sem cookies (consentV2 negado) e só libera cookies após aceite.
const claritySdkCalls = [];
const clarityMod = load('lib/clarity.ts', {
  require: (id) => {
    if (id === './insistir-script') return semEspera;
    assert.equal(id, '@microsoft/clarity');
    return {
      default: {
        init: (pid) => claritySdkCalls.push(['init', pid]),
        consentV2: (opts) => claritySdkCalls.push(['consentV2', opts]),
        event: (name) => claritySdkCalls.push(['event', name]),
      },
    };
  },
});
check(clarityMod.CLARITY_PROJECT_ID_PADRAO, 'ymgmai34pz', 'ID padrão do Clarity configurado');
let cConsent = false, cPublic = true, cCalls = [];
const cTransport = {
  iniciar: (id) => cCalls.push(['init', id]),
  consentimento: (ok) => cCalls.push(['consent', ok]),
  evento: (ev) => cCalls.push(['event', ev]),
  parar: () => cCalls.push(['stop']),
};
for (const invalidId of ['', '   ', 'curto', 'id-invalido-com-traco']) {
  cCalls = [];
  const cInv = clarityMod.criarClarity(invalidId, () => true, () => true, cTransport);
  cInv.sincronizar();
  check(cInv.evento('PageView'), false);
  check(cInv.estado(), 'Não configurado');
  check(cCalls.length, 0);
}
cCalls = [];
const c = clarityMod.criarClarity('ymgmai34pz', () => cConsent, () => cPublic, cTransport);
c.sincronizar();
check(c.estado(), 'Ativo sem cookies');
check(cCalls, [['init', 'ymgmai34pz'], ['consent', false]], 'inicia sem cookies antes do aceite');
check(c.evento('PageView'), true);
check(c.evento('PageView'), false, 'PageView único por entrada');
check(c.evento('ViewContent'), true);
check(c.evento('ViewContent'), false, 'ViewContent único por entrada');
check(c.evento('InitiateCheckout_mensal'), true);
check(c.evento('InitiateCheckout_semestral'), true);
check(c.evento('InitiateCheckout_anual'), true);
check(c.evento('Purchase'), false, 'evento fora da lista recusado');
cConsent = true;
c.sincronizar();
check(c.estado(), 'Ativo com cookies');
check(cCalls.at(-1), ['consent', true], 'aceite libera cookies no Clarity');
cConsent = false;
c.sincronizar();
check(cCalls.at(-1), ['consent', false], 'revogação desliga cookies no Clarity');
cPublic = false;
c.sincronizar();
check(c.estado(), 'Bloqueado fora da landing');
check(cCalls.at(-1), ['stop'], 'sair da rota pública para o Clarity');

const cCookies = [];
let removedScript = false;
const cWin = { location: { hostname: 'www.granaponto.com.br' }, clarity: () => {} };
const cDoc = {
  getElementById: (id) => (id === 'clarity-script' && claritySdkCalls.some((x) => x[0] === 'init') ? { remove() { removedScript = true; } } : null),
  querySelector: () => null,
  set cookie(v) { cCookies.push(v); },
};
const cAdapter = clarityMod.transporteClarityWeb(cWin, cDoc);
cAdapter.iniciar('ymgmai34pz');
check(claritySdkCalls[0], ['init', 'ymgmai34pz']);
cAdapter.consentimento(false);
check(JSON.parse(JSON.stringify(claritySdkCalls[1])), ['consentV2', { ad_Storage: 'denied', analytics_Storage: 'denied' }]);
check(cCookies.every((ck) => /^_cl[cs]k=; Max-Age=0;/.test(ck)), true, 'limpa só cookies _clck e _clsk');
cAdapter.consentimento(true);
check(JSON.parse(JSON.stringify(claritySdkCalls[2])), ['consentV2', { ad_Storage: 'granted', analytics_Storage: 'granted' }]);
cAdapter.evento('ViewContent');
check(claritySdkCalls[3], ['event', 'ViewContent']);
cAdapter.parar();
check(removedScript, true);
check(cWin.clarity, undefined);

// Script que falhou: tenta de novo no mesmo endereço, com os mesmos tratadores, e para quando a medição para.
{
  const relogio = []; let ouvinte = null;
  const espera = load('lib/insistir-script.ts', { setTimeout: (f, ms) => { const i = { f, ms, vivo: true }; relogio.push(i); return i; }, clearTimeout: i => { i.vivo = false; } });
  const passar = () => { const i = relogio.find(x => x.vivo); if (!i) return null; i.vivo = false; i.f(); return i.ms; };
  const win = { location: { pathname: '/' }, addEventListener: (_, f, captura) => { assert.equal(captura, true); ouvinte = f; }, removeEventListener: (_, f) => { if (ouvinte === f) ouvinte = null; } };
  const postos = []; const doc = { createElement: () => ({ tagName: 'SCRIPT', remove() { this.fora = true; } }), head: { appendChild: s => postos.push(s) } };
  const onload = () => {}; const primeiro = { ...doc.createElement(), remove() { this.fora = true; }, src: 'https://tag.test/a.js', id: 'a', onload, referrerPolicy: 'no-referrer' };
  const trocas = []; let parar = espera.insistirNosScripts(win, doc, /^https:\/\/tag\.test\//, (v, n) => trocas.push([v, n]));
  ouvinte({ target: { tagName: 'IMG', src: 'https://tag.test/a.png' } }); ouvinte({ target: win }); ouvinte({ target: { tagName: 'SCRIPT', src: 'https://outro.test/a.js' } });
  check(relogio.length, 0, 'só script das tags');
  ouvinte({ target: primeiro }); check(postos.length, 0, 'espera antes de repetir'); check(passar(), 2000);
  check([postos.length, postos[0].src, postos[0].id, postos[0].onload === onload, postos[0].referrerPolicy, primeiro.fora, trocas.length], [1, primeiro.src, 'a', true, 'no-referrer', true, 1]);
  win.location.pathname = '/sign-in'; ouvinte({ target: postos[0] }); check(passar(), 5000); check(postos.length, 1, 'fora da página de vendas não carrega');
  win.location.pathname = '/'; check(passar(), 500); check(postos.length, 2);
  for (const ms of [15000, 30000]) { ouvinte({ target: postos.at(-1) }); check(passar(), ms); }
  ouvinte({ target: postos.at(-1) }); check(passar(), null, 'desiste depois da última');
  parar(); parar = espera.insistirNosScripts(win, doc, /^https:\/\/tag\.test\//); const antes = postos.length;
  ouvinte({ target: primeiro }); parar(); check([ouvinte, passar(), postos.length], [null, null, antes], 'parar cancela a tentativa marcada');
}

// Medição antecipada: o arquivo gerado liga as duas tags em `/`, uma vez, e a tela reaproveita a mesma medição.
{
  const { montar } = require('../scripts/gerar-medicao.cjs');
  const codigo = montar(undefined, { EXPO_PUBLIC_META_PIXEL_ID: '1234567890', EXPO_PUBLIC_META_PIXEL_ATIVO: 'true' });
  check(/process\.env|require\(/.test(codigo), false, 'nada do ambiente nem do empacotador sobra');
  const abrir = (endereco, { salvo = {}, standalone = false, bloqueado = false } = {}) => {
    const url = new URL(endereco, 'https://site.test'); const scripts = []; const intervalos = []; const ouvintes = {};
    const location = { protocol: 'https:', hostname: url.hostname, href: url.href, pathname: url.pathname, search: url.search, hash: url.hash };
    const guarda = { getItem: k => salvo[k] ?? null, setItem() {}, ...salvo };
    const win = { location, addEventListener: (nome, f) => { ouvintes[nome] = f; }, removeEventListener() {}, crypto: { randomUUID: () => 'id' },
      history: { state: null, replaceState(_, __, para) { const n = new URL(para, url); Object.assign(location, { href: n.href, search: n.search, hash: n.hash }); } } };
    Object.defineProperty(win, 'localStorage', { get() { if (bloqueado) throw Error('sem acesso'); return guarda; } });
    const criar = () => ({ tagName: 'SCRIPT', remove() { scripts.splice(scripts.indexOf(this), 1); } });
    const document = { referrer: '', cookie: '', createElement: criar, head: { appendChild: e => scripts.push(e) },
      getElementById: id => scripts.find(e => e.id === id) ?? null,
      getElementsByTagName: () => [{ parentNode: { insertBefore: e => scripts.push(e) } }],
      querySelector: q => scripts.find(e => e.src.includes(q.match(/"(.+)"/)[1])) ?? null };
    vm.runInNewContext(codigo, { window: win, document, navigator: {}, matchMedia: () => ({ matches: standalone }), URL, URLSearchParams, Date, console,
      setTimeout: () => 0, clearTimeout() {}, clearInterval: i => { i.vivo = false; }, setInterval: f => { const i = { f, vivo: true }; intervalos.push(i); return i; } });
    return { win, scripts, intervalos, ouvintes, salvo, tags: () => [scripts.filter(e => e.src.includes('fbevents')).length, scripts.filter(e => e.src.includes('clarity.ms/tag/')).length] };
  };
  const recusa = { 'grana.marketing.v1': JSON.stringify({ versao: 1, marketing: false, data: Date.now() - 1000 }) };
  const normal = abrir('/?utm_source=ig&brid=x#oferta');
  check(normal.tags(), [1, 1]); check(normal.win.location.href, 'https://site.test/?utm_source=ig', 'limpa antes de ligar');
  check(abrir('/', { bloqueado: true }).tags(), [1, 1], 'sem armazenamento a visita é medida');
  check(abrir('/', { salvo: recusa }).tags(), [0, 1], 'recusa: Clarity sem cookies e Pixel desligado');
  check(abrir('/', { salvo: { 'sb-projeto-auth-token': '{}' } }).tags(), [0, 0], 'sessão salva abre o app');
  check(abrir('/', { standalone: true }).tags(), [0, 0]);
  for (const rota of ['/inicio', '/sign-in', '/auth/callback?code=x', '/privacidade', '/experimentar']) check(abrir(rota).tags(), [0, 0], rota);
  // A tela assume sem contar de novo; sem a tela, sair de `/` desliga tudo.
  const pixels = () => normal.win.fbq.queue.filter(a => a[0] === 'trackSingle' && a[2] === 'PageView').length;
  normal.scripts.find(e => e.src.includes('fbevents')).onload(); check(pixels(), 1);
  const landing = load('lib/medicao-landing.ts', { window: normal.win, process: { env: {} }, require: () => ({}) }).medicaoDaLanding();
  check(landing === normal.win.granaMedicao, true); landing.assumida = true;
  landing.pixel.evento('PageView'); landing.clarity.evento('PageView'); check(pixels(), 1, 'uma visita');
  check(normal.win.clarity.q.filter(a => a[0] === 'event' && a[1] === 'PageView').length, 1);
  normal.intervalos[0].f(); check([normal.intervalos[0].vivo, normal.tags()], [false, [1, 1]]);
  const saiu = abrir('/'); saiu.intervalos[0].f(); check(saiu.tags(), [1, 1]);
  saiu.win.location.pathname = '/sign-in'; saiu.intervalos[0].f(); check(saiu.tags(), [0, 0]);
  // Recusa salva em outra aba antes de a tela assumir: o Pixel para na hora, e religar não repete a visita.
  const aba = abrir('/'); const avisar = () => aba.ouvintes.storage({ key: 'grana.marketing.v1' });
  aba.scripts.find(e => e.src.includes('fbevents')).onload(); const fila = aba.win.fbq.queue;
  check(fila.filter(a => a[2] === 'PageView').length, 1);
  Object.assign(aba.salvo, recusa); avisar(); check(aba.tags(), [0, 1], 'recusa em outra aba');
  delete aba.salvo['grana.marketing.v1']; aba.intervalos[0].f(); check(aba.tags(), [1, 1]);
  aba.scripts.find(e => e.src.includes('fbevents')).onload(); check(aba.win.fbq.queue.filter(a => a[2] === 'PageView').length, 0, 'religar não repete');
}

console.log(`consentimento-marketing: ${checks} verificações; módulos reais, zero rede/Meta.`);
