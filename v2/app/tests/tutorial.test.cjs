const { test } = require("node:test");
const assert = require("node:assert/strict");
const { tutorialSteps, tutorialSeen, markTutorialSeen } = require("../data/tutorial.ts");
const store = () => { const m = new Map(); return { read: (k) => m.get(k) ?? null, write: (k, v) => m.set(k, v) }; };
test("tutorial aparece uma vez por usuário; Pular marca como visto", () => {
  const { read, write } = store();
  assert.equal(tutorialSeen(read, "ana"), false);
  markTutorialSeen(write, "ana");
  assert.equal(tutorialSeen(read, "ana"), true);
  assert.equal(tutorialSeen(read, "gerente"), false);
});
test("passos respeitam o perfil", () => {
  const ids = (r) => tutorialSteps(r).map((x) => x.id);
  assert.equal(ids("ADMIN").length, 5);
  assert.deepEqual(ids("OPERATOR"), ["hoje", "entrada", "retirar", "revistas"]);
  assert.deepEqual(ids("AUDITOR"), ["hoje", "revistas"]);
});
