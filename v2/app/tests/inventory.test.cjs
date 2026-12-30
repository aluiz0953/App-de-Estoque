// Run with node --test on Node 24+ (TypeScript stripping).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  criar,
  enviar,
  finalizar,
  excluir,
  disponivel,
  revistas,
  imagem,
  endereco,
  vizinhas,
  processamento,
} = require("../data/revistas.ts");
const cadastro = { titulo: " Ciclo 12 ", marcaId: 1, totalPaginas: 2 };
test("Revista só abre após receber a capa e todas as páginas", () => {
  let r = criar(cadastro, "MANAGER");
  assert.equal(r.titulo, "Ciclo 12");
  assert.equal(disponivel(r, 1, false), false);
  assert.throws(() => enviar(r, 3, "ADMIN"));
  for (const n of [1, 1, 2]) r = enviar(r, n, "ADMIN");
  assert.throws(() => finalizar(r, "ADMIN"));
  r = finalizar(enviar(r, 0, "ADMIN"), "MANAGER");
  assert.equal(disponivel(r, 2, true), true);
  assert.throws(() => enviar(r, 1, "ADMIN"));
  assert.deepEqual(excluir([r], r.id, "MANAGER"), []);
});
test("Revistas respeitam os perfis e os limites de cadastro", () => {
  for (const role of ["OPERATOR", "AUDITOR"]) {
    assert.throws(() => criar(cadastro, role));
    assert.throws(() => excluir(revistas, 1001, role));
    assert.throws(() => enviar(processamento, 0, role));
    assert.throws(() => finalizar(revistas[1], role));
  }
  for (const totalPaginas of [0, 1.5, 201])
    assert.throws(() => criar({ ...cadastro, totalPaginas }, "ADMIN"));
  assert.throws(() => criar({ ...cadastro, titulo: " " }, "ADMIN"));
  assert.throws(() => criar({ ...cadastro, marcaId: 0 }, "ADMIN"));
});
test("Leitura sem rede distingue capa, página salva e página ausente", () => {
  const r = { ...revistas[0], salvas: [0, 12] };
  assert.equal(imagem(1001), "/revistas/1001/capa");
  assert.equal(imagem(1001, 12), "/revistas/1001/paginas/12");
  assert.equal(disponivel(r, 0, false), false);
  assert.equal(disponivel(r, 12, true), true);
  assert.equal(disponivel(r, 48, true), false);
  assert.equal(disponivel(r, 48, false), true);
  assert.equal(disponivel(r, 177, false), false);
});
test("Edições atuais, caminhos e janela de leitura", () => {
  assert.deepEqual(
    revistas.map((r) => [
      r.id,
      r.marcaId,
      r.marcaNome,
      r.totalPaginas,
      r.status,
      r.salvas,
    ]),
    [
      [1001, 2, "O Boticário", 176, "PRONTA", []],
      [1002, 3, "Jequiti", 68, "PRONTA", []],
    ],
  );
  assert.equal(endereco(1001, 0, true), "/revistas/1001/capa.jpg");
  assert.equal(endereco(1002, 68, true), "/revistas/1002/paginas/68.jpg");
  assert.equal(
    endereco(1001, 176, false, "https://api.test/"),
    "https://api.test/revistas/1001/paginas/176",
  );
  assert.equal(endereco(1002, 0, false), undefined);
  assert.equal(disponivel(revistas[0], 176, false), true);
  assert.deepEqual(vizinhas(1, 176), [2]);
  assert.deepEqual(vizinhas(90, 176), [89, 91]);
  assert.deepEqual(vizinhas(176, 176), [175]);
});
const { products, day } = require("./dados.cjs");
const { change, available } = require("../data/inventory.ts");
const base = { products, movements: [], orders: [], queue: [] };
const run = (action, state = base, role = "OPERATOR") =>
  change(state, { action, sku: products[0].sku, by: "Teste", at: 123 }, role);
