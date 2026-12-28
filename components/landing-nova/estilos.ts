/**
 * Estilos da landing nova (prévia aprovada pelo Gabriel em 24/12/2026).
 *
 * Tudo vive dentro de `.gl`, que é também quem rola: o reset da Expo prende a
 * rolagem do `body`, e nenhuma regra daqui pode alcançar as telas do app.
 */
export const ESTILOS_LANDING = `
@font-face{font-family:"GL Machina";src:url("/telas/landing-nova/NeueMachina-Light.woff2") format("woff2");font-weight:300;font-display:swap}
@font-face{font-family:"GL Machina";src:url("/telas/landing-nova/NeueMachina-Regular.woff2") format("woff2");font-weight:400 700;font-display:swap}
/* Exceção explícita do Gabriel (25/12/2026): Ultrabold vale somente para os valores dos planos. */
@font-face{font-family:"GL Machina";src:url("/telas/landing-nova/NeueMachina-Ultrabold.woff2") format("woff2");font-weight:800;font-display:swap}
.gl{
  color-scheme:dark;
  --paper:#052229;--raised:#0b2d35;--abismo:#04475c;--fundo:#02141a;
  --ink:#effffa;--soft:#a6d9ce;--faint:#7fa9a0;--menta:#aeffe3;--verde:#1fa98d;
  --claro:#e4f8f0;--petroleo:#052229;--petroleo-soft:#25525a;
  --linha:rgba(174,255,227,.2);
  --borda:rgba(255,255,255,.14);
  --gut:20px;
}
.gl *{box-sizing:border-box;margin:0;padding:0}
.gl{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
.gl{background:var(--paper);color:var(--ink);font-family:var(--letra);font-weight:300;font-size:17px;line-height:1.55;overflow-x:hidden}
.gl img{display:block;max-width:100%;height:auto}
.gl a{color:inherit}
.gl h1,.gl h2,.gl h3{font-weight:400;text-wrap:balance}
.gl p{text-wrap:pretty}
.gl .w{max-width:1200px;margin:0 auto;padding:0 var(--gut)}
.gl .ic{width:24px;height:24px;flex:none}
.gl h2{font-size:32px;line-height:1.12;letter-spacing:-.01em}
.gl .lead{font-size:18px;color:var(--soft);max-width:34em}
.gl .pilula{display:inline-block;border:1px solid var(--borda);background:linear-gradient(165deg,rgba(255,255,255,.1),rgba(255,255,255,.03));border-radius:99px;padding:7px 16px;font-size:15px;line-height:1.4;color:var(--menta)}
.gl .claro .pilula,.gl .menta .pilula{border-color:rgba(5,34,41,.35);color:var(--petroleo);background:rgba(5,34,41,.06)}
.gl .link{color:var(--menta);text-decoration:underline;text-underline-offset:4px;text-decoration-thickness:1px;display:inline-block;padding:10px 0}
.gl .link:hover{text-decoration-thickness:2px}
.gl .claro .link,.gl .menta .link{color:var(--petroleo)}
.gl :focus-visible{outline:3px solid var(--menta);outline-offset:3px;border-radius:6px}
.gl .claro :focus-visible,.gl .menta :focus-visible{outline-color:var(--petroleo)}
.gl .btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:54px;padding:12px 24px;border-radius:14px;background:#edfff6;color:var(--petroleo);font:inherit;font-weight:400;font-size:17px;line-height:1.25;text-decoration:none;border:0;cursor:pointer;transition:background .2s,transform .2s}
.gl .btn:hover{background:#d4ffed}
.gl .btn:active{transform:scale(.98)}
.gl .btn.min{min-height:44px;padding:8px 16px;font-size:15px;border-radius:12px;background:transparent;color:var(--ink);border:1px solid rgba(255,255,255,.28)}
.gl .btn.min:hover{background:rgba(255,255,255,.08)}
.gl .claro .btn,.gl .menta .btn{background:var(--petroleo);color:var(--ink)}
.gl .claro .btn:hover,.gl .menta .btn:hover{background:#0b3a45}
.gl .nota{font-size:15px;color:var(--soft);min-height:1.5em}
.gl .nota:empty{min-height:0;margin-top:-10px}
.gl .claro .nota,.gl .menta .nota{color:var(--petroleo-soft)}
@font-face{font-family:"GL Aviso";src:url("/telas/landing-nova/roboto-latin-400-normal.woff2") format("woff2");font-weight:400;font-display:swap}
@font-face{font-family:"GL Aviso";src:url("/telas/landing-nova/roboto-latin-500-normal.woff2") format("woff2");font-weight:500;font-display:swap}
.gl{scroll-padding-top:72px}
.gl .btn.vaz{background:transparent;color:var(--ink);border:1px solid rgba(174,255,227,.5)}
.gl .btn.vaz:hover{background:rgba(174,255,227,.1)}
.gl .claro .btn.vaz,.gl .menta .btn.vaz{background:transparent;color:var(--petroleo);border-color:rgba(5,34,41,.55)}
.gl .claro .btn.vaz:hover,.gl .menta .btn.vaz:hover{background:rgba(5,34,41,.07)}
.gl .acoes{margin-top:28px;display:flex;flex-wrap:wrap;gap:12px}
.gl .nota{margin-top:10px}
.gl .nota:empty{margin-top:0}
.gl .fino{font-size:15px;color:var(--soft);margin-top:14px;max-width:34em}
.gl .claro .fino{color:var(--petroleo-soft)}.gl .menta .fino{color:#0b3a45}
.gl .topo{position:sticky;top:12px;z-index:30;height:0}
/* Vidro transparente sobre a cor de trás. Em seção clara ou menta (.dia) o véu fica leve e o logo passa ao escuro oficial.
   Só desfoque no filtro: somar saturação ou distorção faz o Chrome mostrar o texto de trás nítido junto das bordas. */
.gl .vidro{position:relative;isolation:isolate;display:flex;align-items:center;justify-content:space-between;gap:12px;width:calc(100% - 24px);max-width:1320px;height:60px;margin:0 auto;padding:0 8px 0 20px;border-radius:30px;border:1px solid rgba(255,255,255,.14);
  background-color:rgba(4,24,30,.12);
  -webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.16),0 8px 24px rgba(0,14,18,.12);transition:background-color .3s ease-out,border-color .3s ease-out,box-shadow .3s ease-out}
.gl .vidro::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:radial-gradient(220px 60px at var(--x,22%) 0,rgba(255,255,255,.05),transparent 72%);pointer-events:none}
.gl .vidro.dia{background-color:rgba(255,255,255,.16);border-color:rgba(5,34,41,.10);box-shadow:inset 0 1px 0 rgba(255,255,255,.42),0 8px 24px rgba(5,34,41,.08)}
.gl .marca{position:relative;display:block;width:98px;flex:none}
.gl .marca img{width:100%;transition:opacity .3s ease-out}
.gl .marca .tinta{position:absolute;inset:0;opacity:0}
.gl .dia .marca .tinta{opacity:1}
.gl .dia .marca img:first-child{opacity:0}
.gl .topo .btn{transition:background-color .3s ease-out,color .3s ease-out,transform .2s}
.gl .topo .dia .btn{background:var(--petroleo);color:var(--ink)}
.gl .topo .dia .btn:hover{background:#0b3a45}
.gl .topo .dia :focus-visible{outline-color:var(--petroleo)}
.gl .topo-b{display:flex;gap:8px}
.gl .topo .btn{white-space:nowrap;min-height:44px;padding:8px 18px;font-size:15px;border-radius:22px}
.gl .topo .btn.vaz{border-color:rgba(255,255,255,.34);background:rgba(255,255,255,.08)}
.gl .barra{position:fixed;left:0;right:0;bottom:0;z-index:20;display:none;gap:10px;padding:8px;margin:0 12px calc(12px + env(safe-area-inset-bottom,0px));border-radius:26px;border:1px solid rgba(255,255,255,.2);background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.04)),rgba(5,38,46,.62);-webkit-backdrop-filter:blur(14px) saturate(180%);backdrop-filter:blur(14px) saturate(180%);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 16px 36px rgba(0,14,18,.34)}
.gl .barra.on{display:flex}
.gl .barra .btn{flex:1;min-height:48px;padding:8px 10px;font-size:15px;border-radius:19px}
/* Botão de baixo em destaque: menta da marca, halo que respira e descansa. O halo é uma camada atrás do botão; o texto não se mexe. */
.gl .barra{border-radius:99px;border-color:rgba(174,255,227,.42);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 14px 34px -10px rgba(3,30,36,.55)}
.gl .barra .btn{position:relative;min-height:50px;border-radius:99px;font-size:17px;white-space:nowrap;background:linear-gradient(180deg,#c4ffeb,#7deaca);color:var(--petroleo);box-shadow:inset 0 1px 0 rgba(255,255,255,.75),0 8px 22px -8px rgba(31,169,141,.75)}
.gl .barra .btn:hover{background:linear-gradient(180deg,#d6fff1,#93f0d4)}
.gl .barra::before{content:"";position:absolute;inset:8px;z-index:-1;border-radius:99px;background:#46d9b4;opacity:0;pointer-events:none;animation:gl-respira 5s cubic-bezier(.42,0,.58,1) infinite}
@keyframes gl-respira{0%{opacity:0;transform:scale(1)}12%{opacity:.9;transform:scale(1.012,1.12)}42%,100%{opacity:0;transform:scale(1.07,1.8)}}
/* A primeira tela enche a janela; em janela muito alta para em 1160px, sem nunca descer de 77%.
   Sem corte aqui: as fitas descem sobre a seção seguinte (z-index), e o bloco delas já corta as laterais. */
.gl .hero{position:relative;z-index:1;display:flex;flex-direction:column;min-height:max(77vh,min(100vh,1160px));min-height:max(77svh,min(100svh,1160px));background:
  radial-gradient(ellipse 58% 62% at 70% 60%,rgba(38,158,140,.62),transparent 74%),
  radial-gradient(ellipse 60% 50% at 100% 0%,rgba(4,71,92,.9),transparent 72%),
  linear-gradient(180deg,#052229,#031a20)}
.gl .hero .w{flex:1 0 auto;width:100%;display:flex;flex-direction:column;justify-content:center;padding-top:104px;padding-bottom:8px}
/* Fitas cruzadas na base da abertura, invadindo --desce da segunda dobra (pedidos do Gabriel, 25/12/2026). As duas giram pelo mesmo ponto, a
   40% da tela (45vw, porque a fita começa em -5vw), e ali fica o X. O ângulo cresce em tela estreita para uma fita não
   cobrir a outra inteira. --sobe é 60vw (o lado mais longo) vezes a tangente de --giro: mude os dois juntos.
   --reserva é o espaço que o bloco ocupa além da fita: fixo, para mexer no ângulo sem mudar a altura da abertura.
   Os 48px a mais embaixo, devolvidos na margem, são para a sombra se desfazer antes do corte.
   Sem gap entre os dois grupos da trilha, senão o laço dá um tranco. 84s = 28s por volta da lista, com três voltas
   em cada grupo. */
.gl .grana-fitas{--desce:20px;top:var(--desce);--giro:5deg;--sobe:5.25vw;--reserva:calc(17.64vw + 24px);position:relative;flex:none;display:grid;grid-template-columns:100%;overflow:hidden;margin-bottom:-48px;padding:calc(var(--reserva) - var(--sobe)) 0 calc(var(--sobe) + 48px);pointer-events:none}
@media (min-width:560px){.gl .grana-fitas{--giro:3.5deg;--sobe:3.67vw;--reserva:calc(12.28vw + 24px)}}
@media (min-width:760px){.gl .grana-fitas{--giro:2.8deg;--sobe:2.94vw;--reserva:calc(10.52vw + 24px)}}
@media (min-width:980px){.gl .grana-fitas{--desce:26px;--giro:2.2deg;--sobe:2.31vw;--reserva:calc(7.88vw + 24px)}}
@media (min-width:1440px){.gl .grana-fitas{--giro:1.8deg;--sobe:1.89vw}}
@media (min-width:1600px){.gl .grana-fitas{--giro:1.6deg;--sobe:1.68vw;--reserva:calc(7vw + 24px)}}
.gl .grana-fita{pointer-events:auto;grid-area:1/1;position:relative;width:110vw;margin-left:-5vw;overflow:hidden;white-space:nowrap;transform-origin:45vw 50%;transform:rotate(calc(var(--giro) * -1));background:var(--menta);color:var(--petroleo)}
.gl .grana-fita--a{z-index:2;box-shadow:0 4px 12px rgba(0,26,32,.1),0 10px 30px rgba(0,26,32,.14)}
.gl .grana-fita--b{z-index:1;transform:rotate(var(--giro));background:var(--abismo);color:var(--ink)}
.gl .grana-fita__trilha{display:flex;width:max-content;animation:grana-fita-rolar 84s linear infinite;will-change:transform}
.gl .grana-fita--b .grana-fita__trilha{animation-direction:reverse}
.gl .grana-fita__grupo{display:flex;flex-shrink:0;gap:2rem;padding:.5rem 2rem .5rem 0;list-style:none;font-size:14px;font-weight:400;line-height:1.4;letter-spacing:.04em;text-transform:uppercase}
.gl .grana-fita__grupo li::after{content:"•";margin-left:2rem;opacity:.6}
@keyframes grana-fita-rolar{to{transform:translateX(-50%)}}
@media (hover:hover){.gl .grana-fita:hover .grana-fita__trilha{animation-play-state:paused}}
.gl .onde{scroll-margin-top:-60px}
.gl .hero h1{font-size:40px;line-height:1.05;letter-spacing:-.02em;margin:0 0 16px}
.gl .hero h1 span{color:var(--menta)}
.gl .hero h1 .junto{color:inherit}
.gl .hero-cena{margin:34px -14px 0 -8px}
.gl .hero-cena img{width:100%}
.gl .claro{background:var(--claro);color:var(--petroleo)}
.gl .claro .lead{color:var(--petroleo-soft)}
.gl .sec{padding:76px 0}
.gl .onde h2 em{font-style:normal;color:#0d7d74;display:block}
.gl .onde .lead{margin-top:20px}
.gl .some li span:last-child{white-space:nowrap}
.gl .some{list-style:none;margin-top:40px;font-size:22px;line-height:1.2;font-weight:400}
.gl .some li{display:flex;justify-content:space-between;gap:16px;padding:13px 0;border-bottom:1px solid rgba(5,34,41,.16)}
.gl .some li:nth-child(2){opacity:.8}.gl .some li:nth-child(3){opacity:.62}.gl .some li:nth-child(4){opacity:.44}.gl .some li:nth-child(5){opacity:.28}.gl .some li:nth-child(6){opacity:.15}
.gl .tres{margin-top:56px;display:grid;gap:28px}
.gl .tres h3{font-size:21px;line-height:1.25;margin-bottom:6px}
.gl .tres p{color:var(--petroleo-soft)}
.gl .cel{filter:drop-shadow(0 26px 44px rgba(0,10,14,.34))}
.gl .anotar{background:linear-gradient(180deg,#052229,#07343f);overflow:hidden;padding-bottom:0}
.gl .anotar .lead{margin-top:16px}
.gl .jeitos{margin:40px calc(var(--gut)*-1) 0;padding:0 var(--gut);display:flex;gap:18px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 var(--gut);scrollbar-width:none}
.gl .jeitos::-webkit-scrollbar{display:none}
.gl .jeito{flex:0 0 min(76vw,290px);scroll-snap-align:start}
.gl .jeito h3{display:flex;align-items:center;gap:10px;font-size:24px;line-height:1.2;margin-bottom:8px}
.gl .jeito h3 .ic{color:var(--menta)}
.gl .jeito p{color:var(--soft);font-size:16px;line-height:1.5;margin-bottom:24px;min-height:4.5em}
.gl .corta{position:relative;overflow:hidden;height:0;padding-top:164%}
.gl .corta .cel{position:absolute;left:0;top:0;width:100%}
/* No celular os três blocos nascem empilhados. Com JavaScript e movimento ligados, rolagem-jeitos.ts prende a dobra e a rolagem leva de lado. */
.gl .passos{display:none}
@media (max-width:759px){
  .gl .jeitos{display:grid;grid-template-columns:minmax(0,1fr);gap:52px;overflow:visible}
  .gl .jeito p{min-height:0}
  .gl .jeito .corta{width:min(100%,290px);height:auto;padding-top:0;aspect-ratio:1/1.64;margin:0 auto}
  .gl .anotar.guiada{overflow:visible;padding:0;height:calc(var(--palco) + var(--curso))}
  .gl .guiada>.w{position:sticky;top:0;height:var(--palco);padding-top:92px;overflow:hidden;overflow:clip}
  .gl .guiada .lead{margin-top:10px;font-size:17px;line-height:1.45}
  .gl .guiada .passos{display:flex;gap:6px;margin-top:16px}
  .gl .passos i{width:28px;height:4px;border-radius:4px;background:var(--menta);opacity:.24;transition:opacity .25s ease-out}
  .gl .passos i.on{opacity:1}
  .gl .guiada .jeitos{display:flex;gap:0;margin-top:20px;padding:0;will-change:transform}
  .gl .guiada .jeito{flex:0 0 100%;padding:0 var(--gut)}
  .gl .guiada .jeito p{min-height:var(--texto,0);margin-bottom:20px}
  .gl .guiada .jeito .corta{width:var(--cel);aspect-ratio:auto;overflow:visible}
  .gl .guiada .corta .cel{position:static}
  .gl .guiada.lado .jeito{display:grid;grid-template-columns:minmax(0,1fr) var(--cel,150px);grid-template-rows:auto 1fr;column-gap:16px}
  .gl .guiada.lado .jeito h3{flex-direction:column;align-items:flex-start;gap:8px;font-size:20px;padding-top:10px}
  .gl .guiada.lado .jeito p{margin:0;grid-row:2;text-wrap:balance}
  .gl .guiada.lado .jeito .corta{grid-column:2;grid-row:1/3;margin:0}
}
.gl .menta{background:var(--menta);color:var(--petroleo)}
.gl .menta .lead{color:#0b3a45}
.gl .banco{overflow:hidden;padding-bottom:0}
.gl .banco h2{margin:18px 0 18px}
.gl .bancos{font-size:21px;line-height:1.35;font-weight:400;margin-top:28px;max-width:24em}
.gl .bancos small{display:block;font-size:16px;font-weight:300;color:#0b3a45;margin-bottom:6px}
.gl .android{position:relative;width:310px;height:540px;margin:44px auto 0;font-size:13px;overflow:hidden}
.gl .android>img{width:100%;max-width:none}
.gl .bandeja{position:absolute;left:7.9%;right:8.1%;top:168px;display:grid;gap:6px;font-family:var(--letra-aviso);font-weight:400}
.gl .av{display:flex;gap:.75em;background:#2b2c2f;color:#e4e4e6;border-radius:1.75em;padding:.95em 1.05em 1em .9em;line-height:1.38;box-shadow:0 .35em 1em rgba(0,10,14,.28)}
.gl .av i{flex:none;width:2.5em;height:2.5em;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff}
.gl .av i svg{width:1.45em;height:1.45em}
.gl .av i{overflow:hidden}.gl .av i img{width:2.68em;height:2.68em;max-width:none}
.gl .av small{display:block;font-size:.88em;color:#b4b5b9}
.gl .av strong{display:block;font-weight:500;font-size:1.06em;color:#f1f1f3}
.gl .av span{display:block;color:#c9cacd}
.gl .av.g{background:#33363a}
.gl .gran{background:radial-gradient(ellipse 50% 60% at 14% 60%,rgba(31,169,141,.42),transparent 72%),linear-gradient(180deg,#02141a,#06323a);overflow:hidden}
.gl .gran-in{display:grid;grid-template-columns:minmax(0,1fr);gap:36px}
.gl .gran-t{min-width:0}
.gl .gran-c{width:100%;max-width:460px;margin:0 auto}
.gl .gran .lead{margin-top:14px}
.gl .gran .mascote{width:158px;margin:-4px 0 10px -16px}
.gl .tente{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}
.gl .tente button{font:inherit;font-size:16px;line-height:1.3;text-align:left;min-height:46px;padding:10px 16px;border-radius:14px 14px 14px 4px;border:1px solid rgba(174,255,227,.34);background:rgba(174,255,227,.06);color:var(--ink);cursor:pointer}
.gl .tente button:hover{background:rgba(174,255,227,.14)}
.gl .chat{display:flex;flex-direction:column;height:600px;width:100%;border-radius:20px;border:1px solid rgba(174,255,227,.24);background:linear-gradient(162deg,#123840 0%,#06343a 34%,#042a31 62%,#051d25 100%);box-shadow:0 34px 60px rgba(0,10,14,.45);overflow:hidden}
.gl .chat-c{display:flex;align-items:center;gap:10px;margin:0 20px;padding:12px 0;border-bottom:1px solid rgba(174,255,227,.2);font-size:19px;font-weight:400}
.gl .chat-c img{width:42px;height:42px;margin:-1px}
.gl .falas{flex:1;overflow-y:auto;padding:18px 20px 8px;display:flex;flex-direction:column;gap:10px;scrollbar-width:thin;scrollbar-color:rgba(174,255,227,.25) transparent}
.gl .vazio{margin:auto 0;text-align:center}
.gl .vazio>*{margin-bottom:10px}
.gl .vazio img{width:109px;margin:2px auto 5px}
.gl .oi{display:inline-block;border:1px solid rgba(174,255,227,.3);border-radius:99px;background:#0b2d35;color:var(--menta);font-size:13px;padding:3px 14px}
.gl .vazio b{display:block;font-size:20px;font-weight:400}
.gl .vazio p{font-size:15px;color:var(--soft);line-height:1.45;max-width:300px;margin:0 auto 14px}
.gl .sug{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:0}
.gl .sug button{width:100%;min-width:0;padding:6px;font:inherit;font-size:15px;color:var(--ink);min-height:56px;border-radius:14px;border:1px solid rgba(174,255,227,.16);background:rgba(174,255,227,.05);cursor:pointer}
.gl .sug button:hover{background:rgba(174,255,227,.12)}
.gl .f{max-width:80%;padding:11px 16px;border-radius:16px;font-size:16px;line-height:1.42;overflow-wrap:anywhere}
.gl .f.eu{align-self:flex-end;background:#04475c;border-bottom-right-radius:4px}
.gl .f.ele{align-self:flex-start;background:rgba(5,34,41,.4);border:1px solid rgba(174,255,227,.12)}
.gl .f.pensa{color:var(--soft);font-size:15px}
.gl .entra{display:flex;gap:8px;padding:10px 20px 18px}
.gl .entra input{flex:1;min-width:0;height:46px;border-radius:23px;border:1px solid rgba(174,255,227,.18);background:rgba(5,34,41,.4);color:var(--ink);font:inherit;font-size:16px;padding:0 16px}
.gl .entra input::placeholder{color:var(--faint);opacity:1}
.gl .entra button{width:46px;height:46px;border-radius:50%;border:0;background:var(--menta);color:var(--petroleo);display:flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
.gl .chat-n{text-align:center;font-size:14px;color:var(--faint);margin-top:12px}
.gl .mes-in{display:grid;grid-template-columns:minmax(0,1fr);gap:26px}
.gl .abas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:26px}
.gl .abas button{width:100%;min-width:0;font:inherit;text-align:left;color:var(--petroleo);background:transparent;border:1px solid rgba(5,34,41,.24);border-radius:14px;padding:12px 14px;min-height:52px;cursor:pointer}
.gl .abas b{display:block;font-weight:400;font-size:18px;line-height:1.25}
.gl .abas span{display:none}
.gl .abas button[aria-pressed=true]{background:var(--petroleo);color:var(--ink);border-color:var(--petroleo)}
.gl .diz{font-size:17px;color:var(--petroleo-soft);min-height:3.1em}
.gl .telas{position:relative;width:290px;margin:0 auto}
.gl .telas img{width:100%;filter:drop-shadow(0 26px 40px rgba(5,60,60,.26))}
.gl .telas img+img{position:absolute;inset:0;opacity:0}
.gl .telas.js img{transition:opacity .35s ease-out}
.gl .telas.js img:not(.on){opacity:0}
.gl .telas.js img.on{opacity:1}
.gl .mais{margin-top:44px;border-top:1px solid rgba(5,34,41,.22);padding-top:20px;color:var(--petroleo-soft);max-width:52em}
.gl .demo{background:radial-gradient(ellipse 70% 50% at 50% 62%,rgba(31,169,141,.34),transparent 72%),linear-gradient(180deg,#02141a,#052229);overflow:hidden}
.gl .demo-t{max-width:760px}
.gl .demo h2{margin-bottom:14px}
.gl .janela{display:none;position:relative;margin-top:52px;border-radius:18px;overflow:hidden;border:1px solid rgba(174,255,227,.2);box-shadow:0 40px 80px rgba(0,8,12,.6);cursor:pointer}
.gl .janela img{width:100%;height:auto;transition:transform .6s cubic-bezier(.2,.7,.2,1)}
.gl .janela:hover img{transform:scale(1.012)}
.gl .janela::after{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 60% 70% at 50% 52%,rgba(2,20,26,.36),rgba(2,20,26,.06) 70%);transition:opacity .3s}
.gl .janela:hover::after{opacity:.6}
.gl .janela .btn{position:absolute;z-index:2;left:50%;top:50%;transform:translate(-50%,-50%);white-space:nowrap;min-height:64px;padding:14px 32px;font-size:20px;gap:12px;box-shadow:0 18px 44px rgba(0,10,14,.5)}
.gl .janela .btn:active{transform:translate(-50%,-50%) scale(.98)}
.gl .mexe{margin-top:30px;display:grid;justify-items:center}
.gl .dica{display:flex;align-items:center;gap:10px;width:100%;max-width:360px;min-height:64px;padding:8px 16px 8px 10px;margin-bottom:18px;border-radius:20px 20px 20px 6px;border:1px solid rgba(255,255,255,.2);background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,.04)),rgba(5,38,46,.6);font-size:16px;line-height:1.35}
.gl .dica img{flex:none;width:46px;height:46px;margin:-1px}
.gl .ap{position:relative;width:min(88vw,360px)}
.gl .ap-m{width:100%;height:auto}
.gl .sim{position:relative;overflow:hidden;background:#052229}
.gl .ap .sim{position:absolute;left:6.25%;top:2.68%;width:87.5%;height:94.58%;border-radius:5.8%/2.71%}
.gl .sim>img{position:absolute;inset:0;width:100%;height:100%}
.gl .sim>img.vem{animation:gl-vem .2s ease-out both}
@keyframes gl-vem{from{opacity:0}}
.gl .volta{font:inherit;font-size:16px;min-height:48px;margin-top:10px;padding:8px 18px;border:0;background:transparent;color:var(--soft);text-decoration:underline;text-underline-offset:4px;cursor:pointer}
.gl .palco:not([open]){display:none}
.gl .palco{position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:transparent;color:var(--ink);overflow:hidden}
.gl .palco[open]{display:grid;place-items:center}
.gl .palco::backdrop{background:rgba(0,8,11,.84);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px);animation:gl-vem .3s ease-out}
.gl .palco-in{width:min(94vw,1640px,calc((100vh - 132px)*1.935))}
.gl .palco-b{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:14px}
.gl .palco .dica{margin:0;max-width:640px;min-height:56px;font-size:18px}
.gl .palco .sim{width:100%;padding-top:51.67%;border-radius:16px;box-shadow:0 0 0 1px rgba(174,255,227,.26),0 40px 100px rgba(0,0,0,.6)}
.gl .fecha{flex:none;display:inline-flex;align-items:center;gap:10px;font:inherit;font-size:17px;min-height:52px;padding:8px 22px 8px 16px;border-radius:26px;border:1px solid rgba(255,255,255,.34);background:rgba(255,255,255,.12);color:var(--ink);cursor:pointer}
.gl .fecha:hover{background:rgba(255,255,255,.22)}
.gl .fecha .ic{width:26px;height:26px}
.gl.preso{overflow:hidden}
.gl .dois{position:relative;z-index:1;display:grid;gap:22px;margin-top:40px}
.gl .dois h3{font-size:24px;line-height:1.2;margin-bottom:6px}
.gl .dois p{color:var(--soft)}
.gl .lemb h2{max-width:14em}
.gl .par{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;margin-top:36px}
.gl .quadro{position:relative;display:flex;flex-direction:column;overflow:hidden;border-radius:32px;color:var(--ink)}
.gl .q-t{padding:30px 26px 0;max-width:30em}
.gl .quadro h3{font-size:26px;line-height:1.15;margin-bottom:10px}
.gl .quadro .q-t p{line-height:1.5}
.gl .q1{background:radial-gradient(ellipse 80% 46% at 88% 34%,rgba(174,255,227,.95),transparent 72%),radial-gradient(ellipse 90% 60% at 0 100%,#0a7f8c,transparent 74%),linear-gradient(170deg,#7fe9cf,#2aa9a4 62%,#0f6f7c);color:var(--petroleo)}
.gl .q2{background:radial-gradient(ellipse 74% 46% at 50% 72%,rgba(46,190,160,.55),transparent 74%),linear-gradient(180deg,#052229,#06363f)}
.gl .q2 .q-t p{color:var(--soft)}
.gl .noite{position:relative;margin-top:auto;padding:34px 14px 16px;font-family:var(--letra-aviso)}
.gl .hora{font-size:68px;line-height:1;font-weight:400;letter-spacing:-.02em;padding-left:12px;color:var(--petroleo)}
.gl .data{font-size:16px;line-height:1.4;font-weight:500;padding-left:15px;margin-top:4px;color:#0b3a45}
.gl .bo{position:absolute;right:13px;top:11px;width:29.4vw;max-width:128px}
.gl .avs{position:relative;display:grid;gap:7px;margin-top:20px;font-size:14.5px;font-weight:400}
.gl .avs .av{box-shadow:0 8px 22px rgba(3,48,56,.24)}
.gl .q-cel{position:relative;flex:1 0 430px;min-height:430px;margin-top:30px;overflow:hidden}
.gl .q-cel img{position:absolute;left:50%;top:0;width:290px;max-width:none;margin-left:-145px;filter:none}
.gl .planos{position:relative;background:radial-gradient(ellipse 46% 44% at 50% 46%,rgba(46,190,160,.5),transparent 74%),radial-gradient(ellipse 50% 40% at 0% 100%,rgba(4,90,116,.6),transparent 74%),linear-gradient(180deg,#02141a,#05303a 55%,#052229);overflow:hidden;overflow:clip;scroll-margin-top:-28px}
.gl .planos-t{text-align:center;max-width:820px;margin:0 auto}
.gl .planos-t .lead{margin:16px auto 0}
.gl .planos-t .lead+.lead{margin-top:4px}
.gl .ofertas{isolation:isolate;display:grid;grid-template-columns:minmax(0,1fr);gap:18px;--sobe:88px;margin-top:calc(var(--sobe) + 42px)}
.gl .oferta{position:relative;display:flex;flex-direction:column;border-radius:28px;padding:26px 22px 22px;border:1px solid rgba(255,255,255,.14);background:linear-gradient(165deg,rgba(255,255,255,.12),rgba(255,255,255,.03) 48%,rgba(174,255,227,.06)),rgba(6,44,52,.55);box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 24px 50px rgba(0,12,16,.28)}
.gl .oferta h3{font-size:30px;line-height:1.1}
.gl .oferta>p{color:var(--soft);font-size:16px;line-height:1.45;margin-top:8px}
.gl .valor{display:none;flex-wrap:wrap;align-items:baseline;gap:6px 10px;font-size:44px;line-height:1;letter-spacing:-.02em;margin-top:22px;white-space:nowrap}
.gl .valor small{font-size:16px;letter-spacing:0;font-weight:300}
.gl .oferta.an .valor{font-size:52px}
/* O número encolhe só o que falta para o período caber na mesma linha, em qualquer largura de cartão. */
.gl .valor{container-type:inline-size;column-gap:8px}
.gl .valor>span{font-weight:800;font-size:min(42px,calc(19.2cqw - 22px))}
.gl .oferta.an .valor>span{font-size:min(50px,calc(19.2cqw - 14.5px))}
.gl.com-preco .valor{display:flex}
.gl .oferta>.conta{font-size:15px;margin-top:12px}
.gl .med{list-style:none;display:grid;gap:15px;margin:24px 0 20px}
.gl .med li{display:grid;grid-template-columns:1fr auto;gap:3px 12px;align-items:end;font-size:15px;line-height:1.3;color:var(--soft)}
.gl .med b{font-weight:400;font-size:23px;line-height:1;color:var(--ink)}
.gl .trilho{grid-column:1/3;height:7px;border-radius:9px;background:rgba(174,255,227,.13);overflow:hidden}
.gl .trilho i{display:block;height:100%;width:var(--v);border-radius:9px;background:linear-gradient(90deg,#1fa98d,#aeffe3);transform-origin:0 50%}
.gl .tem{list-style:none;display:grid;gap:9px;font-size:15px;line-height:1.4;padding-top:18px;border-top:1px solid rgba(174,255,227,.18);margin-bottom:22px}
.gl .tem li{display:flex;gap:9px}
.gl .tem .ic{width:18px;height:18px;margin-top:2px;color:var(--menta)}
.gl .tem .nao-tem{color:var(--faint)}
.gl .saidas{display:grid;gap:10px;margin-top:auto}
.gl .saidas .btn{width:100%}
.gl .saidas .nota:not(:empty){margin-top:0}
.gl .btn .ic{width:20px;height:20px}
.gl .btn{gap:9px}
.gl .oferta.an{order:-1;color:var(--petroleo);border-color:rgba(255,255,255,.7);background:radial-gradient(ellipse 90% 60% at 10% 0,rgba(255,255,255,.75),transparent 70%),linear-gradient(160deg,#c4ffea 0%,#8ff2d6 48%,#4cc9c8 100%);box-shadow:inset 0 2px 0 rgba(255,255,255,.9),0 34px 80px rgba(30,190,160,.34)}
.gl .oferta.an>p,.gl .oferta.an .med li{color:#0b3a45}
.gl .oferta.an .med b{color:var(--petroleo)}
.gl .oferta.an .trilho{background:rgba(5,34,41,.14)}
.gl .oferta.an .trilho i{background:linear-gradient(90deg,#052229,#0d5f68)}
.gl .oferta.an .tem{border-color:rgba(5,34,41,.22)}
.gl .oferta.an .tem .ic{color:var(--petroleo)}
.gl .oferta.an .btn{background:var(--petroleo);color:var(--ink);min-height:60px;font-size:18px}
.gl .oferta.an .btn:hover{background:#0b3a45}
.gl .oferta.an .btn.vaz{background:transparent;color:var(--petroleo);border-color:rgba(5,34,41,.55);min-height:54px;font-size:16px}
.gl .oferta.an .btn.vaz:hover{background:rgba(5,34,41,.08)}
.gl .oferta.an .nota{color:#0b3a45}
.gl .selo{align-self:flex-start;background:var(--petroleo);color:var(--menta);border-radius:99px;font-size:14px;line-height:1.3;padding:6px 14px;margin-bottom:14px}
.gl .espia{position:absolute;left:calc(50% - 66px);top:calc(var(--sobe) * -1);width:132px;z-index:-1}
.gl .oferta.an{isolation:auto}
.gl .gratis-f{display:grid;gap:18px;margin-top:32px;border-radius:28px;padding:24px 22px;border:1px solid rgba(174,255,227,.5);background:linear-gradient(120deg,rgba(174,255,227,.2),rgba(174,255,227,.05)),rgba(6,44,52,.5);box-shadow:inset 0 1px 0 rgba(255,255,255,.28)}
.gl .gratis-f .btn{width:100%;min-height:58px;font-size:18px}
.gl .gratis-f h3{font-size:26px;line-height:1.15;margin-bottom:4px}
.gl .gratis-f p{color:var(--soft);font-size:16px;line-height:1.5}
.gl .gratis-f .nota:not(:empty){margin-top:8px}
.gl .sanfona-c{display:grid;grid-template-rows:0fr;transition:grid-template-rows .26s cubic-bezier(.4,0,.2,1)}
.gl .sanfona-c.on{grid-template-rows:1fr;transition:grid-template-rows .38s cubic-bezier(.22,1,.36,1)}
.gl .sanfona-in{min-height:0;overflow:hidden;opacity:0;transform:translateY(-8px);transition:opacity .18s ease,transform .24s cubic-bezier(.4,0,.2,1)}
.gl .sanfona-c.on .sanfona-in{opacity:1;transform:none;transition:opacity .32s ease .06s,transform .38s cubic-bezier(.22,1,.36,1)}
.gl .sanfona-c.on.solto .sanfona-in{overflow:visible}
.gl .lado{margin-top:34px;border:0!important}
.gl .lado .sanfona-g{display:flex;justify-content:center;width:100%;padding:0;min-height:0;background:none;border:0;font:inherit;cursor:pointer}
.gl .lado .sanfona-g:focus-visible{outline:none!important}
.gl .lado .sanfona-g:focus-visible .lado-b{outline:2px solid var(--menta);outline-offset:4px}
.gl .lado-b{display:inline-flex;align-items:center;justify-content:center;min-height:52px;max-width:100%;padding:0 26px;border-radius:999px;border:1.5px solid transparent;background:linear-gradient(180deg,#15646c 0%,#0c4853 54%,#07323c 100%) padding-box,linear-gradient(180deg,rgba(174,255,227,.92) 0%,rgba(31,169,141,.56) 100%) border-box;color:var(--ink);font-size:15.5px;font-weight:400;line-height:1.2;letter-spacing:.015em;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),inset 0 -10px 22px -12px rgba(174,255,227,.3),0 14px 36px -8px rgba(31,169,141,.52),0 10px 24px rgba(0,10,14,.42);transition:box-shadow .22s cubic-bezier(.23,1,.32,1),transform .18s cubic-bezier(.23,1,.32,1),background .22s ease,color .22s ease}
.gl .lado .sanfona-g:hover .lado-b{transform:translateY(-2px);background:linear-gradient(180deg,#1a747d 0%,#0f5662 54%,#093d49 100%) padding-box,linear-gradient(180deg,#aeffe3 0%,rgba(174,255,227,.65) 100%) border-box;box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -10px 24px -10px rgba(174,255,227,.4),0 18px 44px -6px rgba(31,169,141,.68),0 12px 28px rgba(0,10,14,.48)}
.gl .lado .sanfona-g:active .lado-b{transform:translateY(0) scale(.98);transition-duration:.1s}
.gl .lado.on .lado-b{background:linear-gradient(180deg,#0c424b 0%,#062c34 100%) padding-box,linear-gradient(180deg,rgba(174,255,227,.62) 0%,rgba(31,169,141,.36) 100%) border-box;color:var(--menta);box-shadow:inset 0 1px 0 rgba(255,255,255,.26),0 10px 28px -8px rgba(31,169,141,.3),0 8px 20px rgba(0,10,14,.36)}
.gl .l-rot{white-space:nowrap;animation:gl-rot-in .2s cubic-bezier(.22,1,.36,1)}
@keyframes gl-rot-in{from{opacity:0;transform:translateY(3px)}}
@media (min-width:560px){
  .gl .lado-b{min-height:58px;padding:0 38px;font-size:18px}
}
.gl .lado table{margin-top:26px;border-radius:14px;box-shadow:0 20px 44px rgba(0,10,14,.24)}
.gl .lado thead th{position:sticky;top:80px;z-index:2;background:#073a44;border-top:1px solid rgba(174,255,227,.24);border-bottom:1px solid rgba(174,255,227,.24)}
.gl .lado thead th:first-child{border-left:1px solid rgba(174,255,227,.24);border-radius:14px 0 0 0}
.gl .lado thead th:last-child{border-right:1px solid rgba(174,255,227,.24);border-radius:0 14px 0 0}
.gl table{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed;line-height:1.3}
.gl .planos th,.gl .planos td{padding:12px 2px;font-weight:400;text-align:center;vertical-align:middle;font-size:15px}
.gl .planos thead th{font-size:12px;letter-spacing:-.03em}
.gl .planos th:first-child{width:26%;text-align:left}
.gl .planos tbody th{font-weight:300;color:var(--soft);font-size:13px;padding:12px 4px 12px 10px;border-left:1px solid rgba(174,255,227,.24)}
.gl .planos tbody th,.gl .planos tbody td{border-top:1px solid rgba(174,255,227,.14);background:rgba(3,24,30,.26)}
.gl .planos tbody td:last-child{border-right:1px solid rgba(174,255,227,.24)}
.gl .planos tbody tr:first-child th,.gl .planos tbody tr:first-child td{border-top:0}
.gl .planos tbody tr:last-child th,.gl .planos tbody tr:last-child td{border-bottom:1px solid rgba(174,255,227,.24)}
.gl .planos tbody tr:last-child th{border-radius:0 0 0 14px}
.gl .planos tbody tr:last-child td:last-child{border-radius:0 0 14px 0}
.gl .planos td.an{color:var(--menta);background:rgba(174,255,227,.08)}
.gl .lado thead th.an{color:var(--petroleo);background:var(--menta);border-color:var(--menta)}
.gl .planos td .ic{width:20px;height:20px;margin:0 auto;display:block}
.gl .planos td small{font-size:12px;font-weight:300;display:block}
.gl .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.gl .nao{opacity:.45}
.gl .preco{display:none}
.gl.com-preco .preco{display:table-row}
.gl .preco td{font-size:13px!important}
.gl .planos-r{margin:30px auto 0;text-align:center;color:var(--soft);font-size:15px;line-height:1.55;max-width:50em}
.gl .enche .trilho i{animation:gl-enche 1s cubic-bezier(.2,.7,.2,1) both}
@keyframes gl-enche{from{transform:scaleX(0)}}
.gl .faq{background:var(--claro);padding-bottom:150px}
.gl .faq h2{margin-bottom:28px}
.gl .faq-item{border-top:1px solid rgba(5,34,41,.2)}
.gl .faq-item:last-child{border-bottom:1px solid rgba(5,34,41,.2)}
.gl .faq-item .sanfona-g{width:100%;background:none;border:0;color:inherit;font:inherit;text-align:left;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:20px;min-height:64px;padding:16px 0;font-size:19px;line-height:1.35;font-weight:400}
.gl .faq-item .sanfona-g::after{content:"";width:11px;height:11px;flex:none;border-right:1.75px solid #0d7d74;border-bottom:1.75px solid #0d7d74;transform:rotate(45deg);transition:transform .28s cubic-bezier(.22,1,.36,1),margin-top .28s cubic-bezier(.22,1,.36,1);margin:-6px 6px 0 0}
.gl .faq-item.on .sanfona-g::after{transform:rotate(225deg);margin-top:6px}
.gl .faq-item p{color:var(--petroleo-soft);padding:0 34px 24px 0;max-width:40em}
.gl .faq-c{display:grid}
.gl .faq-c>div+div .faq-item:first-child{border-top:0}
.gl .avisa{padding-bottom:140px}
.gl .faq+.avisa{padding-top:0}
.gl .faq:has(+.avisa){padding-bottom:76px}
.gl .avisa+.faq{padding-top:0}
.gl .avisa:has(+.faq){padding-bottom:84px}
.gl .avisa-c{position:relative;isolation:isolate;overflow:hidden;display:grid;gap:26px;margin:0 -8px;padding:34px 20px 20px;border-radius:40px;color:var(--ink);box-shadow:0 26px 60px -22px rgba(5,60,60,.5);
  background:radial-gradient(ellipse 70% 60% at 12% 100%,rgba(46,190,160,.62),transparent 72%),radial-gradient(ellipse 60% 60% at 100% 0,rgba(4,113,140,.75),transparent 74%),linear-gradient(160deg,#052229,#04384a)}
.gl .avisa h2{font-size:33px}
.gl .avisa .lead{color:#c9eee4;margin-top:14px}
.gl .avisa-t{position:relative}
.gl .avisa-g{display:flex;align-items:flex-end;gap:4px;margin-top:20px}
.gl .avisa-g img{width:118px;margin:-3px;flex:none;filter:drop-shadow(0 14px 18px rgba(0,14,18,.4))}
.gl .avisa-g span{margin-bottom:46px;padding:10px 16px;border-radius:20px 20px 20px 5px;background:var(--ink);color:var(--petroleo);font-size:16px;line-height:1.35}
.gl .vf{border-radius:28px;padding:22px 18px 20px;border:1px solid rgba(255,255,255,.22);background:linear-gradient(180deg,rgba(255,255,255,.17),rgba(255,255,255,.06) 50%,rgba(174,255,227,.08)),rgba(5,38,46,.44);box-shadow:inset 0 1px 0 rgba(255,255,255,.42),inset 0 -1px 0 rgba(255,255,255,.12),0 20px 44px -18px rgba(0,14,18,.6)}
.gl .campo{display:block;margin-bottom:16px}
.gl .campo label{display:block;font-size:16px;line-height:1.4;margin-bottom:6px}
.gl .campo label small{font-size:14px;color:var(--soft)}
.gl .campo input{display:block;width:100%;height:54px;border-radius:16px;border:1px solid rgba(214,255,241,.6);background:rgba(2,24,30,.55);color:var(--ink);font:inherit;font-size:17px;padding:0 16px}
.gl .campo input::placeholder{color:#93bdb3;opacity:1}
.gl .campo input[aria-invalid=true]{border-color:#ffc9b0;box-shadow:0 0 0 1px #ffc9b0}
.gl .erro{display:block;color:#ffd3bf;font-size:15px;line-height:1.4;font-weight:400;padding-top:6px}
.gl .erro:empty{display:none}
.gl .quer{display:grid;grid-template-columns:26px 1fr;gap:12px;align-items:center;min-height:48px;font-size:16px;line-height:1.4;cursor:pointer;margin:2px 0 14px}
.gl .quer input{width:26px;height:26px;accent-color:var(--menta);cursor:pointer}
.gl .avisa .btn{width:100%;background:var(--menta);color:var(--petroleo);min-height:58px;font-size:18px}
.gl .avisa .btn:hover{background:#c6ffec}
.gl .avisa :focus-visible{outline-color:var(--menta)}
.gl .uso{margin-top:14px;font-size:14.5px;line-height:1.5;color:#c9eee4}
.gl .uso a,.gl .hero .fino a{color:var(--ink);text-underline-offset:3px}
.gl .pronto{padding:8px 0 4px}
.gl .pronto:focus{outline:0}
.gl .pronto .ok{display:flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:var(--menta);color:var(--petroleo);margin-bottom:18px}
.gl .pronto .ok .ic{width:28px;height:28px}
.gl .pronto h3{font-size:27px;line-height:1.16;overflow-wrap:anywhere}
.gl .pronto p{margin-top:10px;color:#c9eee4}
.gl .pronto .btn{margin-top:22px}
.gl .troca{display:block;margin:10px auto 0;min-height:44px;padding:8px 14px;background:none;border:0;color:var(--ink);font:inherit;font-size:16px;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.gl [hidden]{display:none!important}
.gl .fim{position:relative;margin-top:-64px;border-radius:44px 44px 0 0;box-shadow:0 -24px 60px rgba(5,60,60,.18);background:radial-gradient(ellipse 80% 90% at 50% 110%,rgba(174,255,227,.34),transparent 70%),linear-gradient(180deg,#052229,#04475c);text-align:center;overflow:hidden;padding-bottom:52px}
.gl .fim h2{font-size:38px;max-width:11em;margin:0 auto}
.gl .fim .acoes{justify-content:center}
.gl .fim .fino{margin-left:auto;margin-right:auto}
.gl .palco-fim{position:relative;width:min(290px,100%);margin:38px auto 0}
.gl .fim .mascote{position:relative;z-index:2;width:250px;margin:0 auto}
.gl .base-fim{position:relative;z-index:1;display:block;width:100%;height:auto;margin:-44px auto 0;pointer-events:none}
.gl footer{background:var(--fundo);padding:44px 0 120px;font-size:16px;color:var(--soft)}
.gl footer .w{display:grid;gap:22px}
.gl footer img{width:110px}
.gl footer nav{display:flex;flex-wrap:wrap;gap:0 24px}
.gl footer nav a{text-decoration:none;min-height:44px;display:inline-flex;align-items:center}
.gl footer nav a:hover{text-decoration:underline;text-underline-offset:4px}
.gl .breve{display:inline-flex;width:max-content;align-items:center;gap:8px;border-radius:99px;border:1px solid rgba(174,255,227,.5);color:var(--menta);font-size:15px;line-height:1.3;font-weight:400;padding:8px 16px;white-space:nowrap}
.gl .breve::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.gl .loja{text-align:center;color:var(--soft);font-size:15px;line-height:1.4;min-height:44px;display:flex;align-items:center;justify-content:center}
.gl .oferta.an .loja{color:#0b3a45}
.gl[data-fase=hoje] .tem{margin-top:22px}
.gl[data-fase=hoje] .gratis-f{justify-items:start}
.gl .gratis-d{color:var(--soft);font-size:16px;line-height:1.5;margin:36px auto 0;max-width:34em;text-align:center}
.gl[data-fase=hoje] .gratis-d+.lado{margin-top:24px}
.gl .lado-n{color:var(--soft);font-size:16px;line-height:1.5;margin:18px auto 0;max-width:46em;text-align:center}
.gl .lado-n b{color:var(--ink);font-weight:400}
.gl .surge.espera{opacity:0;transform:translateY(22px)}
.gl .surge.espera.on{opacity:1;transform:none;transition:opacity .7s ease-out,transform .8s cubic-bezier(.2,.7,.2,1)}
.gl .chega .av{animation:gl-cai .55s cubic-bezier(.2,.8,.2,1) both}
.gl .chega .av:nth-child(3){animation-delay:.1s}.gl .chega .av:nth-child(2){animation-delay:.9s}.gl .chega .av:nth-child(1){animation-delay:1.9s}
@keyframes gl-cai{from{opacity:0;transform:translateY(-26px) scale(.97)}}
@media (max-width:639px){
  .gl .acoes .btn{flex:1 1 100%}
  .gl .hero .acoes{margin-top:22px}
  .gl .hero .fino{margin-top:12px}
  .gl .hero-cena{margin-top:26px}
}
@media (min-width:640px){
  .gl .tres{grid-template-columns:repeat(3,1fr)}
  .gl h2{font-size:40px}
  .gl .hero h1{font-size:54px}
  .gl .fim h2{font-size:50px}
  .gl .avisa-c{margin:0;padding:48px 40px;border-radius:48px}
  .gl .vf{padding:28px 28px 24px}
  .gl .abas{grid-template-columns:repeat(4,minmax(0,1fr))}
  .gl .dois{grid-template-columns:1fr 1fr;gap:40px}
}
@media (min-width:760px){
  .gl .jeitos{display:grid;grid-template-columns:repeat(3,1fr);gap:28px;overflow:visible}
  .gl .jeito p{min-height:6em}
  .gl .planos th:first-child{width:31%}
  .gl .gratis-f{grid-template-columns:1fr auto;align-items:center;gap:30px;padding:28px 34px}
  .gl .gratis-f .btn{width:auto;padding:12px 32px}
  .gl .med{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 28px}
  .gl .faq-c{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 48px;align-items:start}
  .gl .faq-c>div+div .faq-item:first-child{border-top:1px solid rgba(5,34,41,.2)}
  .gl .planos thead th{padding:18px 4px;font-size:19px;letter-spacing:0}
  .gl .planos tbody th{font-size:17px;padding:15px 12px 15px 22px}
  .gl .planos td,.gl .preco td{padding:15px 8px;font-size:18px!important}
  .gl .planos td .ic{width:24px;height:24px}
}
@media (min-width:900px){
  .gl .barra,.gl .barra.on{display:none}
  .gl .mexe{display:none}
  .gl .janela{display:block}
  .gl footer{padding-bottom:56px}
}
@media (min-width:980px){
  .gl{--gut:40px}
  .gl{font-size:18px}
  .gl h2{font-size:52px;line-height:1.06}
  .gl .lead{font-size:20px}
  .gl .sec{padding:120px 0}
  .gl .topo{top:16px}
  .gl .vidro{width:calc(100% - 48px);height:68px;border-radius:34px;padding:0 11px 0 28px}
  .gl .marca{width:118px}
  .gl .grana-fita__grupo{gap:2.5rem;padding:.65rem 2.5rem .65rem 0;font-size:16px}
  .gl .grana-fita__grupo li::after{margin-left:2.5rem}
  .gl .hero .w{max-width:1400px;padding-top:112px;padding-bottom:16px;display:grid;grid-template-columns:minmax(0,.72fr) minmax(0,1.28fr);gap:34px;align-items:center}
  .gl .onde{scroll-margin-top:-96px}
  .gl .hero h1{font-size:60px;margin:0 0 22px}
  .gl .hero h1 .junto{white-space:nowrap}
  .gl .hero-cena{margin:0 -40px 0 -10px}
  .gl .onde-in{display:grid;grid-template-columns:1fr 1fr;gap:80px;align-items:end}
  .gl .some{margin-top:0;font-size:34px}
  .gl .some li{padding:15px 0}
  .gl .tres{margin-top:90px;gap:48px}
  .gl .tres h3{font-size:25px}
  .gl .anotar.sec,.gl .banco.sec{padding-bottom:0}
  .gl .jeitos{gap:56px;margin-top:64px}
  .gl .jeito h3{font-size:32px}
  .gl .jeito p{font-size:18px;min-height:4.6em}
  .gl .banco-in{display:grid;grid-template-columns:1.12fr .88fr;gap:70px;align-items:center}
  .gl .banco-in>div:first-child{padding-bottom:110px}
  .gl .bancos{font-size:27px}
  .gl .android{width:420px;height:740px;font-size:17px;margin:0 0 0 auto;align-self:end}
  .gl .bandeja{top:226px;gap:8px}
  .gl .gran-in{grid-template-columns:minmax(0,1fr) 480px;gap:90px;align-items:center}
  .gl .gran .mascote{width:242px;margin:-6px 0 12px -26px}
  .gl .chat{height:660px}
  .gl .gran-c{max-width:none}
  .gl .mes-in{grid-template-columns:minmax(0,1fr) 400px;gap:90px;align-items:center}
  .gl .abas{grid-template-columns:1fr;gap:0;margin-top:44px}
  .gl .abas button{border:0;border-top:1px solid rgba(5,34,41,.2);border-radius:0;padding:20px 18px 20px 22px;position:relative}
  .gl .abas button:last-child{border-bottom:1px solid rgba(5,34,41,.2)}
  .gl .abas b{font-size:28px}
  .gl .abas span{display:block;font-size:18px;color:var(--petroleo-soft);margin-top:4px}
  .gl .abas button:hover{background:rgba(5,34,41,.05)}
  .gl .abas button[aria-pressed=true]{background:rgba(5,34,41,.08);color:var(--petroleo)}
  .gl .abas button[aria-pressed=true]::before{content:"";position:absolute;left:0;top:-1px;bottom:0;width:4px;background:#0d7d74}
  .gl .diz{display:none}
  .gl .telas{width:380px;margin:0 0 0 auto}
  .gl .dois{margin-top:56px;gap:90px}
  .gl .dois h3{font-size:28px}
  .gl .par{grid-template-columns:1fr 1fr;gap:24px;margin-top:56px}
  .gl .quadro{border-radius:40px;min-height:720px}
  .gl .q-t{padding:44px 44px 0}
  .gl .quadro h3{font-size:34px}
  .gl .noite{padding:40px 30px 30px}
  .gl .hora{font-size:104px}.gl .data{font-size:20px;padding-left:18px}
  .gl .bo{width:206px;max-width:none;right:39px;top:11px}
  .gl .avs{font-size:17px;gap:9px;margin-top:26px}
  .gl .q-cel{margin-top:40px}
  .gl .q-cel img{width:370px;margin-left:-185px}
  .gl .ofertas{grid-template-columns:minmax(0,1fr) minmax(0,1.16fr) minmax(0,1fr);gap:22px;align-items:center;--sobe:130px;margin-top:calc(var(--sobe) + 56px)}
  .gl .oferta{padding:32px 28px 28px;min-height:710px}
  .gl .oferta.an{order:0;padding:40px 36px 36px;min-height:660px}
  .gl[data-fase=hoje] .ofertas{align-items:stretch;margin-top:calc(var(--sobe) + 76px)}
  .gl[data-fase=hoje] .oferta{min-height:0}
  .gl[data-fase=hoje] .oferta.an{margin:-20px 0}
  .gl[data-fase=hoje] .lado{margin-top:52px}
  .gl .oferta.an h3{font-size:46px}
  .gl .oferta.an .med b{font-size:32px}
  .gl .med{grid-template-columns:minmax(0,1fr)}
  .gl .oferta.an .med{gap:19px;margin:30px 0 26px}
  .gl .oferta.an .trilho{height:9px}
  .gl .espia{width:200px;left:calc(50% - 100px)}
  .gl .planos thead th{font-size:20px}
  .gl .lado thead th{top:92px}
  .gl .planos{scroll-margin-top:-46px}
  .gl .gratis-f{margin-top:48px}
  .gl .gratis-d{margin-top:64px}
  .gl .gratis-f h3{font-size:30px}
  .gl .faq h2{margin-bottom:48px}
  .gl .faq-c{gap:0 80px}
  .gl .faq .sanfona-g{font-size:20px;min-height:76px}
  .gl .faq.sec{padding-bottom:200px}
  .gl .avisa.sec{padding-bottom:200px}
  .gl .faq+.avisa.sec,.gl .avisa+.faq.sec{padding-top:0}
  .gl .faq.sec:has(+.avisa){padding-bottom:110px}
  .gl .avisa.sec:has(+.faq){padding-bottom:120px}
  .gl .avisa-c{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:64px;padding:64px;border-radius:64px;align-items:stretch}
  .gl .avisa-t{display:flex;flex-direction:column}
  .gl .avisa h2{font-size:46px}
  .gl .avisa-g{margin-top:auto;margin-bottom:-22px;padding-top:30px}
  .gl .avisa-g img{width:200px;margin:-5px}
  .gl .avisa-g span{margin-bottom:96px;font-size:18px}
  .gl .avisa .vf{padding:32px}
  .gl .fim{margin-top:-90px;border-radius:72px 72px 0 0;padding-bottom:68px}
  .gl .fim h2{font-size:72px;line-height:1.02}
  .gl .palco-fim{width:400px;margin-top:46px}
  .gl .fim .mascote{width:340px;margin:0 auto}
  .gl .base-fim{margin-top:-60px}
  .gl footer .w{grid-template-columns:1fr auto;align-items:center}
}
@media (min-width:1280px){.gl .hero h1{font-size:68px}}
/* Janela larga e alta: título e aparelhos crescem, e os aparelhos avançam para a margem direita. */
@media (min-width:1600px) and (min-height:900px){
  .gl .hero .w{grid-template-columns:minmax(0,.82fr) minmax(0,1.18fr)}
  .gl .hero h1{font-size:78px}
  .gl .hero .lead{font-size:22px}
  .gl .hero-cena{margin-right:calc(-1*min(220px,50vw - 680px))}
}
/* Janela baixa: tudo encolhe junto para as fitas aparecerem na abertura. */
@media (min-width:980px) and (max-height:820px){
  .gl .hero .w{padding-top:92px;padding-bottom:0}
  .gl .hero h1{font-size:clamp(44px,7.4vh,60px);margin-bottom:16px}
  .gl .hero .lead{font-size:18px}
  .gl .hero .acoes{margin-top:20px}
  .gl .hero-cena img{width:min(100%,max(480px,calc((100vh - 260px)*1.494)));margin:0 auto}
}
@media (min-width:980px) and (max-aspect-ratio:1/1){
  .gl .hero{min-height:77vh;min-height:77svh}
}
@media (min-width:980px) and (max-width:1279px){
  .gl .hora{font-size:78px}
  .gl .bo{width:139px;right:30px;top:20px}
  .gl .some{font-size:28px}
  .gl .oferta{padding:28px 22px 24px}
  .gl .oferta.an{padding:34px 26px 28px}
}
.gl h1,.gl h2,.gl h3{text-wrap:balance}
.gl p{text-wrap:pretty}
@media (prefers-reduced-motion:reduce){
  .gl{scroll-behavior:auto}
  .gl *,.gl *::before,.gl *::after{animation:none!important;transition:none!important}
}
/* Daqui para baixo, só o que a página precisa e a prévia não tinha. */
.gl{
  --letra:"GL Machina",system-ui,sans-serif;
  --letra-aviso:"GL Aviso",Roboto,system-ui,sans-serif;
  position:relative;width:100%;height:100vh;height:100dvh;overflow-y:auto;scroll-padding-top:96px;-webkit-font-smoothing:antialiased;
}
.gl.preso{overflow-y:hidden}
.gl [tabindex="-1"]:focus{outline:none}
.gl button{font-family:inherit}
.gl .pula{position:fixed;left:12px;top:12px;z-index:60;padding:12px 18px;border-radius:12px;background:#edfff6;color:var(--petroleo);transform:translateY(-200%)}
.gl .pula:focus{transform:none}
.gl .hp{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.gl .sim iframe{position:absolute;left:0;border:0;display:block;background:#052229;transform-origin:0 0}
.gl .sim .toca{position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;width:100%;height:100%;border:0;background:radial-gradient(ellipse 90% 30% at 50% 50%,rgba(2,20,26,.5),rgba(2,20,26,.08) 75%);cursor:pointer;color:inherit}
.gl .sim .toca .btn{box-shadow:0 14px 34px rgba(0,10,14,.5)}
.gl .sim .toca[aria-busy="true"]{cursor:progress}
.gl .volta:disabled{opacity:0;pointer-events:none}
.gl footer nav button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.gl .falha{margin-top:12px;font-size:16px}
`;
