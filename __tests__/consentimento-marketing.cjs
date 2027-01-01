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
const pixel = load('lib/meta-pixel.ts', { require: () => consent });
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
// Como hoje: outra rota, âncora desconhecida e retorno de login não são tocados nem medidos.
for (const [search, opcoes] of [['?email=x', { pathname: '/app' }], ['?brid=x', { hash: '#access_token=abc' }], ['?brid=x', { hash: '#conta' }],
  ['?code=abc&brid=x', {}], ['?access_token=abc', {}], ['?refresh_token=abc', {}], ['?error=x&error_description=y', {}], ['?error_code=x', {}]]) {
  const p = pagina(search, { ...opcoes, referrer: 'https://origem.test/conta' });
  check([p.trocas.length, p.mede, p.origem], [0, false, 'https://origem.test/conta'], search);
}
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
check((fs.readFileSync('components/ConsentimentoMarketing.tsx', 'utf8').match(/consentimentoMarketingAtual,\s+paginaMedivel,/g) ?? []).length, 2);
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

console.log(`consentimento-marketing: ${checks} verificações; módulos reais, zero rede/Meta.`);
