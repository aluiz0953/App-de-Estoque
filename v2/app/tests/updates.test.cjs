// Aviso de versão nova, com fetch simulado. Run with node --test on Node 24+.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { findUpdate, RELEASES } = require("../data/updates.ts");
const release = (tag, name = "app.apk") => ({
  tag_name: tag,
  assets: [{ name, browser_download_url: "https://x/" + name }],
});
const find = (current, body, ok = true) =>
  findUpdate(current, async (url) => {
    assert.equal(url, RELEASES);
    if (body instanceof Error) throw body;
    return { ok, json: async () => body };
  });
test("avisa só quando a release tem APK e é mais nova", async () => {
  assert.deepEqual(await find("2.0.0", release("v2.0.1")), {
    version: "2.0.1",
    url: "https://x/app.apk",
  });
  assert.equal((await find("2.9.0", release("v2.10.0"))).version, "2.10.0");
  assert.equal((await find("2.9.9", release("v3.0.0"))).version, "3.0.0");
  assert.equal(await find("2.0.1", release("v2.0.1")), null);
  assert.equal(await find("2.1.0", release("v2.0.9")), null);
  assert.equal(await find("2.0.0", release("v2.0.1", "notas.txt")), null);
});
test("sem internet, limite do GitHub ou resposta estranha: undefined, para tentar de novo sem esperar uma hora", async () => {
  assert.equal(await find("2.0.0", Error("sem rede")), undefined);
  assert.equal(
    await find("2.0.0", { message: "rate limit" }, false),
    undefined,
  );
  assert.equal(await find("2.0.0", {}), undefined);
});
test("versão e versionCode saem do package.json, e o código sempre cresce", () => {
  const config = require("../app.config.js");
  const { version } = require("../package.json");
  const base = { config: { android: { package: "p" } } };
  assert.equal(config(base).version, version);
  assert.equal(config(base).android.package, "p");
  assert.ok(config(base).android.versionCode > 1); // a v2.0.0 saiu com 1
  assert.ok(config.code("2.0.10") > config.code("2.0.9"));
  assert.ok(config.code("2.1.0") > config.code("2.0.99"));
  assert.ok(config.code("3.0.0") > config.code("2.99.99"));
});
