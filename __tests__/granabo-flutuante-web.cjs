const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync('components/GranaboFlutuante.web.tsx', 'utf8');
const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
let hooks=[],cursor=0,effects=[],writes=[],opens=0,storageFails=false,stored=null;
let listeners={},cleanup=[],warnings=0;
const windowMock={innerWidth:1024,innerHeight:768,addEventListener:(k,f)=>listeners[k]=f,removeEventListener:k=>delete listeners[k],localStorage:{getItem(){if(storageFails)throw Error('blocked');return stored;},setItem(k,v){if(storageFails)throw Error('blocked');writes.push([k,v]);}}};
const exportsMock={};
class Observer{observe(){}disconnect(){cleanup.push(true);}}
let barraLateral=null,docListeners=[],janelaRegistrada=false,dialogos=[];
const documentMock={body:{},querySelectorAll:sel=>/role="dialog"/.test(sel)?dialogos:[],getElementById:id=>id==='barra-lateral'?barraLateral:null,
 addEventListener:(k,f)=>docListeners.push(f),removeEventListener:(k,f)=>{docListeners=docListeners.filter(g=>g!==f);}};
vm.runInNewContext(js, {exports:exportsMock,window:windowMock,document:documentMock,MutationObserver:Observer,ResizeObserver:Observer,requestAnimationFrame:f=>{f();return 1;},cancelAnimationFrame:()=>{},console:{warn:()=>warnings++},require(id){
 if(id==='react')return {useState(init){const n=cursor++;if(!(n in hooks))hooks[n]=init;return [hooks[n],v=>hooks[n]=typeof v==='function'?v(hooks[n]):v];},useRef(init){const n=cursor++;return hooks[n]??(hooks[n]={current:init});},useEffect(f){effects.push(f);}};
 if(id==='react/jsx-runtime')return {jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
 if(id==='./Granabo3D')return {default:'Granabo3D'};
 if(id==='@/lib/theme')return {theme:{accent2:'mint'}};
 // A regra "outra janela aberta" saiu para lib/ (o Granabô fixo usa a mesma): roda a de verdade.
 if(id==='@/lib/outra-janela-aberta'){const m={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/outra-janela-aberta.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:m,document:documentMock,require:()=>({haJanelaModalAberta:()=>janelaRegistrada})});return m;}
 throw Error(id);
}});
function render(){cursor=0;effects=[];return exportsMock.default({ativo:false,onPress:()=>opens++}).props;}
let props=render();const dispose=effects[0]();props=render();
assert.equal(props.style.width,104,'tamanho pedido na web');
assert.equal(props.style.height,104,'área de interação acompanha tamanho');
assert.equal(props.children.props.children.props.tamanho,104,'mascote acompanha tamanho');
assert.equal(props['aria-label'],'Abrir Granabô');
assert.equal(props.type,'button');
function evt(x,y,id=1){return {isPrimary:true,button:0,pointerId:id,clientX:x,clientY:y,currentTarget:{setPointerCapture(){}}};}
props.onPointerDown(evt(970,700));props.onPointerMove(evt(400,300));props.onPointerUp(evt(400,300));props.onClick({detail:1});
assert.equal(opens,0,'arrasto não abre');assert.equal(writes.length,1,'só arrasto escreve posição');
props=render();assert.ok(props.style.left<500,'posição muda durante gesto');
props.onClick({detail:0});assert.equal(opens,1,'teclado funciona após arrasto');
props.onPointerDown(evt(400,300));props.onPointerMove(evt(403,301));props.onPointerUp(evt(403,301));props.onClick({detail:1});assert.equal(opens,2,'tremor abaixo do limiar continua clique');
props.onPointerDown(evt(400,300));props.onPointerCancel(evt(400,300));props.onClick({detail:1});assert.equal(opens,2,'cancelamento não abre');
props.onPointerDown({...evt(400,300),button:2});props.onPointerMove(evt(100,100));assert.equal(writes.length,1,'botão secundário não arrasta');
windowMock.innerWidth=320;windowMock.innerHeight=480;listeners.resize();props=render();assert.ok(props.style.left+104<=320 && props.style.top+104<=480,'resize limita viewport');
dispose();assert.equal(Object.keys(listeners).length,0);assert.equal(cleanup.length,2);
hooks=[];storageFails=true;props=render();effects[0]();props=render();assert.equal(props.style.visibility,'visible','sem storage continua visível');
props.onPointerDown(evt(220,360));props.onPointerMove(evt(110,150));props.onPointerUp(evt(110,150));assert.equal(warnings,2,'falhas de leitura e escrita têm recibo');
const limit=exportsMock.limitarPosicao;
const plus={left:230,top:360,right:290,bottom:420};
const p=limit({x:230,y:360},320,480,[plus]);assert.ok(p.x+104<=plus.left || p.x>=plus.right || p.y+104<=plus.top || p.y>=plus.bottom,'desvia do + medido');
const tabs={left:20,top:430,right:300,bottom:480};
const q=limit({x:230,y:400},320,480,[plus,tabs]);assert.ok(q.y+104<=tabs.top,'não cobre navegação');
assert.ok(q.x>=0 && q.y>=0 && q.x+104<=320 && q.y+104<=480,'cabe em 320x480 com navegação e +');
assert.ok(q.x+104<=plus.left || q.x>=plus.right || q.y+104<=plus.top || q.y>=plus.bottom,'continua desviando do + com navegação');
for(const storedValue of ['invalid','{"x":null,"y":15}','{"x":1e300,"y":-1e300}']){
 hooks=[];stored=storedValue;storageFails=false;props=render();effects[0]();props=render();assert.ok(Number.isFinite(props.style.left) && props.style.left>=0 && props.style.left+104<=320,'storage inválido ou extremo limitado');
}
// Web larga (fase 2, 07/12/2026): com o trilho de 232 px, a coluna de 1200 px
// do corpo e os itens do trilho são obstáculos; o robô pousa no pé do trilho,
// acima do Perfil, mesmo que a posição salva esteja sobre os cartões.
const ret=(left,top,width,height)=>({left,top,right:left+width,bottom:top+height,width,height});
const perfil=ret(12,836,208,44);
barraLateral={getBoundingClientRect:()=>ret(0,0,232,900),querySelectorAll:()=>[{getBoundingClientRect:()=>perfil},{getBoundingClientRect:()=>ret(12,60,208,44)}]};
windowMock.innerWidth=1440;windowMock.innerHeight=900;
for(const salva of [null,'{"x":1300,"y":760}']){
 hooks=[];stored=salva;storageFails=false;props=render();effects[0]();props=render();
 const {left,top}=props.style;
 assert.ok(left+104<=232,'na web larga o robô fica no trilho, fora da coluna de conteúdo: '+salva);
 assert.ok(top+104<=perfil.top,'e não cobre o Perfil: '+salva);
}
// Ctrl K abre a conversa; com ela aberta, não abre de novo.
hooks=[];docListeners=[];props=render();effects.forEach(f=>f());const antesK=opens;
const tecla=(key,extra={})=>({key,ctrlKey:true,metaKey:false,altKey:false,shiftKey:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},...extra});
docListeners.forEach(f=>f(tecla('k')));assert.equal(opens,antesK+1,'Ctrl K abre o Granachat');
docListeners.forEach(f=>f(tecla('j')));assert.equal(opens,antesK+1,'outra tecla não abre');
// Com outra janela aberta, Ctrl K não empilha o Granachat por cima (auditoria
// M4): nem pelo registro do hook de acessibilidade, nem por um role="dialog"
// visível. O atalho do navegador continua bloqueado. Dialogo oculto não conta.
janelaRegistrada=true;let k=tecla('k');docListeners.forEach(f=>f(k));
assert.equal(opens,antesK+1,'com folha/seletor registrado, Ctrl K não abre');assert.equal(k.defaultPrevented,true,'e não cai no atalho do navegador');
janelaRegistrada=false;dialogos=[{getClientRects:()=>[{}]}];docListeners.forEach(f=>f(tecla('k')));
assert.equal(opens,antesK+1,'com role="dialog" visível, Ctrl K não abre');
dialogos=[{getClientRects:()=>[]}];docListeners.forEach(f=>f(tecla('k')));
assert.equal(opens,antesK+2,'diálogo oculto não bloqueia o atalho');
dialogos=[];
barraLateral=null;
const layout=fs.readFileSync('app/(app)/_layout.tsx','utf8');
assert.match(layout,/posicao === 3 \? \(\s*<BotaoGranabo/,'barra inferior mantém botão central no Android e na web compacta');
assert.match(layout,/Platform.OS === 'web' && temBarraLateral && !lugarFixo && \(\s*<GranaboFlutuante/,'flutuante só na web com barra lateral e sem a conversa fixa');
assert.match(layout,/temBarraLateral \? \(\s*<SideNav[\s\S]*?\) : \(\s*<FloatingTabBar/,'barra inferior e lateral usam o mesmo breakpoint');
assert.match(layout,/Platform.OS === 'web' \? ITENS_LATERAIS.filter/,'Android preserva lateral');
// Executa as duas ramificações do layout real ao cruzar o breakpoint, sem
// reimplementar a decisão de onde montar o mascote.
const layoutExports={};let lateral=false,plataforma='web';
const jsx=(type,props)=>({type,props});
vm.runInNewContext(ts.transpileModule(layout+'\nexport { AbasEmJavaScript };',{
 compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022},
}).outputText,{exports:layoutExports,require(id){
 if(id==='react')return {useState:v=>[v,()=>{}],useRef:v=>({current:v}),useCallback:f=>f,useMemo:f=>f(),useEffect:()=>{}};
 if(id==='react/jsx-runtime')return {jsx,jsxs:jsx};
 if(id==='react-native')return {Platform:{get OS(){return plataforma;}},StyleSheet:{create:v=>v},View:'View',useWindowDimensions:()=>({width:lateral?1440:390,height:900})};
 if(id==='expo-router')return {Tabs:'Tabs'};
 if(id==='@/lib/theme')return {theme:{},spacing:{},sombras:{},menta:()=>''};
 if(id==='@/lib/breakpoints')return {useBreakpoint:()=>({temBarraLateral:lateral})};
 if(id==='@/components/SuperficieVidro')return {BlocosEmDestaque:{Provider:'BlocosEmDestaque'}};
 if(id==='@/lib/painel-lateral')return {PainelLateral:{Provider:'PainelLateral'},larguraDoPainel:()=>0,ALTURA_FAIXA_TOPO:69,RESPIRO_MOLDURA:16};
 if(id==='@/lib/topo-da-inicio')return {pedirTopoDaInicio:()=>{}};
 if(id==='@/lib/rota-inicio')return {ROTA_INICIO:'/inicio',ABA_INICIO:'inicio',nomeDaAba:r=>r==='inicio'?'index':r};
 if(id==='@/lib/tab-bar')return {useTabBarInset:()=>({margem:0})};
 if(id==='@/lib/teclado')return {useKeyboardHeight:()=>0};
 if(id.startsWith('@/components/'))return {__esModule:true,default:id.split('/').at(-1)};
 if(id==='expo-linking'||id==='@/lib/deep-links'||id==='@/lib/wallet-context'||id==='@/lib/motion'||id==='@expo/vector-icons/Ionicons')return {};
 throw Error('Import inesperado: '+id);
}});
const nos=n=>n&&typeof n==='object'?[n,...[n.props?.children].flat(Infinity).flatMap(nos)]:[];
const routes=['index','lancamentos','credito','contas','graficos','desafios'].map(name=>({name,key:name}));
const tabProps={state:{routes,index:0},descriptors:Object.fromEntries(routes.map(r=>[r.key,{options:{}}])),navigation:{}};
for(const os of ['web','android'])for(const larga of [false,true,false,true]){
 plataforma=os;lateral=larga;
 const arvore=nos(layoutExports.AbasEmJavaScript());
 const tabs=arvore.find(n=>n.type==='Tabs');
 const barra=tabs.props.tabBar(tabProps);
 const flutuantes=arvore.filter(n=>n.type==='GranaboFlutuante').length;
 if(larga){
  assert.equal(barra.type,'SideNav');
  assert.equal(flutuantes,os==='web'?1:0);
  assert.equal(barra.props.itens.filter(i=>i.rota==='assistente').length,os==='web'?0:1);
 }else{
  const botoes=nos(barra.type(barra.props)).filter(n=>typeof n.type==='function'&&n.type.name==='BotaoGranabo');
  assert.equal(botoes.length,1,'compacto monta exatamente um Granabô na barra');
  assert.equal(flutuantes,0,'compacto nunca monta flutuante');
 }
}
console.log('Granabô web: gesto, limiar, clique, teclado, cancelamento, storage, resize, colisões e isolamento Android passaram.');
