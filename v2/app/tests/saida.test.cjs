// Sair da conta sempre passa pela confirmação. As telas não rodam no node, então o teste lê o código delas.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const files = ["app", "theme"].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) =>
      fs
        .readFileSync(path.join(root, dir, f), "utf8")
        .replaceAll("\r\n", "\n"),
    ),
);
test("só ConfirmLogout chama logout(), e os dois botões abrem a confirmação", () => {
  const code = files.join("\n");
  const confirm = code.match(/export function ConfirmLogout[\s\S]*?\n}\n/)?.[0];
  assert.ok(confirm, "falta o ConfirmLogout");
  assert.match(confirm, /await logout\(\)/);
  assert.equal(code.match(/\blogout\(\)/g).length, 1);
  assert.equal(code.match(/<ConfirmLogout\b/g).length, 2); // aba Mais e painel de sincronização
});
