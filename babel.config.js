module.exports = function (api) {
  api.cache.using(() => process.env.ISTANBUL ?? '');
  return {
    presets: ['babel-preset-expo'],
    plugins: process.env.ISTANBUL ? ['istanbul'] : [],
  };
};
