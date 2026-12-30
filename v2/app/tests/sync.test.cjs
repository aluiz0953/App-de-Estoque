// Cliente do servidor e sincronização, com fetch simulado. Run with node --test on Node 24+.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient, ApiError } = require("../data/api.ts");
const S = require("../data/sync.ts");
const I = require("../data/inventory.ts");

const res = (status, body, headers = {}) => ({
  status,
  headers: { get: (k) => headers[k] ?? null },
  text: async () => (body === undefined ? "" : JSON.stringify(body)),
});
// router(method, path, body, headers, query) -> resposta; guarda as chamadas em `calls`.
function fake(router) {
  const calls = [];
  const fetch = async (url, init) => {
    const u = new URL(url);
    const call = {
      method: init.method,
      path: u.pathname,
      query: Object.fromEntries(u.searchParams),
      headers: init.headers,
      body: init.body ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const r = await router(call);
    if (r instanceof Error) throw r;
    return r;
  };
  return { fetch, calls };
}
const client = (router, extra = {}) => {
  const f = fake(router);
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => "tok",
    fetch: f.fetch,
    sleep: async () => {},
    ...extra,
  });
  return { api, calls: f.calls };
};

// ---------------------------------------------------------------- cliente
test("cabeçalhos: X-Client, Bearer e Idempotency-Key estável; login sem Bearer", async () => {
  const { api, calls } = client(() => res(200, { ok: true }));
  await api.post("/api/estoque/entrada", { a: 1 }, "chave-1");
  await api.login("ana", "x", true);
  assert.equal(calls[0].headers["X-Client"], "app");
  assert.equal(calls[0].headers.Authorization, "Bearer tok");
  assert.equal(calls[0].headers["Idempotency-Key"], "chave-1");
  assert.equal(calls[1].path, "/api/auth/login");
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.deepEqual(calls[1].body, {
    username: "ana",
    password: "x",
    rememberMe: true,
  });
  const g = client(() => res(200, [])); // idem: true gera um uuid
  await g.api.request("POST", "/p", { body: {}, idem: true });
  assert.match(g.calls[0].headers["Idempotency-Key"], /^[0-9a-f-]{36}$/);
});

test("erros tipados: 401/403/404/409/422/429/5xx e rede", async () => {
  const seen = [];
  const cases = [
    [401, "unauthorized"],
    [403, "forbidden"],
    [404, "notfound"],
    [409, "conflict"],
    [422, "invalid"],
    [429, "ratelimit"],
    [503, "server"],
  ];
  for (const [status, kind] of cases) {
    const { api } = client(() => res(status, { message: "m", codigo: "COD" }), {
      onUnauthorized: () => seen.push(status),
      retries: 0,
    });
    await assert.rejects(
      api.get("/x"),
      (e) =>
        e instanceof ApiError &&
        e.kind === kind &&
        e.status === status &&
        e.code === "COD",
    );
  }
  assert.deepEqual(seen, [401]); // só o 401 derruba a sessão
  const { api } = client(() => new Error("fetch failed"), { retries: 0 });
  await assert.rejects(
    api.get("/x"),
    (e) => e.kind === "network" && e.transient,
  );
});

test("401 do login não derruba a sessão", async () => {
  let called = false;
  const { api } = client(
    () => res(401, { message: "Usuário ou senha inválidos" }),
    { onUnauthorized: () => (called = true) },
  );
  await assert.rejects(
    api.login("a", "b", true),
    (e) => e.kind === "unauthorized",
  );
  assert.equal(called, false);
});

test("timeout vira erro tipado e aborta", async () => {
  let aborted = false;
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => null,
    timeoutMs: 20,
    retries: 0,
    fetch: (_u, init) =>
      new Promise((_, rej) =>
        init.signal.addEventListener(
          "abort",
          () => ((aborted = true), rej(new Error("abort"))),
        ),
      ),
  });
  await assert.rejects(api.get("/x"), (e) => e.kind === "timeout");
  assert.equal(aborted, true);
});