const take = { type: "retirar", qty: 4, reason: "Venda" };
test("FEFO ignora vencidos e consome dois lotes", () => {
  const next = run(take);
  assert.equal(available(products[0]), 11);
  assert.deepEqual(
    next.products[0].lots.map((l) => l.qty),
    [7, 2, 0],
  );
  assert.deepEqual(next.movements[0].lots, ["EX2405", "EX2418"]);
  assert.equal(next.queue.length, 1);
  assert.equal(next.movements[0].reason, "Venda");
});
test("Recusa saída sem motivo e sem saldo, sem baixa parcial", () => {
  assert.throws(() => run({ ...take, reason: " " }));
  assert.throws(() => run({ ...take, qty: 12 }));
  assert.equal(base.movements.length, 0);
  assert.equal(available(products[0]), 11);
});
test("Só a confirmação baixa o saldo e encerra o pedido", () => {
  const draft = run({ type: "pedido", customer: "Joana", qty: 4 });
  const cancel = { type: "cancelar", id: 123 },
    confirm = { type: "confirmar", id: 123 };
  assert.equal(available(draft.products[0]), 11);
  const canceled = run(cancel, draft);
  assert.equal(available(canceled.products[0]), 11);
  assert.throws(() => run(confirm, canceled));
  const done = run(confirm, draft);
  assert.equal(available(done.products[0]), 7);
  assert.throws(() => run(cancel, done));
  assert.throws(() => run(confirm, done));
});
test("Respeita perfis e validade da entrada", () => {
  assert.throws(() => run(take, base, "AUDITOR"));
  const edit = { type: "editar", price: 41, min: 4 };
  assert.throws(() => run(edit));
  for (const role of ["MANAGER", "ADMIN"])
    assert.equal(run(edit, base, role).products[0].price, 41);
  const lot = { qty: 5, cost: 12, code: "ABC", expiry: day() };
  assert.throws(() => run({ type: "entrada", lot }));
  assert.equal(
    available(
      run({ type: "entrada", lot: { ...lot, expiry: day(2) } }).products[0],
    ),
    16,
  );
});

const { sampleReceipt } = require("./dados.cjs");
const { total, movementId } = require("../data/inventory.ts");
test("Romaneio inteiro entra em um evento ou não altera nenhum lote", () => {
  const a = { type: "romaneio", items: sampleReceipt };
  assert.throws(
    () => run({ ...a, items: [...a.items, a.items[0]] }),
    /cadastrado/,
  );
  assert.throws(() => run(a, base, "AUDITOR"));
  assert.equal(available(base.products[0]), 11);
  const next = run(a);
  assert.equal(next.queue.length, 1);
  assert.equal(available(next.products[0]), 14);
  assert.equal(available(next.products[1]), 6);
  assert.equal(new Set(next.movements.map(movementId)).size, 2);
});
test("Vencido descarta só vencidos e motivo fora da lista é recusado", () => {
  const discard = { ...take, qty: 2, reason: "Vencido" };
  assert.throws(() => run({ ...take, reason: "outro" }));
  assert.throws(() => run({ ...discard, qty: 3 }), /insuficiente/);
  const next = run(discard);
  assert.equal(available(next.products[0]), 11);
  assert.deepEqual(next.movements[0].allocations, [{ code: "EX2312", qty: 2 }]);
});
const multi = {
  type: "novo",
  customer: "Bia",
  items: [
    { sku: products[0].sku, qty: 4 },
    { sku: products[1].sku, qty: 2 },
  ],
};
test("Preço do pedido é preservado e a confirmação dá baixa em todos os itens", () => {
  const pending = run(multi);
  const edited = run({ type: "editar", price: 1, min: 2 }, pending, "ADMIN");
  assert.equal(
    total(edited.orders[0].items),
    Math.round((4 * products[0].price + 2 * products[1].price) * 100) / 100,
  );
  const next = run({ type: "confirmar", id: 123 }, edited);
  assert.equal(available(next.products[0]), 7);
  assert.equal(available(next.products[1]), 0);
  assert.equal(next.movements.length, 2);
  assert.ok(next.movements.every((m) => m.orderId === 123));
  assert.throws(() => run({ type: "cancelar", id: 123 }, next));
});
test("Falta no segundo item preserva saldo, pedido, histórico e fila", () => {
  const pending = run({
    ...multi,
    items: [multi.items[0], { sku: products[1].sku, qty: 3 }],
  });
  const before = structuredClone(pending);
  assert.throws(
    () => run({ type: "confirmar", id: 123 }, pending),
    /insuficiente/,
  );
  assert.deepEqual(pending, before);
});
