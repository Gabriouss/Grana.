// Conferência automática da regra permanente de 20/12/2026 na tela renderizada:
//   1. rótulo de botão, chip, aba ou seletor em mais de uma linha;
//   2. palavra cortada no meio (uma palavra em duas linhas);
//   3. "de R$X" ou "/ R$X" partido entre linhas;
//   4. (web) texto de controle cortado com reticências.
// Só leitura: navega e mede, não toca em dado. A guarda de fonte (CI) fica em
// __tests__/rotulos-sem-quebra.cjs.
//
// Web (modo teste da landing, conta fictícia, sem login):
//   node scripts/checar-quebras.mjs web <url-base> <pasta-saida> [chrome.exe]
//   Mede 360 px a 100% e a 130% (360/1,3 = 277 px de CSS com escala 1,3).
// Android (app já aberto e logado pela scripts/emulador.cjs):
//   node scripts/checar-quebras.mjs android <pasta-saida> <rotulo>
//   Mede as 7 abas na escala de fonte atual do aparelho. Na falta do DOM, o
//   rótulo conta como quebrado quando a altura do texto dentro de um clicável
//   passa de 27 dp x escala da fonte (uma linha das escalas do Grana fica
//   abaixo disso e duas linhas ficam acima). Corte de palavra só é medido na web.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [modo, ...args] = process.argv.slice(2);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const mascara = (s) => String(s).replace(/\d/g, '9').slice(0, 60);

/* ------------------------------------------------------------------ web -- */
// Roda dentro da página. Agrupa os nós de texto pelo elemento pai e mede as
// linhas com Range.getClientRects.
const MEDIR_PAGINA = `(() => {
  const INTER = '[role=button],[role=tab],[role=radio],[role=switch],[role=link],[role=menuitem],[role=checkbox],button,a';
  const CONTROLE = /^(tab|radio|switch|checkbox|menuitem)$/;
  // Telas de fundo da pilha ficam no DOM: fora do quadro, com aria-hidden ou
  // cobertas pela tela da frente. Só conta o que o usuário vê na tela ativa.
  const visivel = (el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || el.getClientRects().length === 0) return false;
    if (el.closest('[aria-hidden="true"],[inert]')) return false;
    const r = el.getBoundingClientRect();
    return r.right > 0 && r.left < innerWidth;
  };
  const linhasDe = (rects) => { const tops = []; for (const r of rects) { if (r.width < 1 || r.height < 1) continue; if (!tops.some((t) => Math.abs(t - r.top) < r.height * 0.5)) tops.push(r.top); } return tops.length; };
  const faixa = (no, ini, fim) => { const r = document.createRange(); r.setStart(no, ini); r.setEnd(no, fim); return r.getClientRects(); };
  const porElem = new Map();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement;
    if (!el || !visivel(el)) continue;
    if (!porElem.has(el)) porElem.set(el, []);
    porElem.get(el).push(n);
  }
  // Quantos textos cada clicável tem: com um só, o texto é o rótulo do controle
  // (botão, chip, aba, seletor). Com vários, é uma linha de lista ou um cartão
  // clicável, e o texto entra só como informativo.
  const textosPorClicavel = new Map();
  // Ícone de fonte (Ionicons e afins) vira um texto de um glifo da área de uso
  // privado: não conta como texto do controle nem entra na medição.
  const ehIcone = (nos) => /^[\\uE000-\\uF8FF\\s]+$/.test(nos.map((x) => x.nodeValue).join(''));
  for (const [el, nos] of [...porElem]) if (ehIcone(nos)) porElem.delete(el);
  for (const el of porElem.keys()) { const c = el.closest(INTER); if (c) textosPorClicavel.set(c, (textosPorClicavel.get(c) || 0) + 1); }
  const res = { textos: 0, rotulosConferidos: 0, rotulos: [], palavras: [], reais: [], informativo: [], reticencias: [] };
  for (const [el, nos] of porElem) {
    res.textos++;
    const texto = nos.map((x) => x.nodeValue).join('').replace(/\\s+/g, ' ').trim();
    const inter = el.closest(INTER);
    // 4. Texto cortado com reticências (numberOfLines vira text-overflow na web):
    // a regra também proíbe abreviar, e o corte some do teste de linhas.
    // Mede a largura real do texto (Range) contra a caixa: scrollWidth arredonda
    // e acusava corte em rótulo inteiro a 1,3x.
    const cs = getComputedStyle(el);
    let cortado = false;
    if (cs.textOverflow === 'ellipsis') {
      const larguraTexto = Math.max(...nos.flatMap((no) => [...faixa(no, 0, no.nodeValue.length)]).map((r) => r.right)) - Math.min(...nos.flatMap((no) => [...faixa(no, 0, no.nodeValue.length)]).map((r) => r.left));
      const caixa = el.getBoundingClientRect();
      cortado = larguraTexto > caixa.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1;
    }
    if (inter) {
      const papel = inter.getAttribute('role') || inter.tagName.toLowerCase();
      const linhas = linhasDe(nos.flatMap((no) => [...faixa(no, 0, no.nodeValue.length)]));
      const ehRotulo = textosPorClicavel.get(inter) === 1 || CONTROLE.test(papel);
      if (ehRotulo) { res.rotulosConferidos++; if (linhas > 1) res.rotulos.push({ texto, linhas, papel }); }
      else if (linhas > 1) res.informativo.push({ texto: texto.slice(0, 60), linhas, papel });
      res.reticencias.push(...(cortado ? [{ texto: texto.slice(0, 60), emClicavel: ehRotulo || textosPorClicavel.get(inter) <= 2 }] : [])); // até 2 textos: seletor com selo ("Atual"); linhas de lista têm 3 ou mais
    }
    for (const no of nos) {
      const v = no.nodeValue;
      let m;
      const palavra = /[\\p{L}\\p{N}]+(?:[.,]\\p{N}+)*/gu;
      while ((m = palavra.exec(v))) {
        if (m[0].length < 2) continue;
        if (linhasDe(faixa(no, m.index, m.index + m[0].length)) > 1) res.palavras.push({ palavra: m[0], texto: texto.slice(0, 60) });
      }
      const reais = /(?:\\bde|\\/)[\\s\\u00A0]+R\\$[\\s\\u00A0]?[\\d.,]+/g;
      while ((m = reais.exec(v))) {
        if (linhasDe(faixa(no, m.index, m.index + m[0].length)) > 1) res.reais.push({ trecho: m[0], texto: texto.slice(0, 60) });
      }
    }
  }
  return res;
})()`;

