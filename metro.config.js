const { getDefaultConfig } = require('expo/metro-config');
const { proxy } = require('./scripts/dev-proxy');

const config = getDefaultConfig(__dirname);

config.server.enhanceMiddleware = (metro) => (req, res, next) =>
  req.url.startsWith('/proxy?') ? proxy(req, res) : metro(req, res, next);

module.exports = config;