test("retry: GET e gravação com chave repetem em rede/5xx; POST sem chave e 4xx não", async () => {
  let n = 0;
  const flaky = client(() => (++n < 3 ? res(503, {}) : res(200, { ok: 1 })));
  assert.deepEqual(await flaky.api.get("/x"), { ok: 1 });
  assert.equal(n, 3);
  n = 0;
  const keyed = client(() =>
    ++n < 2 ? new Error("net") : res(201, { id: 9 }),
  );
  assert.deepEqual(await keyed.api.post("/p", {}, "k"), { id: 9 });
  assert.equal(n, 2);
  n = 0;
  const bare = client(() => (++n, res(503, {})));
  await assert.rejects(bare.api.post("/p", {}));
  assert.equal(n, 1);
  n = 0;
  const conflict = client(() => (++n, res(409, { codigo: "X" })));
  await assert.rejects(conflict.api.post("/p", {}, "k"));
  assert.equal(n, 1);
});

// ---------------------------------------------------------------- fila → servidor
const lot = (code, qty = 5) => ({ code, expiry: "2030-01-01", qty, cost: 10 });
const prod = (sku, sid, extra = {}) => ({
  sku,
  name: sku,
  brand: "Natura",
  line: "L",
  kind: "k",
  cost: 0,
  price: 10,
  min: 0,
  shape: 0,
  lots: [],
  sid,
  ...extra,
});
const ev = (action, sku, at) => ({ action, sku, at, by: "t" });
const store = (
  queue,
  products = [prod("A", 1), prod("B", 2)],
  orders = [],
) => ({ products, movements: [], orders, queue });

test("entrada e saída viram mutações idempotentes em ordem, com ids estáveis", async () => {
  const sent = [];
  const { api } = client(({ path, body }) => {
    sent.push(body);
    return res(200, {
      resultados: body.mutacoes.map((m) => ({
        id: m.id,
        estado: "APLICADA",
        http: 200,
      })),
    });
  });
  const q = [
    ev({ type: "entrada", lot: lot("L1", 7) }, "A", 1000),
    ev({ type: "retirar", qty: 2, reason: "Avaria" }, "B", 2000),
    ev(
      {
        type: "romaneio",
        items: [
          { sku: "A", lot: lot("L2") },
          { sku: "B", lot: lot("L3") },
        ],
      },
      "A",
      3000,
    ),
  ];
  const out = await S.push(api, store(q));
  assert.equal(out.stop, undefined);
  assert.equal(out.done.length, 3);
  const m = sent[0].mutacoes;
  assert.deepEqual(
    m.map((x) => x.tipo),
    ["ENTRADA", "SAIDA", "ENTRADA", "ENTRADA"],
  );
  assert.deepEqual(m[0].payload, {
    produtoId: 1,
    numeroLote: "L1",
    quantidade: 7,
    precoCustoCentavos: 1000,
    dataValidade: "2030-01-01",
    motivo: "COMPRA_RECEBIDA",
  });
  assert.deepEqual(m[1].payload, {
    produtoId: 2,
    quantidade: 2,
    motivo: "DANIFICADO",
  });
  assert.equal(m[0].ocorridoEm, new Date(1000).toISOString());
  // reenviar gera os mesmos ids (idempotência real fica no servidor)
  const again = await S.push(api, store(q));
  assert.deepEqual(again.done, out.done);
  assert.deepEqual(
    sent[1].mutacoes.map((x) => x.id),
    m.map((x) => x.id),
  );
});

test("lotes de no máximo 20 mutações por chamada", async () => {
  const sizes = [];
  const { api } = client(({ body }) => {
    sizes.push(body.mutacoes.length);
    return res(200, {
      resultados: body.mutacoes.map((m) => ({ id: m.id, estado: "APLICADA" })),
    });
  });
  const q = Array.from({ length: 45 }, (_, i) =>
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "A", 1000 + i),
  );
  const out = await S.push(api, store(q));
  assert.deepEqual(sizes, [20, 20, 5]);
  assert.equal(out.done.length, 45);
});

test("conflito 409 vira atenção sem perder o dado; duplicada conta como feita", async () => {
  const { api } = client(({ body }) =>
    res(200, {
      resultados: body.mutacoes.map((m, i) =>
        i === 0
          ? {
              id: m.id,
              estado: "CONFLITO",
              http: 409,
              codigo: "ESTOQUE_INSUFICIENTE",
              mensagem: "Estoque insuficiente",
            }
          : { id: m.id, estado: "DUPLICADA", http: 200 },
      ),
    }),
  );
  const q = [
    ev({ type: "retirar", qty: 9, reason: "Venda" }, "A", 1),
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "B", 2),
  ];
  const st = store(q);
  const out = await S.push(api, st);
  assert.equal(out.done.length, 1);
  assert.match(out.attention[S.eventKey(q[0])], /Estoque insuficiente/);
  const next = S.applyOutcome(st, out);
  assert.equal(next.queue.length, 1); // o recusado continua na fila
  assert.ok(next.queue[0].attention);
  assert.equal(S.pendingOf(next.queue).length, 0);
  assert.equal(S.discardAttention(next).queue.length, 0);
  // atenção não é reenviada
  const none = await S.push(api, next);
  assert.deepEqual(none.done, []);
});

