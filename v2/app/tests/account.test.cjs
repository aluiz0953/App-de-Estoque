// Minha conta e Equipe, com fetch simulado. Run with node --test on Node 24+.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createClient } = require("../data/api.ts");
const A = require("../data/account.ts");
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