const ROTAS = [['Início', '/'], ['Débito e Pix', '/lancamentos'], ['Crédito', '/credito'], ['Boletos', '/contas'], ['Gráficos', '/graficos'], ['Desafios', '/desafios'], ['Perfil', '/perfil']];

async function medirConfig(base, saida, chrome, nome, largura, escala, porta) {
  const perfil = mkdtempSync(join(tmpdir(), 'cdp-quebras-'));
  const proc = spawn(chrome, [`--remote-debugging-port=${porta}`, '--headless=new', `--user-data-dir=${perfil}`, 'about:blank'], { stdio: 'ignore' });
  let alvo;
  for (let i = 0; i < 50 && !alvo; i++) {
    try { alvo = (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((t) => t.type === 'page'); } catch {}
    if (!alvo) await espera(300);
  }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const cdp = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const avaliar = async (expr) => (await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const ate = async (expr, s = 90) => { for (let i = 0; i < s; i++) { if (await avaliar(expr)) return true; await espera(1000); } return false; };
  const fim = () => { ws.close(); proc.kill(); };
  await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: largura, height: 800, deviceScaleFactor: escala, mobile: true });
  await cdp('Page.navigate', { url: `${base}/experimentar` });
  if (!(await ate(`document.body.innerText.includes('Livre para gastar')`, 120))) { fim(); return { erro: 'modo teste não abriu' }; }
  await espera(2000);
  const out = {};
  for (const [aba, rota] of ROTAS) {
    // Clica no link da barra (ou no "Abrir perfil") para navegar sem recarregar e manter o modo teste.
    // A barra de abas do Expo Router na web é feita de [role=tab] com aria-label
    // (sem <a href>). O clique vai por evento de ponteiro real (CDP), porque o
    // Pressable do React Native Web não responde a element.click().
    const clicar = async (sel) => {
      const ponto = await avaliar(`(() => {
        const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.getClientRects().length > 0 && !x.closest('[aria-hidden="true"]'));
        if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      if (!ponto) return false;
      for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: ponto.x, y: ponto.y, button: 'left', clickCount: 1 });
      return true;
    };
    let clicou;
    if (rota === '/perfil') {
      // O atalho do perfil fica no topo da Início.
      await clicar('[role=tab][aria-label="Início"]');
      await ate(`location.pathname === '/'`, 10);
      await espera(1500);
      clicou = await clicar('[aria-label="Abrir perfil"]');
    } else clicou = await clicar(`[role=tab][aria-label="${aba}"]`);
    const chegou = clicou && (await ate(`location.pathname === ${JSON.stringify(rota)}`, 15));
    await avaliar(`window.scrollTo(0, 0)`);
    await espera(4000);
    const r = await avaliar(MEDIR_PAGINA);
    out[aba] = { rota, chegou: !!chegou, ...(r || { erro: 'medição falhou', textos: 0, rotulosConferidos: 0, rotulos: [], palavras: [], reais: [], informativo: [], reticencias: [] }) };
    const s = await cdp('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(saida, `quebras-web-${nome}-${aba.normalize('NFD').replace(/[^\w]+/g, '_')}.png`), Buffer.from(s.result.data, 'base64'));
  }
  fim();
  return out;
}

async function web([base, saida, chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe']) {
  mkdirSync(saida, { recursive: true });
  const saidaJson = {};
  let porta = 9336;
  for (const [nome, largura, escala] of [['360-100', 360, 1], ['360-130', 277, 1.3]]) {
    saidaJson[nome] = await medirConfig(base, saida, chrome, nome, largura, escala, porta++);
  }
  writeFileSync(join(saida, 'quebras-web.json'), JSON.stringify(saidaJson, null, 1));
  let total = 0;
  for (const [nome, abas] of Object.entries(saidaJson)) {
    if (abas.erro) { console.log(`${nome}: ${abas.erro}`); total++; continue; }
    for (const [aba, r] of Object.entries(abas)) {
      if (!r.chegou) { console.log(`${nome} ${aba}: não navegou até ${r.rota}`); total++; continue; }
      const cortes = r.reticencias.filter((x) => x.emClicavel);
      const n = r.rotulos.length + r.palavras.length + r.reais.length + cortes.length;
      total += n;
      console.log(`${nome} ${aba}: textos=${r.textos} rotulos=${r.rotulosConferidos} rotuloQuebrado=${r.rotulos.length} palavraCortada=${r.palavras.length} deR$Partido=${r.reais.length} reticenciasEmClicavel=${cortes.length} informativo=${r.informativo.length}` +
        (n ? '\n   ' + JSON.stringify({ rotulos: r.rotulos, palavras: r.palavras, reais: r.reais, reticencias: cortes }) : '') +
        (r.informativo.length ? '\n   info ' + JSON.stringify(r.informativo) : ''));
    }
  }
  return total;
}

/* -------------------------------------------------------------- android -- */
function android([saida, rotulo]) {
  mkdirSync(saida, { recursive: true });
  const ADB = join(process.env.LOCALAPPDATA, 'Android', 'Sdk', 'platform-tools', 'adb.exe');
  const adb = (...a) => execFileSync(ADB, ['-s', 'emulator-5554', ...a], { encoding: 'utf8', maxBuffer: 1e8 });
  const dorme = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const dec = (v) => v.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => e[0] !== '#' ? ENT[e.toLowerCase()] : String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
  const dump = () => {
    for (let t = 0; t < 3; t++) {
      try {
        adb('shell', 'uiautomator', 'dump', '/sdcard/q.xml');
        const xml = adb('exec-out', 'cat', '/sdcard/q.xml');
        const nos = [];
        for (const m of xml.matchAll(/<node ((?:[^>"']|"[^"]*"|'[^']*')*?)\/?>/g)) {
          const a = m[1];
          const p = (k) => { const r = new RegExp(`(?:^|\\s)${k}=(?:"([^"]*)"|'([^']*)')`).exec(a); return r ? dec(r[1] ?? r[2]) : ''; };
          const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(p('bounds'));
          if (!b) continue;
          const [x1, y1, x2, y2] = b.slice(1).map(Number);
          nos.push({ texto: p('text'), desc: p('content-desc'), classe: p('class'), clicavel: p('clickable') === 'true', x1, y1, x2, y2 });
        }
        return nos;
      } catch { dorme(800); }
    }
    return [];
  };
  const DP = Number((adb('shell', 'wm', 'density').match(/(\d+)\s*$/) || [0, 420])[1]) / 160;
  const fs = Number(adb('shell', 'settings', 'get', 'system', 'font_scale').trim()) || 1;
  /* Uma linha de rótulo mede ~24 dp a 130% e duas ~46 dp. O TextView de um
     rótulo que acabou de empilhar (RotuloQueEmpilha) pode reportar ~36 dp com
     uma linha só, então o corte fica em 31 dp por unidade de escala. */
  const limite = 31 * fs;
  const tocar = (nos, txt) => {
    const n = nos.filter((x) => (x.texto || x.desc).trim() === txt).sort((a, b) => b.y1 - a.y1)[0];
    if (!n) return false;
    adb('shell', 'input', 'tap', String((n.x1 + n.x2) >> 1), String((n.y1 + n.y2) >> 1));
    return true;
  };
  // Aviso de desenvolvimento do Expo Go (LogBox) cobre a barra de abas: fecha
  // antes de cada aba. Só existe em build de desenvolvimento.
  const limparAvisos = () => {
    for (let i = 0; i < 12; i++) {
      const nos = dump();
      if (tocar(nos, 'Dismiss')) { dorme(700); continue; }
      const toast = nos.find((n) => /^\[[a-z]+\] /.test(n.texto) && n.y1 > 1500);
      if (!toast) return;
      adb('shell', 'input', 'tap', String((toast.x1 + toast.x2) >> 1), String((toast.y1 + toast.y2) >> 1));
      dorme(1000);
    }
  };
  const conferir = (nos) => {
    const clicaveis = nos.filter((n) => n.clicavel);
    const achados = [];
    const informativo = [];
    let conferidos = 0;
    for (const t of nos.filter((n) => n.texto && /TextView/.test(n.classe))) {
      if (t.texto.trim().length > 48) continue;
      const dentro = (c, n) => c.x1 <= n.x1 && c.y1 <= n.y1 && c.x2 >= n.x2 && c.y2 >= n.y2;
      const dono = clicaveis.filter((c) => dentro(c, t)).sort((a, b) => (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1))[0];
      if (!dono) continue;
      const alt = (t.y2 - t.y1) / DP;
      // Como na web: clicável com até 2 textos é rótulo (botão, chip, linha de
      // ação); com mais textos é cartão de conteúdo e entra só como informativo.
      const textosDoDono = nos.filter((n) => n.texto && /TextView/.test(n.classe) && dentro(dono, n)).length;
      // Frase com ponto final (descrição de conquista, ajuda) também é conteúdo.
      if (textosDoDono > 2 || /[.!?]$/.test(t.texto.trim())) { if (alt > limite) informativo.push({ texto: mascara(t.texto), alturaDp: Math.round(alt * 10) / 10 }); continue; }
      conferidos++;
      if (alt > limite) achados.push({ texto: mascara(t.texto), alturaDp: Math.round(alt * 10) / 10 });
    }
    // "de R$" / "/ R$" com espaço comum num mesmo texto pode partir.
    const reais = nos.filter((n) => /(?:\bde|\/) R\$/.test(n.texto)).map((n) => mascara(n.texto));
    return { conferidos, achados, informativo, reais };
  };
  const ABAS = [['Início', 'Início'], ['Débito e Pix', 'Débito e Pix'], ['Crédito', 'Crédito'], ['Boletos', 'Boletos'], ['Gráficos', 'Gráficos'], ['Desafios', 'Desafios'], ['Perfil', null]];
  const res = { rotulo, escalaFonte: fs, limiteDp: limite, abas: {} };
  for (const [aba, barra] of ABAS) {
    limparAvisos();
    if (barra) { if (!tocar(dump(), barra)) { res.abas[aba] = { erro: 'aba não encontrada' }; continue; } }
    else { tocar(dump(), 'Início'); dorme(2500); if (!tocar(dump(), 'Abrir perfil')) { res.abas[aba] = { erro: 'perfil não encontrado' }; continue; } }
    dorme(4000);
    const telas = [];
    let anterior = '';
    for (let passo = 0; passo < 8; passo++) {
      const nos = dump();
      const assin = nos.map((n) => `${n.texto}|${n.y1}`).join(';');
      if (assin === anterior) break;
      anterior = assin;
      telas.push(conferir(nos));
      adb('shell', 'input', 'swipe', '540', '1700', '540', '900', '450');
      dorme(1500);
    }
    for (let i = 0; i < 6; i++) adb('shell', 'input', 'swipe', '540', '700', '540', '1900', '200');
    dorme(800);
    const vistos = new Set();
    const achados = telas.flatMap((t) => t.achados).filter((a) => !vistos.has(a.texto) && vistos.add(a.texto));
    const vistosInfo = new Set();
    const informativo = telas.flatMap((t) => t.informativo).filter((a) => !vistosInfo.has(a.texto) && vistosInfo.add(a.texto));
    res.abas[aba] = { telas: telas.length, conferidos: telas.reduce((s, t) => s + t.conferidos, 0), achados, informativo, reais: [...new Set(telas.flatMap((t) => t.reais))] };
  }
  writeFileSync(join(saida, `quebras-android-${rotulo}.json`), JSON.stringify(res, null, 1));
  let total = 0;
  for (const [aba, r] of Object.entries(res.abas)) {
    if (r.erro) { console.log(`${aba}: ${r.erro}`); total++; continue; }
    total += r.achados.length + r.reais.length;
    console.log(`${aba}: telas=${r.telas} rotulosConferidos=${r.conferidos} acimaDeUmaLinha=${r.achados.length}${r.achados.length ? ' ' + JSON.stringify(r.achados) : ''} deR$ComEspacoComum=${r.reais.length} informativo=${r.informativo.length}`);
  }
  return total;
}

const total = modo === 'web' ? await web(args) : modo === 'android' ? android(args) : (console.error('uso: web <url> <saida> | android <saida> <rotulo>'), 2);
console.log(total ? `\nchecar-quebras: ${total} achado(s)` : '\nchecar-quebras: ok');
process.exit(total ? 1 : 0);