test("sem rede: nada sai da fila e a ordem é preservada", async () => {
  const { api } = client(() => new Error("offline"), { retries: 0 });
  const q = [
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "A", 1),
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "B", 2),
  ];
  const out = await S.push(api, store(q));
  assert.equal(out.stop, "offline");
  assert.deepEqual(out.done, []);
  assert.equal(S.applyOutcome(store(q), out).queue.length, 2);
});

test("erro transitório de uma mutação para o envio e mantém as seguintes", async () => {
  const { api } = client(({ body }) =>
    res(200, {
      resultados: body.mutacoes.map((m, i) => ({
        id: m.id,
        estado: i === 1 ? "ERRO_TRANSITORIO" : "APLICADA",
      })),
    }),
  );
  const q = [1, 2, 3].map((i) =>
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "A", i),
  );
  const out = await S.push(api, store(q));
  assert.equal(out.stop, "retry");
  assert.equal(out.done.length, 1);
});

test("401 interrompe sem descartar; 403 marca atenção", async () => {
  const q = [ev({ type: "retirar", qty: 1, reason: "Venda" }, "A", 1)];
  const a = client(() => res(401, {}), { retries: 0 });
  assert.equal((await S.push(a.api, store(q))).stop, "unauthorized");
  const b = client(() => res(403, { message: "x" }), { retries: 0 });
  const out = await S.push(b.api, store(q));
  assert.equal(out.stop, undefined);
  assert.match(out.attention[S.eventKey(q[0])], /perfil/);
});

test("produto sem id do servidor é procurado por SKU; inexistente vira atenção", async () => {
  const { api, calls } = client(({ path }) => {
    if (path === "/api/produtos/sku/NOVO") return res(200, { id: 77 });
    if (path.startsWith("/api/produtos/sku/"))
      return res(404, { message: "Produto não encontrado" });
    return res(200, {
      resultados: [
        { id: calls.at(-1).body.mutacoes[0].id, estado: "APLICADA" },
      ],
    });
  });
  const q = [
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "NOVO", 1),
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "FANTASMA", 2),
  ];
  const st = store(q, [prod("NOVO"), prod("FANTASMA")]);
  const out = await S.push(api, st);
  assert.equal(out.sids.NOVO, 77);
  assert.match(out.attention[S.eventKey(q[1])], /não existe/);
  assert.equal(S.applyOutcome(st, out).products[0].sid, 77);
});

test("pedido: cliente achado ou criado, itens por id, confirmação usa o id do servidor", async () => {
  const log = [];
  const { api } = client(({ method, path, body, query }) => {
    log.push(`${method} ${path}`);
    if (path === "/api/clientes" && method === "GET")
      return res(200, query.search === "Rita" ? [{ id: 5, nome: "rita" }] : []);
    if (path === "/api/clientes") return res(201, { id: 6 });
    if (path === "/api/pedidos")
      return res(201, { id: 40 + body.itens.length });
    return res(200, {});
  });
  const q = [
    ev(
      { type: "novo", customer: "Rita", items: [{ sku: "A", qty: 2 }] },
      "A",
      100,
    ),
    ev({ type: "pedido", customer: "Zé", qty: 3 }, "B", 200),
    ev({ type: "confirmar", id: 100 }, "A", 300),
    ev({ type: "cancelar", id: 200 }, "B", 400),
  ];
  const st = store(q, undefined, [
    { id: 100, customer: "Rita", items: [], status: "Pendente" },
    { id: 200, customer: "Zé", items: [], status: "Pendente" },
  ]);
  const out = await S.push(api, st);
  assert.equal(out.done.length, 4);
  assert.deepEqual(out.orders, { 100: 41, 200: 41 });
  assert.ok(
    log.includes("PUT /api/pedidos/41/confirmar") &&
      log.includes("PUT /api/pedidos/41/cancelar"),
  );
  assert.ok(log.includes("POST /api/clientes")); // Zé não existia
  const next = S.applyOutcome(st, out);
  assert.equal(next.orders[0].sid, 41);
});

