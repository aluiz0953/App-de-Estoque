// A versão mora só no package.json. 2.1.0 vira versionCode 20100: o Android recusa instalar um código menor.
const { version } = require("./package.json");
const code = (v) => {
  const [major, minor, patch] = v.split(".").map(Number);
  return major * 10000 + minor * 100 + patch;
};
module.exports = ({ config }) => ({
  ...config,
  version,
  android: { ...config.android, versionCode: code(version) },
});
module.exports.code = code;
