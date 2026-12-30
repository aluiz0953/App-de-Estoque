// Novo produto, margem e marcas, com fetch simulado. Run with node --test on Node 24+.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("../data/api.ts");
const P = require("../data/products.ts");

test("margem igual à do servidor (margemBps), escondida sem custo ou sem preço", () => {
  assert.equal(P.marginPct(25, 60), 58.33);
  assert.equal(P.marginPct(60, 25), -140);
  assert.equal(P.marginPct(199.99, 200), 0.01); // meio arredonda afastando do zero
  assert.equal(P.marginPct(200.01, 200), -0.01);
  assert.equal(P.marginPct(0, 60), null);
  assert.equal(P.marginPct(25, 60, true), null);
  assert.equal(P.marginPct(25, 0), null);
});
test("valores digitados viram centavos; o ambíguo é recusado", () => {
  assert.equal(P.toCents("12,50"), 1250);
  assert.equal(P.toCents("R$ 1.234,56"), 123456);
  assert.equal(P.toCents("7.9"), 790);
  assert.equal(P.toCents("1.234"), null);
  assert.equal(P.toCents("abc"), null);
  assert.equal(P.toCents(""), null);
});
test("marcas novas do estoque entram depois das três de sempre", () => {
  const list = [
    { brand: "Eudora" },
    { brand: "Natura" },
    { brand: "Avon" },
    { brand: "Eudora" },
    { brand: "Velha", archived: true },
  ];
  assert.deepEqual(P.brandNames(list), [
    "Natura",
    "O Boticário",
    "Jequiti",
    "Avon",
    "Eudora",
  ]);
});
const form = {
  brand: " eudora ",
  line: "Siàge",
  sku: " E-1 ",
  name: " Shampoo ",
  type: "Shampoo",
  fragrance: "",
  cost: "10,00",
  price: "25,00",
  min: "2",
};
test("novo produto: confere os campos", () => {
  const p = (d) => P.productProblem({ ...form, ...d });
  assert.equal(p({}), "");
  assert.equal(p({ cost: "", min: "" }), "");
  assert.match(p({ brand: " " }), /marca/);
  assert.match(p({ line: "" }), /linha/);
  assert.match(p({ sku: "" }), /SKU/);
  assert.match(p({ name: "" }), /nome/);
  assert.match(p({ cost: "x" }), /custo/);
  assert.match(p({ price: "0" }), /preço de venda/);
  assert.match(p({ min: "1,5" }), /mínimo/);
});
function server(initial = {}) {
  const db = { marcas: [], linhas: [], produtos: [], ...initial };
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => "t",
    fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(url);
      const body = init.body && JSON.parse(init.body);
      const reply = (status, data) => ({
        status,
        headers: { get: () => null },
        text: async () => JSON.stringify(data),
      });
      const [, , table, , sku] = pathname.split("/");
      if (sku)
        return reply(
          200,
          db.produtos.find((p) => p.sku === sku),
        );
      if (init.method === "GET")
        return reply(
          200,
          db[table].filter(
            (r) =>
              !searchParams.has("marcaId") ||
              r.marca.id === Number(searchParams.get("marcaId")),
          ),
        );
      if (table === "produtos" && db.produtos.some((p) => p.sku === body.sku))
        return reply(409, {
          codigo: "SKU_DUPLICADO",
          message: "Já existe um produto com este SKU",
        });
      const row = { ...body, id: db[table].length + 1 };
      if (table === "linhas") row.marca = { id: body.marcaId };
      db[table].push(row);
      return reply(201, row);
    },
  });
  return { api, db };
}
test("novo produto: cria marca e linha novas, e repetir não duplica nada", async () => {
  const { api, db } = server();
  await P.createProduct(api, form);
  await P.createProduct(api, form); // resposta perdida: a pessoa toca em salvar de novo
  assert.equal(db.marcas.length, 1);
  assert.equal(db.linhas.length, 1);
  assert.deepEqual(db.produtos, [
    {
      id: 1,
      sku: "E-1",
      nome: "Shampoo",
      tipoProduto: "Shampoo",
      fragrancia: "",
      precoCustoCentavos: 1000,
      precoVendaCentavos: 2500,
      estoqueMinimo: 2,
      linha: { id: 1 },
    },
  ]);
});
test("novo produto: usa marca e linha existentes pelo nome; SKU de outro produto é recusado", async () => {
  const { api, db } = server({
    marcas: [{ id: 7, nome: "Eudora" }],
    linhas: [{ id: 3, nome: "siàge", marca: { id: 7 } }],
    produtos: [
      {
        id: 9,
        sku: "E-1",
        nome: "Outro",
        precoCustoCentavos: 1,
        precoVendaCentavos: 2,
        linha: { id: 3 },
      },
    ],
  });
  await assert.rejects(
    P.createProduct(api, form),
    /Já existe um produto com este SKU/,
  );
  assert.equal(db.marcas.length + db.linhas.length, 2);
});
