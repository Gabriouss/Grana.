const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const configurar = require('../app.config.js');
const { expo: base } = require('../app.json');
const { carregar, requisicao, build } = require('./eas-webhook-perfis.cjs');

async function testar() {
  const config = structuredClone(base);
  delete process.env.APP_VARIANT;
  assert.equal(configurar({ config }), config);
  assert.equal(config.name, 'Grana.');
  assert.equal(config.android.package, 'com.gabriouss.grana');
  assert.equal(config.scheme, config.android.package);
  assert.ok(config.android.googleServicesFile && config.android.intentFilters.length);
  assert.ok(!config.plugins.some(p => (Array.isArray(p) ? p[0] : p) === 'expo-dev-client'));

  process.env.APP_VARIANT = 'dev-client';
  const dev = configurar({ config });
  const id = 'com.gabriouss.grana.dev';
  assert.equal(dev.name, 'Grana Dev');
  assert.equal(dev.scheme, id);
  assert.equal(dev.android.package, id);
  assert.equal(dev.ios.bundleIdentifier, id);
  assert.ok(!('googleServicesFile' in dev.android));
  assert.ok(!('intentFilters' in dev.android));
  assert.deepEqual(dev.plugins, [...base.plugins, ['expo-dev-client', { launchMode: 'most-recent' }]]);
  process.env.APP_VARIANT = 'preview';
  assert.deepEqual(configurar({ config }), base);
  delete process.env.APP_VARIANT;

  const { 'dev-client': perfil, ...anteriores } = require('../eas.json').build;
  // Perfis anteriores em 3792ab86, sem duplicar seus valores públicos.
  assert.equal(createHash('sha256').update(JSON.stringify(anteriores)).digest('hex'),
    'cd3da1393754d5f7b8f96c6efc47353e053dc5a9c9e2a4afb6e4deebac6ccc30');
  assert.equal(perfil.developmentClient, true);
  assert.equal(perfil.distribution, 'internal');
  assert.equal(perfil.android.buildType, 'apk');
  assert.equal(perfil.autoIncrement, undefined);
  assert.equal(perfil.env.APP_VARIANT, 'dev-client');
  for (const [key, value] of Object.entries(anteriores.preview.env)) {
    assert.ok(perfil.env[key] === value, key);
  }

  const f = carregar();
  const resposta = await f.handler(requisicao(build({ perfil: 'dev-client' })));
  assert.equal(resposta.status, 200);
  assert.equal(await resposta.text(), 'ignored');
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.rede, []);
  console.log('OK: Grana., Grana Dev, perfis EAS e webhook 200 ignored sem RPC ou rede');
}
testar().catch(e => { console.error(e); process.exitCode = 1; });
