module.exports = ({ config }) => {
  if (process.env.APP_VARIANT !== 'dev-client') return config;

  const id = 'com.gabriouss.grana.dev';
  // O Firebase e os links verificados do site pertencem ao app de uso diário.
  const { googleServicesFile, intentFilters, ...android } = config.android;
  return {
    ...config,
    name: 'Grana Dev',
    scheme: id,
    ios: { ...config.ios, bundleIdentifier: id },
    android: { ...android, package: id },
    plugins: [...config.plugins, ['expo-dev-client', { launchMode: 'most-recent' }]],
  };
};
