// Situação do pedido no servidor e dados do cliente, com fetch simulado.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("../data/api.ts");
const { statusIn } = require("../data/sync.ts");
const O = require("../data/orders.ts");
const server = () => {
  const calls = [];
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => "t",
    fetch: async (url, init) => {
      calls.push([init.method, new URL(url).pathname, init.body]);
      return {
        status: 200,
        headers: { get: () => null },
        text: async () => "{}",
      };
    },
  });
  return { api, calls };
};
test("enviado e entregue não viram confirmado", () => {
  assert.deepEqual(
    ["PENDENTE", "CONFIRMADO", "ENVIADO", "ENTREGUE", "CANCELADO"].map(
      statusIn,
    ),
    ["Pendente", "Confirmado", "Enviado", "Entregue", "Cancelado"],
  );
});
test("o pedido avança um passo por vez: confirmado, enviado, entregue", () => {
  assert.equal(O.nextStep("CONFIRMADO").to, "ENVIADO");
  assert.equal(O.nextStep("ENVIADO").to, "ENTREGUE");
  for (const s of ["PENDENTE", "ENTREGUE", "CANCELADO"])
    assert.equal(O.nextStep(s), undefined);
});
test("lê o pedido, avança e grava o contato do cliente nas rotas do servidor", async () => {
  const { api, calls } = server();
  await O.orderDetails(api, 7);
  await O.advance(api, 7, "ENVIADO");
  await O.saveContact(api, 3, {
    telefone: " 11 9999 ",
    email: "",
    endereco: "Rua A",
  });
  assert.deepEqual(calls, [
    ["GET", "/api/pedidos/7", undefined],
    ["PUT", "/api/pedidos/7/status", '{"status":"ENVIADO"}'],
    [
      "PUT",
      "/api/clientes/3",
      '{"telefone":"11 9999","email":"","endereco":"Rua A"}',
    ],
  ]);
});
test("e-mail do cliente é opcional, mas precisa ser válido", () => {
  assert.equal(O.contactProblem({ email: "" }), "");
  assert.equal(O.contactProblem({ email: " a@b.co " }), "");
  assert.match(O.contactProblem({ email: "a@b" }), /e-mail/);
});