test("confirmar pedido com estoque insuficiente vira atenção; confirmar sem sid não envia", async () => {
  const { api } = client(({ path }) =>
    path.endsWith("/confirmar")
      ? res(409, {
          codigo: "ESTOQUE_INSUFICIENTE",
          message: "x",
          detalhes: { disponivel: 1 },
        })
      : res(200, {}),
  );
  const q = [
    ev({ type: "confirmar", id: 7 }, "A", 1),
    ev({ type: "confirmar", id: 8 }, "A", 2),
  ];
  const st = store(q, undefined, [
    { id: 7, sid: 7, customer: "x", items: [], status: "Pendente" },
  ]);
  const out = await S.push(api, st);
  assert.match(out.attention[S.eventKey(q[0])], /saldo 1/);
  assert.match(out.attention[S.eventKey(q[1])], /ainda não chegou/);
});

// ---------------------------------------------------------------- recusados: só as linhas recusadas ficam
const romaneio = (at, items) =>
  ev(
    { type: "romaneio", items: items.map(([sku, l]) => ({ sku, lot: l })) },
    items[0][0],
    at,
  );
const answer = (states) => async (call) =>
  res(200, {
    resultados: call.body.mutacoes.flatMap((m) => {
      const s = states(m);
      return s ? [{ id: m.id, ...s }] : [];
    }),
  });
const aceita = { estado: "APLICADA", http: 201 };
const recusa = {
  estado: "CONFLITO",
  http: 409,
  codigo: "LOTE_DUPLICADO",
  mensagem: "Este lote já existe.",
};

test("romaneio recusado em parte: só a linha recusada fica na fila, e o histórico não repete as aceitas", async () => {
  const at = 5000;
  const q = romaneio(at, [
    ["A", lot("L1")],
    ["B", lot("L2")],
    ["A", lot("L3")],
  ]);
  // o lançamento de verdade: estoque e histórico locais já contam as três linhas
  const st = I.change(store([]), q, "ADMIN");
  const { api } = client(
    answer((m) => (m.payload.numeroLote === "L2" ? recusa : aceita)),
  );
  const out = await S.push(api, st);
  assert.deepEqual(out.done, []);
  const next = S.applyOutcome(st, out);
  assert.equal(st.queue[0].action.items.length, 3); // applyOutcome não altera o que recebeu
  assert.equal(next.queue.length, 1);
  assert.deepEqual(
    next.queue[0].action.items.map((i) => i.lot.code),
    ["L2"],
  );
  assert.equal(next.queue[0].attention, "Este lote já existe.");
  assert.equal(S.eventKey(next.queue[0]), S.eventKey(q));
  assert.equal(S.applyOutcome(next, out).queue[0], next.queue[0]); // repetir não encolhe de novo
  const mov = (id, sku, quantidade) => ({
    id,
    tipo: "ENTRADA",
    quantidade,
    motivo: "COMPRA_RECEBIDA",
    dataMovimentacao: new Date(at).toISOString(),
    produto: { sku },
  });
  const pulled = S.applyPull(next, {
    products: [],
    lots: {},
    orders: null,
    movements: [mov(2, "A", 5), mov(1, "A", 5)],
  });
  assert.deepEqual(
    pulled.store.movements.map((m) => m.id ?? m.lots[0]),
    ["L2", "s2", "s1"],
  );
});

test("romaneio com linha sem resposta ou transitória volta inteiro, com os mesmos ids", async () => {
  const q = romaneio(
    1,
    Array.from({ length: 25 }, (_, i) => ["A", lot("L" + i)]),
  );
  const st = store([q]);
  const ids = [];
  let falha = true;
  const { api } = client(async (call) => {
    ids.push(...call.body.mutacoes.map((m) => m.id));
    if (falha && call.body.mutacoes.length === 5) return new Error("caiu");
    return answer((m) => (m.id.endsWith("#3") ? recusa : aceita))(call);
  });
  const out = await S.push(api, st);
  assert.equal(out.stop, "offline");
  const next = S.applyOutcome(st, out);
  assert.equal(next.queue[0].action.items.length, 25);
  assert.equal(next.queue[0].attention, undefined);
  const first = ids.splice(0);
  falha = false;
  const again = S.applyOutcome(next, await S.push(api, next));
  assert.deepEqual(ids, first);
  assert.deepEqual(
    again.queue[0].action.items.map((i) => i.lot.code),
    ["L3"],
  );
  const slow = client(
    answer((m) =>
      m.id.endsWith("#0") ? recusa : { estado: "ERRO_TRANSITORIO" },
    ),
  );
  const r = await S.push(slow.api, st);
  assert.equal(r.stop, "retry");
  assert.equal(S.applyOutcome(st, r).queue[0], q);
});

