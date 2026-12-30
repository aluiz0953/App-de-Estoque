// Avisos do servidor e estoque mínimo em lote, com fetch simulado. Run with node --test on Node 24+.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("../data/api.ts");
const N = require("../data/notices.ts");
const server = (data) => {
  const calls = [];
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => "t",
    fetch: async (url, init) => {
      calls.push([init.method, new URL(url).pathname, init.body]);
      return {
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify(data),
      };
    },
  });
  return { api, calls };
};
test("avisos: os não lidos vêm primeiro e marcar como lido chama o servidor", async () => {
  const { api, calls } = server([
    { id: 3, lida: true },
    { id: 2, lida: false },
    { id: 1, lida: false },
  ]);
  assert.deepEqual(
    (await N.notices(api)).map((n) => n.id),
    [2, 1, 3],
  );
  await N.markRead(api, 2);
  assert.deepEqual(calls[1].slice(0, 2), ["PUT", "/api/notificacoes/2/read"]);
});
test("estoque mínimo: só aceita inteiro de 1 em diante e devolve quantos mudaram", async () => {
  for (const bad of ["", "0", "-1", "1,5", "abc"])
    assert.match(N.minimumProblem(bad), /número inteiro/);
  assert.equal(N.minimumProblem(" 3 "), "");
  const { api, calls } = server({ alterados: 4 });
  assert.equal(await N.setMissingMinimum(api, " 3 "), 4);
  assert.deepEqual(calls, [
    ["PUT", "/api/produtos/estoque-minimo", '{"estoqueMinimo":3}'],
  ]);
});
