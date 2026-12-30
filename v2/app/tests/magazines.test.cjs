// Revistas no servidor. Run with node --test on Node 24+.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient, ApiError } = require("../data/api.ts");
const { revistas } = require("../data/revistas.ts");
const { hydrate } = require("../data/storage.ts");
const M = require("../data/magazines.ts");

const resumo = { id: 3, titulo: "Ciclo 1", marcaId: 7, marcaNome: "Nova", totalPaginas: 2, createdAt: "2026-12-30T00:00:00Z" };
const data = { titulo: " Ciclo 1 ", marcaId: 7, totalPaginas: 2 };
function server(fail) {
  const calls = [];
  const api = createClient({
    baseUrl: "https://api.test",
    getToken: () => "t",
    retries: 0,
    fetch: async (url, init) => {
      const call = `${init.method} ${url.slice("https://api.test".length)}`;
      calls.push([call, init]);
      const status = fail?.[call] ?? 200;
      return { status, text: async () => JSON.stringify(init.method === "POST" ? { id: 3 } : {}) };
    },
  });
  return { api, calls, names: () => calls.map((c) => c[0]) };
}
const blob = (n) => new Blob([new Uint8Array([0xff, 0xd8, n])], { type: "image/jpeg" });

test("lista do servidor entra no aparelho sem perder páginas salvas nem as revistas locais", () => {
  const first = M.merge(revistas, [resumo]);
  assert.deepEqual(first.map((r) => r.id), [3, 1001, 1002]);
  assert.equal(first[0].remota, true);
  assert.equal(first[0].status, "PRONTA");
  assert.equal(M.merge(first, [resumo]), first);
  const seen = [{ ...first[0], salvas: [1] }, ...first.slice(1)];
  assert.equal(M.merge(seen, [resumo]), seen);
  assert.deepEqual(M.merge(seen, [{ ...resumo, titulo: "Ciclo 2" }])[0].salvas, [1]);
  assert.deepEqual(M.merge(seen, []).map((r) => r.id), [1001, 1002]);
});
test("envia capa e páginas como imagem e só então finaliza", async () => {
  const s = server(), done = [];
  await M.upload(s.api, data, async (n) => blob(n), (n) => done.push(n));
  assert.deepEqual(s.names(), [
    "POST /api/revistas",
    "PUT /api/revistas/3/paginas/0",
    "PUT /api/revistas/3/paginas/1",
    "PUT /api/revistas/3/paginas/2",
    "POST /api/revistas/3/finalizar",
  ]);
  assert.deepEqual(done, [0, 1, 2]);
  assert.equal(JSON.parse(s.calls[0][1].body).titulo, "Ciclo 1");
  const put = s.calls[1][1];
  assert.equal(put.headers["Content-Type"], "image/jpeg");
  assert.equal(put.headers.Authorization, "Bearer t");
  assert.ok(put.body instanceof Blob);
});
test("falha no meio apaga a revista pela metade", async () => {
  const s = server({ "PUT /api/revistas/3/paginas/1": 400 });
  await assert.rejects(M.upload(s.api, data, async (n) => blob(n), () => {}), ApiError);
  assert.equal(s.names().at(-1), "DELETE /api/revistas/3");
});
test("excluir aceita revista que já não existe, mas não esconde outra falha", async () => {
  await M.remove(server({ "DELETE /api/revistas/3": 404 }).api, 3);
  await assert.rejects(M.remove(server({ "DELETE /api/revistas/3": 403 }).api, 3), ApiError);
});
test("página grande é reduzida até caber no limite", async () => {
  const tried = [];
  const out = await M.jpegUnder(async (scale, quality) => {
    tried.push([scale, quality]);
    return { size: tried.length < 3 ? M.MAX_PAGE + 1 : M.MAX_PAGE };
  });
  assert.equal(out.size, M.MAX_PAGE);
  assert.equal(tried.length, 3);
  await assert.rejects(M.jpegUnder(async () => ({ size: M.MAX_PAGE + 1 })), /grande demais/);
  // erro que a tela mostra como está, em vez de culpar a conexão
  await assert.rejects(M.jpegUnder(async () => ({ size: M.MAX_PAGE + 1 })), (e) => e instanceof M.ReadableError);
});
test("revista do servidor não é confundida com o conjunto antigo da demonstração", async () => {
  const remote = { ...resumo, id: 1, totalPaginas: 48, status: "PRONTA", salvas: [], remota: true };
  const db = { read: async () => ({ catalogs: [remote] }), write: async () => assert.fail("não regrava") };
  assert.deepEqual((await hydrate(db)).catalogs, [remote]);
});