test("segunda chamada recusada por inteiro: as linhas que já entraram saem da fila", async () => {
  const q = romaneio(
    1,
    Array.from({ length: 22 }, (_, i) => ["A", lot("L" + i)]),
  );
  const { api } = client((call) =>
    call.body.mutacoes.length === 2
      ? res(403, {})
      : answer(() => aceita)(call),
  );
  const out = await S.push(api, store([q]));
  const [e] = S.applyOutcome(store([q]), out).queue;
  assert.deepEqual(
    e.action.items.map((i) => i.lot.code),
    ["L20", "L21"],
  );
  assert.match(e.attention, /perfil/);
});

test("corrigir troca o recusado pelo novo de uma vez; se o novo não serve, o recusado continua", async () => {
  const estoque = [prod("A", 1, { lots: [lot("L1", 5)] }), prod("B", 2)];
  const recusado = {
    ...ev({ type: "retirar", qty: 9, reason: "Venda" }, "A", 10),
    attention: "Estoque insuficiente no servidor.",
  };
  const outro = {
    ...romaneio(20, [["B", lot("X")]]),
    attention: "Este lote já existe.",
  };
  const antigo = { sku: "A", qty: -9, reason: "Venda", at: 10, lots: ["L1"] };
  const st = { ...store([recusado, outro], estoque), movements: [antigo] };
  const novo = (qty) =>
    ev({ type: "retirar", qty, reason: "Venda" }, "A", 30);
  const key = S.eventKey(recusado);
  assert.throws(
    () => S.correct(st, key, novo(6), "ADMIN"),
    /Estoque insuficiente/,
  );
  assert.equal(st.queue.length, 2);
  const next = S.correct(st, key, novo(2), "ADMIN");
  assert.deepEqual(
    next.queue.map((e) => e.at),
    [20, 30],
  );
  assert.equal(I.available(next.products[0]), 3); // só a corrigida conta
  assert.deepEqual(
    next.movements.map((m) => m.at),
    [30],
  );
  // a tela reaberta não lança duas vezes
  assert.throws(
    () => S.correct(next, key, novo(1), "ADMIN"),
    /já foi corrigido ou descartado/,
  );
});

test("a troca é gravada numa transação só, sem deixar o recusado no aparelho", async () => {
  const { DatabaseSync } = require("node:sqlite");
  const { sqlite } = require("../data/sql.ts");
  const { delta, queueRewritten } = require("../data/storage.ts");
  const file = new DatabaseSync(":memory:");
  let transactions = 0;
  const db = await sqlite({
    execAsync: async (s) => file.exec(s),
    runAsync: async (s, ...a) => file.prepare(s).run(...a),
    getAllAsync: async (s) => file.prepare(s).all(),
    withTransactionAsync: async (fn) => (transactions++, await fn()),
  });
  const st = I.change(
    store([], [prod("A", 1, { lots: [lot("L1", 5)] })]),
    ev({ type: "retirar", qty: 4, reason: "Venda" }, "A", 10),
    "ADMIN",
  );
  st.queue = [{ ...st.queue[0], attention: "x" }];
  await db.write({ ...delta(st), catalogs: [] }, false, [], true);
  const next = S.correct(
    st,
    S.eventKey(st.queue[0]),
    ev({ type: "retirar", qty: 1, reason: "Venda" }, "A", 30),
    "ADMIN",
  );
  transactions = 0;
  await db.write(
    delta(next, st, S.REWRITTEN),
    queueRewritten(next, st),
    [],
    false,
    S.REWRITTEN,
  );
  assert.equal(transactions, 1);
  const saved = await db.read();
  assert.deepEqual(
    saved.queue.map((e) => e.at),
    [30],
  );
  assert.deepEqual(
    saved.movements.map((m) => m.at),
    [30],
  );
  file.close();
});

