// O clone de prévia pode não ter .env. Use os mesmos valores públicos do APK.
const { env } = require('../eas.json').build['dev-client'];
for (const [key, value] of Object.entries(env)) {
  if (key.startsWith('EXPO_PUBLIC_')) process.env[key] ??= value;
}
process.env.APP_VARIANT = 'dev-client';
process.argv = [process.execPath, require.resolve('expo/bin/cli'), 'start',
  '--dev-client', '--scheme', 'com.gabriouss.grana.dev', '--port', '8083'];
require('expo/bin/cli');
