// Filtros do histórico, no aparelho e no servidor, com fetch simulado.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("../data/api.ts");
const H = require("../data/history.ts");

const at = (d) => new Date(d + "T12:00:00").getTime();
const rows = [
  {
    id: "s1",
    sku: "A",
    qty: -1,
    reason: "Brinde",
    at: at("2026-03-10"),
    by: "Ana Souza",
    lots: [],
  },
  {
    sku: "B",
    qty: -2,
    reason: "Venda",
    at: at("2026-03-09"),
    by: "ana",
    lots: [],
  },
  {
    id: "s2",
    sku: "A",
    qty: 5,
    reason: "Romaneio",
    at: at("2026-01-01"),
    by: "Bia Lima",
    lots: [],
  },
];
const all = { type: "Todos", reason: "Todos", start: "" };
const pick = (f) =>
  H.filterMovements(rows, { ...all, ...f }).map((m) => m.sku + m.qty);

test("no aparelho filtra por tipo, período, motivo, produto e responsável juntos", () => {
  assert.equal(H.filterMovements(rows, all), rows);
  assert.deepEqual(pick({ sku: "A" }), ["A-1", "A5"]);
  assert.deepEqual(pick({ sku: "A", type: "Entradas" }), ["A5"]);
  assert.deepEqual(pick({ start: "2026-03-01", reason: "Venda" }), ["B-2"]);
  // o que ainda está só no aparelho leva o nome de usuário; o do servidor, o nome completo
  assert.deepEqual(
    pick({ person: { id: 1, name: "Ana Souza", username: "ana" } }),
    ["A-1", "B-2"],
  );
  assert.deepEqual(pick({ person: { name: "Bia Lima" } }), ["A5"]);
});
test("cada motivo vira o filtro certo no servidor", () => {
  const q = (reason) => H.historyQuery({ ...all, reason });
  assert.deepEqual(q("Todos"), {});
  assert.deepEqual(q("Venda"), { motivo: "VENDA", detalhe: "" });
  assert.deepEqual(q("Romaneio"), { motivo: "COMPRA_RECEBIDA", detalhe: "" });
  assert.deepEqual(q("Ajuste"), { motivo: "CORRECAO_CONTAGEM", detalhe: "" });
  for (const r of ["Uso interno", "Brinde", "Pedido confirmado"])
    assert.deepEqual(q(r), { detalhe: r });
});
test("monta a consulta com tipo, período, produto e responsável", () => {
  assert.deepEqual(
    H.historyQuery(
      {
        type: "Saídas",
        reason: "Todos",
        start: "2026-03-01",
        sku: "A",
        person: { id: 7, name: "Ana" },
      },
      42,
    ),
    { tipo: "SAIDA", dataInicio: "2026-03-01", produtoId: 42, usuarioId: 7 },
  );
});
test("busca uma página no servidor; produto que o servidor não conhece não consulta", async () => {
  const calls = [];
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => "t",
    fetch: async (url) => {
      calls.push(Object.fromEntries(new URL(url).searchParams));
      const body = {
        last: false,
        content: [
          {
            id: 9,
            tipo: "SAIDA",
            quantidade: 1,
            motivo: "OUTRO",
            detalhe: "Brinde",
            produto: { sku: "A" },
            dataMovimentacao: "2026-03-10T12:00:00Z",
            usuario: null,
          },
        ],
      };
      return {
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify(body),
      };
    },
  });
  const r = await H.historyPage(
    api,
    { ...all, reason: "Brinde" },
    undefined,
    2,
  );
  assert.deepEqual(calls, [{ detalhe: "Brinde", page: "2", size: "50" }]);
  assert.equal(r.last, false);
  assert.deepEqual(
    r.rows.map((m) => [m.id, m.qty, m.reason]),
    [["s9", -1, "Brinde"]],
  );
  assert.equal(H.seen.get("s9"), r.rows[0]); // a tela da movimentação abre o que passou de 500
  assert.deepEqual(
    await H.historyPage(api, { ...all, sku: "novo" }, undefined, 0),
    { rows: [], last: true },
  );
  assert.equal(calls.length, 1);
});
test("só o que ainda está na fila fica por cima da lista do servidor", () => {
  const moves = [
    { sku: "A", qty: -1, reason: "Venda", at: 100, by: "ana", lots: ["L"] },
    { sku: "A", qty: -1, reason: "Venda", at: 50, by: "ana", lots: ["L"] }, // já enviado
    {
      id: "s3",
      sku: "A",
      qty: -1,
      reason: "Venda",
      at: 100,
      by: "ana",
      lots: [],
    },
  ];
  const queue = [
    {
      at: 100,
      sku: "A",
      by: "ana",
      action: { type: "retirar", qty: 1, reason: "Venda" },
    },
  ];
  assert.deepEqual(H.unsent(moves, queue), [moves[0]]);
});
