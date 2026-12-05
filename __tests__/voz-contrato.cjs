const assert = require('node:assert/strict');
const { rodar } = require('./voz-transcricao-sem-relacao.cjs');
const { casos, cartoes } = require('./voz-contrato-casos.cjs');

const carteiras = [
  { id: 'w', name: 'Pessoal', is_default: true },
  { id: 'casa', name: 'Casa' },
  { id: 'boleto', name: 'Boleto' },
];

// Cada commit entrega uma regra. --todas executa também as linhas dos próximos commits.
const regrasEntregues = ['R', 'E', 'F', 'V1', 'V2', 'D1', 'K1', 'T3', 'T2', 'T1', 'G', 'H', 'I', 'M', 'L', 'J', 'P3', 'REST', 'N', 'O'];
const todas = process.argv.includes('--todas');
const inventario = process.argv.includes('--inventario');

function conferir(esperado, gravacoes, revisoes, falhas) {
  assert.equal(falhas.length, 0, 'falha técnica');
  assert.equal(gravacoes.length, esperado.grava ? 1 : 0, 'chamadas de gravação');
  assert.equal(revisoes.length, esperado.sino ? 1 : 0, 'revisões no sino');
  if (esperado.sino) assert.equal(revisoes[0].titulo, esperado.sino, 'título');
  if (esperado.semValorNoSino) assert.equal(revisoes[0].rascunho?.valor, undefined, 'valor ausente no rascunho');
  for (const [chave, campo] of Object.entries({ cartao: 'card_id', valor: 'amount', tipo: 'type', carteira: 'wallet_id' })) {
    if (chave in esperado) assert.equal(gravacoes[0]?.[campo], esperado[chave], campo);
  }
  if ('descricao' in esperado) assert.equal(gravacoes[0]?.description, esperado.descricao, 'descrição exata');
  if (esperado.descricaoContem) {
    assert.ok(gravacoes[0]?.description.toLowerCase().includes(esperado.descricaoContem.toLowerCase()), 'descrição');
  }
}

(async () => {
  let total = 0;
  let falhou = 0;
  for (const [i, [regra, cadastro, captura, fala, esperado]] of casos.entries()) {
    if (!todas && !regrasEntregues.some((entregue) => regra.startsWith(entregue))) continue;
    assert.ok(cartoes[cadastro], 'cadastro da linha ' + i);
    const saidas = [];
    for (const origem of ['app', 'widget']) {
      const { e } = await rodar(origem, (x) => ({
        servidor: x.servidorDiz(fala), cartoes: cartoes[cadastro], carteiras, reserva: true,
      }), { requestId: 'contrato-' + i + '-' + origem, dataCaptura: captura ?? '2026-11-18' });
      const observado = {
        gravacoes: e.salvos, sino: e.revisoes.map((r) => [r.titulo, r.rascunho]), falhas: e.falhas,
      };
      saidas.push(JSON.stringify(observado));
      total++;
      if (inventario) console.log(JSON.stringify({ i, origem, regra, fala, esperado, observado }));
      try {
        conferir(esperado, e.salvos, e.revisoes, e.falhas);
        assert.equal(e.erros.length, 0, 'erro no núcleo');
        if (origem === 'widget') assert.equal(saidas[0], saidas[1], 'app e widget decidiram igual');
      } catch (erro) {
        falhou++;
        console.error(JSON.stringify({ i, origem, regra, cadastro, fala, esperado, observado, erro: erro.message, errosDoNucleo: e.erros }));
      }
    }
  }
  console.log(`Contrato: ${total - falhou}/${total} checagens nas duas entradas. ${falhou} falhas.`);
  if (falhou) process.exitCode = 1;
})().catch((erro) => { console.error(erro); process.exitCode = 1; });
