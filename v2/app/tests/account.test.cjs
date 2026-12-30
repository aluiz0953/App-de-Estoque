// Minha conta e Equipe, com fetch simulado. Run with node --test on Node 24+.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("../data/api.ts");
const A = require("../data/account.ts");
// Outra pessoa entrando num aparelho com lançamentos na fila.
const entrada = (id = 2) => {
  const calls = [];
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => null, // na tela de login não há sessão aberta
    fetch: async (url, init) => {
      calls.push([new URL(url).pathname, init.headers.Authorization]);
      return {
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify({ id, token: "novo", user: "bia" }),
      };
    },
  });
  return { api, calls };
};
test("outra pessoa não entra por cima da fila: encerra a sessão aberta e avisa quantos e de quem", async () => {
  const { api, calls } = entrada();
  await assert.rejects(
    A.openSession(api, ["bia", "x", true], {
      owner: "1",
      ownerName: "Ana Lima",
      waiting: 3,
    }),
    (e) =>
      e instanceof A.QueueHeld && e.waiting === 3 && /3 .*Ana Lima/.test(e.message),
  );
  assert.deepEqual(calls, [
    ["/api/auth/login", undefined],
    ["/api/auth/logout", "Bearer novo"],
  ]);
});
test("quem usava o aparelho entra e envia; com a fila vazia ou descarte escolhido, a troca acontece", async () => {
  const open = (device, id) =>
    A.openSession(entrada(id).api, ["bia", "x", true], device);
  assert.equal((await open({ owner: "2", waiting: 3 })).reset, false); // a própria dona
  assert.equal((await open({ owner: null, waiting: 0 })).reset, false); // primeiro acesso
  assert.equal((await open({ owner: "1", waiting: 0 })).reset, true);
  const r = await open({ owner: "1", waiting: 3, discard: true });
  assert.equal(r.reset, true);
  assert.equal(r.session.token, "novo");
});
test("aviso da fila sem o nome (instalação antiga) e no singular", () => {
  assert.equal(
    new A.QueueHeld(1).message,
    "Há 1 lançamento de outra conta guardado neste aparelho, ainda fora do servidor.",
  );
  assert.equal(
    new A.QueueHeld(2, "Ana").message,
    "Há 2 lançamentos de Ana guardados neste aparelho, ainda fora do servidor.",
  );
});
const client = (status, body) => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push([
      init.method,
      new URL(url).pathname,
      init.body && JSON.parse(init.body),
    ]);
    if (status === 0) throw Error("sem rede");
    return {
      status,
      headers: { get: () => null },
      text: async () => (body === undefined ? "" : JSON.stringify(body)),
    };
  };
  const api = createClient({
    baseUrl: "http://x",
    getToken: () => "tok",
    fetch,
    sleep: async () => {},
  });
  return { api, calls };
};
const person = (id, extra = {}) => ({
  id,
  username: "u" + id,
  email: `u${id}@x.test`,
  fullName: "Pessoa " + id,
  role: "OPERATOR",
  active: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  lastLogin: null,
  ...extra,
});

test("senha nova: mínimo do servidor, repetição igual e diferente da atual", () => {
  assert.match(A.passwordProblem("123456789"), /10 caracteres/);
  assert.equal(A.passwordProblem("1234567890"), "");
  assert.match(A.passwordProblem("1234567890", "123456789x"), /iguais/);
  assert.match(
    A.passwordProblem("1234567890", "1234567890", "1234567890"),
    /diferente/,
  );
  assert.equal(
    A.passwordProblem("1234567890", "1234567890", "antiga-senha"),
    "",
  );
});

test("trocar a própria senha: manda a atual e a nova; recusa vira texto", async () => {
  const ok = client(204);
  await A.changePassword(ok.api, "atual", "nova-senha-1");
  assert.deepEqual(ok.calls, [
    [
      "PUT",
      "/api/auth/senha",
      { senhaAtual: "atual", novaSenha: "nova-senha-1" },
    ],
  ]);
  const wrong = client(400, {
    message: "Senha atual incorreta",
    codigo: "SENHA_ATUAL_INVALIDA",
  });
  await assert.rejects(
    A.changePassword(wrong.api, "x", "nova-senha-1"),
    /Senha atual incorreta/,
  );
});

test("sem resposta na troca: não repete sozinho e avisa que a senha pode já ter mudado", async () => {
  const lost = client(0);
  await assert.rejects(
    A.changePassword(lost.api, "atual", "nova-senha-1"),
    /pode já estar valendo/,
  );
  assert.equal(lost.calls.length, 1);
});

test("equipe: quem espera liberação vem primeiro; ações usam as rotas do servidor", async () => {
  const list = client(200, [
    person(1),
    person(2, { active: false, lastLogin: "2026-12-02T00:00:00.000Z" }),
    person(3, { active: false }),
  ]);
  const team = await A.team(list.api);
  assert.deepEqual(
    team.map((p) => p.id),
    [3, 1, 2],
  );
  assert.deepEqual(team.map(A.standing), ["waiting", "active", "off"]);

  const { api, calls } = client(200, person(3));
  await A.setActive(api, 3, true);
  await A.setActive(api, 3, false);
  await A.setRole(api, 3, "MANAGER");
  await A.resetPassword(api, 3, "nova-senha-1");
  assert.deepEqual(calls, [
    ["PUT", "/api/usuarios/3/activate", undefined],
    ["PUT", "/api/usuarios/3/deactivate", undefined],
    ["PUT", "/api/usuarios/3/role", { role: "MANAGER" }],
    ["PUT", "/api/usuarios/3/senha", { novaSenha: "nova-senha-1" }],
  ]);
});
const novaConta = {
  fullName: " Bia Souza ",
  username: " bia ",
  email: " bia@exemplo.test ",
  password: "senha-de-teste",
  again: "senha-de-teste",
};
test("criar conta: confere os campos antes de enviar", () => {
  const p = (d) => A.signupProblem({ ...novaConta, ...d });
  assert.equal(p({}), "");
  assert.match(p({ fullName: " " }), /nome/);
  assert.match(p({ username: "" }), /usuário/);
  assert.match(p({ email: "bia@" }), /e-mail/);
  assert.match(p({ password: "curta", again: "curta" }), /10 caracteres/);
  assert.match(p({ again: "outra-senha-aqui" }), /não estão iguais/);
});
test("criar conta: envia sem token e avisa quando não dá para saber se gravou", async () => {
  let sent;
  const api = (status) =>
    createClient({
      baseUrl: "http://x",
      getToken: () => "de-outra-pessoa",
      fetch: async (url, init) => {
        sent = [new URL(url).pathname, init.headers.Authorization, JSON.parse(init.body)];
        return { status, headers: { get: () => null }, text: async () => "{}" };
      },
    });
  await A.register(api(201), novaConta);
  assert.deepEqual(sent, [
    "/api/auth/register",
    undefined,
    { fullName: "Bia Souza", username: "bia", email: "bia@exemplo.test", password: "senha-de-teste" },
  ]);
  await assert.rejects(A.register(api(500), novaConta), /pode ter sido criada/);
});