test("descartar um recusado não mexe nos outros e leva junto o pedido que só existia aqui", () => {
  const pedido = {
    ...ev({ type: "novo", customer: "Rita", items: [{ sku: "A", qty: 1 }] }, "A", 7),
    attention: "x",
  };
  const outro = {
    ...ev({ type: "retirar", qty: 1, reason: "Venda" }, "A", 8),
    attention: "y",
  };
  const pendente = ev({ type: "retirar", qty: 1, reason: "Venda" }, "A", 9);
  const st = store([pedido, outro, pendente], undefined, [
    { id: 7, customer: "Rita", items: [], status: "Pendente" },
    { id: 3, sid: 3, customer: "Ana", items: [], status: "Pendente" },
  ]);
  st.movements = [8, 9].map((at) => ({ sku: "A", qty: -1, at, lots: ["L"] }));
  const one = S.discardAttention(st, S.eventKey(pedido));
  assert.deepEqual(one.queue, [outro, pendente]);
  assert.deepEqual(
    one.orders.map((o) => o.id),
    [3],
  );
  assert.equal(one.movements.length, 2);
  const all = S.discardAttention(st);
  assert.deepEqual(all.queue, [pendente]); // o que ainda vai subir fica
  assert.deepEqual(
    all.movements.map((m) => m.at),
    [9],
  );
});

test("Corrigir abre a tela certa preenchida; o que não dá para corrigir só tem Descartar", () => {
  const r = ev({ type: "retirar", qty: 3, reason: "Brinde" }, "A", 1);
  assert.deepEqual(S.correction(r), {
    pathname: "/retirar",
    params: {
      corrigir: S.eventKey(r),
      sku: "A",
      motivo: "Brinde",
      quantidade: "3",
    },
  });
  const e = romaneio(2, [["A", lot("L1")]]);
  assert.deepEqual(S.correction(e), {
    pathname: "/entrada",
    params: { corrigir: S.eventKey(e) },
  });
  assert.deepEqual(S.receiptOf(e), e.action.items);
  assert.deepEqual(
    S.receiptOf(ev({ type: "entrada", lot: lot("L9") }, "B", 3)),
    [{ sku: "B", lot: lot("L9") }],
  );
  const n = ev({ type: "novo", customer: "Rita", items: [] }, "A", 4);
  assert.equal(S.correction(n).pathname, "/novo-pedido");
  for (const type of ["confirmar", "cancelar", "editar", "arquivar"])
    assert.equal(S.correction(ev({ type }, "A", 5)), undefined);
});

// ---------------------------------------------------------------- servidor → app
const sp = (sku, id, extra = {}) => ({
  id,
  sku,
  nome: "Nome " + sku,
  tipoProduto: "Deo",
  fragrancia: null,
  precoCustoCentavos: 5000,
  precoVendaCentavos: 12990,
  estoqueMinimo: 2,
  active: true,
  linha: { id: 1, nome: "Aire", marca: { id: 1, nome: "Jequiti" } },
  quantidadeTotal: 0,
  ...extra,
});

test("reconcilia por SKU: servidor manda, preserva volume da semente, acrescenta novos, sem mudança = null", () => {
  const local = prod("S1", undefined, {
    name: "velho",
    price: 1,
    kind: "Deo · 100 ml",
    brand: "Jequiti",
    line: "Aire",
    lots: [lot("OLD")],
  });
  const long = "X".repeat(60);
  const st = store([], [local, prod(long, undefined)]);
  const pulled = {
    products: [
      sp("S1", 11, { quantidadeTotal: 4 }),
      sp("X".repeat(50), 12), // servidor corta o SKU em 50
      sp("NOVO", 13, { active: false, precoCustoCentavos: 0 }),
    ],
    lots: {
      11: [
        {
          numeroLote: "Z9",
          dataValidade: "2031-05-01",
          quantidade: 4,
          precoCustoLoteCentavos: 4500,
        },
      ],
    },
    orders: null,
    movements: null,
  };
  const r = S.applyPull(st, pulled);
  const [a, b, c] = [
    r.store.products[0],
    r.store.products[1],
    r.store.products[2],
  ];
  assert.equal(a.name, "Nome S1");
  assert.equal(a.price, 129.9);
  assert.equal(a.min, 2);
  assert.equal(a.kind, "Deo · 100 ml"); // volume vem da semente
  assert.deepEqual(a.lots, [
    { code: "Z9", expiry: "2031-05-01", qty: 4, cost: 45 },
  ]); // lotes: do servidor
  assert.equal(a.sid, 11);
  assert.equal(b.sku, "X".repeat(50));
  assert.equal(b.sid, 12);
  assert.equal(r.store.products.length, 3);
  assert.equal(c.archived, true);
  assert.equal(c.costUnknown, true);
  assert.deepEqual(r.reset, []);
  // segunda vez com os mesmos dados: nada a gravar e objetos reaproveitados
  assert.equal(S.applyPull(r.store, pulled), null);
});

