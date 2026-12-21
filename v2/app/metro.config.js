const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// Keep the production entry small when sharing navigation across platforms.
config.transformer.minifierConfig.compress.passes = 2;
config.transformer.minifierConfig.output.ascii_only = false;
const enhance = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const handle = enhance ? enhance(middleware, server) : middleware;
  return (req, res, next) => {
    // Expo's static directory redirect drops the query on /revistas?marca=...
    req.url = req.url.replace(/^\/revistas(?=\?|$)/, "/revistas/");
    return handle(req, res, next);
  };
};

module.exports = config;
