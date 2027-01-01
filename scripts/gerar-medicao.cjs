// Junta `lib/medicao-inicial.ts` e o que ele importa num arquivo pequeno, para a medição da landing
// começar antes do pacote do site. É o mesmo código que a página usa: nada é reescrito aqui.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const raiz = path.join(__dirname, '..');
const AMBIENTE = ['EXPO_PUBLIC_META_PIXEL_ID', 'EXPO_PUBLIC_META_PIXEL_ATIVO', 'EXPO_PUBLIC_CLARITY_PROJECT_ID'];

function montar(entrada = path.join(raiz, 'lib', 'medicao-inicial.ts'), ambiente = process.env) {
  const ids = new Map();
  const modulos = [];
  const incluir = (arquivo) => {
    if (ids.has(arquivo)) return ids.get(arquivo);
    const id = ids.size;
    ids.set(arquivo, id);
    const fonte = fs.readFileSync(arquivo, 'utf8')
      .replace(/process\.env\.(\w+)/g, (_, nome) => {
        if (!AMBIENTE.includes(nome)) throw new Error(`[gerar-medicao] variável fora da lista: ${nome}`);
        return ambiente[nome] === undefined ? 'undefined' : JSON.stringify(ambiente[nome]);
      });
    const js = ts.transpileModule(fonte, { fileName: arquivo.replace(/\.js$/, '.ts'), compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2018, esModuleInterop: true, removeComments: true,
    } }).outputText.replace(/require\("([^"]+)"\)/g, (_, nome) => `exigir(${incluir(resolver(nome, arquivo))})`);
    modulos[id] = `function(module,exports,exigir){${js}}`;
    return id;
  };
  incluir(entrada);
  return `(function(){var m=[${modulos.join(',')}],c={};function exigir(i){if(!c[i]){c[i]={exports:{}};m[i](c[i],c[i].exports,exigir)}return c[i].exports}exigir(0)})();\n`;
}

function resolver(nome, de) {
  if (!nome.startsWith('.')) return require.resolve(nome, { paths: [raiz] });
  const base = path.resolve(path.dirname(de), nome);
  const achado = [base, `${base}.ts`].find(caminho => fs.existsSync(caminho));
  if (!achado) throw new Error(`[gerar-medicao] módulo não encontrado: ${nome}`);
  return achado;
}

/** Grava em `dist` com o hash no nome, como os outros pacotes, e devolve o endereço público. */
function gerar(dist) {
  const codigo = montar();
  const hash = crypto.createHash('md5').update(codigo).digest('hex');
  const endereco = `/_expo/static/js/web/medicao-${hash}.js`;
  const destino = path.join(dist, endereco);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, codigo);
  return endereco;
}

module.exports = { montar, gerar };