test("pedidos e movimentações: servidor substitui; o que só existe local (fila) continua no topo", () => {
  const localOrder = {
    id: 5e12,
    customer: "Local",
    items: [],
    status: "Pendente",
  };
  const localMov = {
    sku: "A",
    qty: 1,
    reason: "Romaneio",
    at: 123,
    by: "t",
    lots: ["L"],
  };
  const staleMov = {
    sku: "A",
    qty: 9,
    reason: "Venda",
    at: 1,
    by: "t",
    lots: [],
  }; // otimista já enviado: sai
  const st = {
    ...store([ev({ type: "entrada", lot: lot("L") }, "A", 123)]),
    orders: [
      localOrder,
      { id: 3, sid: 3, customer: "Velho", items: [], status: "Pendente" },
    ],
    movements: [localMov, staleMov],
  };
  const pulled = {
    products: [],
    lots: {},
    orders: [
      {
        id: 3,
        status: "CONFIRMADO",
        cliente: { nome: "Ana" },
        itens: [
          { produto: { sku: "A" }, quantidade: 2, precoUnitarioCentavos: 1050 },
        ],
      },
    ],
    movements: [
      {
        id: 9,
        tipo: "SAIDA",
        quantidade: 2,
        motivo: "VENDA",
        dataMovimentacao: "2026-12-17T10:00:00.000Z",
        ocorridoEm: null,
        usuario: { fullName: "Ana" },
        produto: { sku: "A" },
      },
      {
        id: 8,
        tipo: "ENTRADA",
        quantidade: 6,
        motivo: "COMPRA_RECEBIDA",
        dataMovimentacao: "2026-12-16T10:00:00.000Z",
        ocorridoEm: "2026-12-16T09:00:00.000Z",
        usuario: null,
        produto: { sku: "A" },
      },
    ],
  };
  const r = S.applyPull(st, pulled);
  assert.deepEqual(r.reset.sort(), ["movements", "orders"]);
  assert.equal(r.store.orders[0].id, 5e12); // local sem sid fica
  assert.deepEqual(r.store.orders[1], {
    id: 3,
    sid: 3,
    customer: "Ana",
    status: "Confirmado",
    items: [{ sku: "A", qty: 2, price: 10.5 }],
  });
  assert.equal(r.store.orders.length, 2);
  assert.deepEqual(
    r.store.movements.map((m) => m.id ?? "local"),
    ["local", "s9", "s8"],
  );
  assert.equal(r.store.movements[1].qty, -2);
  assert.equal(r.store.movements[1].reason, "Venda");
  assert.equal(r.store.movements[2].at, Date.parse("2026-12-16T09:00:00.000Z"));
});

test("pull busca todos os lotes numa chamada só, com 290 produtos em estoque, e tolera 403 em pedidos/movimentações", async () => {
  const ids = Array.from({ length: 290 }, (_, i) => i + 1);
  const { api, calls } = client(({ path }) => {
    if (path === "/api/produtos")
      return res(
        200,
        // quantidadeTotal só conta lote ATIVO: o produto 1 tem saldo, mas todo vencido
        ids.map((id) =>
          sp("P" + id, id, { quantidadeTotal: id === 1 ? 0 : 3 }),
        ),
      );
    if (path === "/api/estoque/lotes")
      return res(
        200,
        ids.map((id) => ({
          produtoId: id,
          numeroLote: "L" + id,
          quantidade: 3,
          dataValidade: id === 1 ? "2020-01-01" : "2030-01-01",
          precoCustoLoteCentavos: null,
        })),
      );
    return res(403, { message: "Seu perfil não permite" });
  });
  const p = await S.pull(api);
  assert.equal(p.orders, null);
  assert.equal(p.movements, null);
  assert.deepEqual(
    calls.filter((c) => c.path.includes("lotes")).map((c) => c.path),
    ["/api/estoque/lotes"],
  );
  assert.equal(calls.length, 4);
  const { products } = S.applyPull(store([], []), p).store;
  assert.equal(products.length, 290);
  assert.ok(products.every((x) => x.lots.length === 1));
  assert.deepEqual(products[0].lots, [
    { code: "L1", expiry: "2020-01-01", qty: 3, cost: 0 },
  ]); // o vencido continua aparecendo
});

test("lote sem validade não quebra a lista, não vence e sai por último", () => {
  const lots = [
    { numeroLote: "SEM", dataValidade: null, quantidade: 1 },
    { numeroLote: "COM", dataValidade: "2030-01-01", quantidade: 1 },
  ];
  const p = S.mapProduct(sp("A", 1), lots);
  assert.deepEqual(
    I.active(p).map((l) => l.code),
    ["COM", "SEM"],
  );
  assert.equal(I.date(I.active(p)[1].expiry), "data não informada");
});

test("o motivo escolhido no app é o mesmo antes e depois de sincronizar", async () => {
  const { api, calls } = client(({ body }) =>
    res(200, {
      resultados: body.mutacoes.map((m) => ({ id: m.id, estado: "APLICADA" })),
    }),
  );
  const q = I.reasons.map((reason, i) =>
    ev({ type: "retirar", qty: 1, reason }, "A", i + 1),
  );
  await S.push(api, store(q));
  const sent = calls[0].body.mutacoes.map((m) => m.payload);
  assert.deepEqual(
    sent.filter((p) => p.motivo === "OUTRO").map((p) => p.detalhe),
    ["Uso interno", "Brinde"],
  );
  assert.ok(sent.every((p) => p.motivo === "OUTRO" || !("detalhe" in p)));
  const back = (p) =>
    S.mapMovement({
      id: 1,
      tipo: "SAIDA",
      quantidade: 1,
      produto: { sku: "A" },
      dataMovimentacao: "2026-12-17T10:00:00.000Z",
      detalhe: null,
      ...p,
    }).reason;
  assert.deepEqual(sent.map(back), I.reasons);
  assert.equal(
    back({ motivo: "VENDA", detalhe: "Pedido confirmado" }),
    "Pedido confirmado",
  );
  assert.equal(back({ motivo: "OUTRO", detalhe: undefined }), "Outro"); // registro antigo
});

test("retirada que a 2.1.0 já tinha enviado sem detalhe não vira recusa nem duplica", async () => {
  const sent = [];
  const { api } = client(({ body }) => {
    sent.push(body.mutacoes);
    return res(200, {
      resultados: body.mutacoes.map((m) =>
        m.payload.detalhe
          ? {
              id: m.id,
              estado: "CONFLITO",
              http: 422,
              codigo: "IDEMPOTENCY_KEY_REUTILIZADA",
            }
          : { id: m.id, estado: "DUPLICADA", http: 200 },
      ),
    });
  });
  const q = [ev({ type: "retirar", qty: 1, reason: "Brinde" }, "A", 1)];
  const out = await S.push(api, store(q));
  assert.deepEqual(out.done, [S.eventKey(q[0])]);
  assert.deepEqual(out.attention, {});
  assert.equal(sent[1][0].id, sent[0][0].id);
});

test("mudar só o preço não manda o estoque mínimo (não desfaz o que outro aparelho definiu)", async () => {
  const { products } = require("./dados.cjs");
  const { api, calls } = client(() => res(200, {}));
  const store = I.change(
    {
      products: [{ ...products[0], sid: 7, min: 0 }],
      movements: [],
      orders: [],
      queue: [],
    },
    { at: 1, sku: products[0].sku, by: "ana", action: { type: "editar", price: 10 } },
    "ADMIN",
  );
  assert.equal(store.products[0].min, 0);
  await S.push(api, store);
  assert.deepEqual(calls[0].body, { precoVendaCentavos: 1000 });
});

test("pedido que ganhou número do servidor continua achável pelo id local", () => {
  const local = { id: 1700000000000, sid: 7, customer: "Ana", status: "Pendente", items: [] };
  const server = { id: 7, cliente: { nome: "Ana" }, status: "PENDENTE", itens: [] };
  const pulled = { products: [], lots: {}, orders: [server], movements: null };
  const first = S.applyPull(store([], undefined, [local]), pulled).store;
  assert.equal(S.findOrder(first.orders, 1700000000000).id, 7);
  const again = S.applyPull(first, pulled);
  assert.equal(S.findOrder((again?.store ?? first).orders, 1700000000000).id, 7);
});
