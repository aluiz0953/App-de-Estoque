// Contraste e leitor de tela. As telas não rodam no node: as cores saem de theme/tokens.ts e os papéis, do código.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../data/revistas.ts");
const root = path.join(__dirname, "..");
const read = (f) =>
  fs.readFileSync(path.join(root, f), "utf8").replaceAll("\r\n", "\n");
const screens = ["app", "theme"].flatMap((dir) =>
  fs
    .readdirSync(path.join(root, dir), { recursive: true })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => [dir + "/" + f, read(path.join(dir, f))]),
);

// ---------------------------------------------------------------- contraste
const tokens = read("theme/tokens.ts");
const object = (start) =>
  tokens.slice(tokens.indexOf(start)).match(/\{[\s\S]*?\n\}/)[0];
const light = new Function("return " + object("export const light"))();
const dark = new Function("light", "return " + object("export const dark"))(
  light,
);
const rgb = (hex) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const luminance = (color) => {
  const [r, g, b] = color.map((v) =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// dim: escurecido pelo mouse na web (Tap, brightness 0.95)
const contrast = (text, back, dim = 1) => {
  const [a, b] = [text, back]
    .map((hex) => luminance(rgb(hex).map((v) => v * dim)))
    .sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};
// Cor do texto → fundos em que ela aparece. "success.1" = segundo item do par.
const pairs = {
  ink: ["surface", "canvas", "tint", "border"],
  secondary: ["surface", "canvas"],
  accent: ["surface", "canvas", "tint"],
  rose: ["surface", "canvas"],
  on: ["accent"],
  surface: ["ink", "accent", "rose"], // aviso rápido e capa de revista sem imagem
  "danger.1": ["danger.0", "surface", "canvas"],
  "warning.1": ["warning.0", "surface", "canvas"],
  "success.1": ["success.0"],
  "neutral.1": ["neutral.0"],
};
const get = (c, name) =>
  name.split(".").reduce((value, part) => value[part], c);
for (const [theme, c] of [
  ["claro", light],
  ["escuro", dark],
])
  test(`texto com contraste de pelo menos 4,5:1 no tema ${theme}`, () => {
    for (const [text, backs] of Object.entries(pairs))
      for (const back of backs)
        for (const dim of [1, 0.95]) {
          const n = contrast(get(c, text), get(c, back), dim);
          assert.ok(n >= 4.5, `${text} em ${back} (${dim}): ${n.toFixed(2)}`);
        }
  });
test("toda cor usada em texto está na tabela de contraste", () => {
  const used = new Set();
  for (const [, code] of screens) {
    for (const [tag] of code.matchAll(/<(?:T|Text)\b[^<]*/g))
      for (const [, name, i] of tag.matchAll(/\bc\.(\w+)(?:\[(\d)\])?/g))
        if (name !== "border") used.add(i ? name + "." + i : name);
  }
  assert.ok(used.has("ink") && used.has("danger.1"));
  assert.deepEqual(
    [...used].filter((name) => !pairs[name]),
    [],
  );
});
test("nome da aba inativa passa de 4,5:1 parado e com o mouse em cima", () => {
  const name = read("theme/TabIsland.tsx").match(
    /color = selected \? c\.accent : c\.(\w+)/,
  )[1];
  for (const c of [light, dark])
    for (const back of ["surface", "canvas"])
      assert.ok(
        contrast(c[name], c[back]) >= 4.5,
        `${name} em ${back}: ${contrast(c[name], c[back]).toFixed(2)}`,
      );
});

// ---------------------------------------------------------------- leitor de tela
/** [abertura, conteúdo] de cada <name>…</name>, respeitando chaves e aninhamento. */
function elements(code, name) {
  const found = [];
  for (const { index } of code.matchAll(new RegExp(`<${name}\\b`, "g"))) {
    let depth = 0,
      end = index;
    for (; end < code.length; end++) {
      if (code[end] === "{") depth++;
      else if (code[end] === "}") depth--;
      else if (code[end] === ">" && !depth && code[end - 1] !== "=") break;
    }
    const open = code.slice(index, end + 1);
    found.push([
      open,
      open.endsWith("/>")
        ? ""
        : code.slice(end + 1, code.indexOf(`</${name}>`, end)),
    ]);
  }
  return found;
}
test("todo botão só com ícone tem nome para o leitor de tela", () => {
  let icons = 0;
  for (const [file, code] of screens)
    for (const name of ["Tap", "Pressable"])
      for (const [open, body] of elements(code, name)) {
        if (/<(T|Text)\b|\{children\}|\{content\}/.test(body)) continue;
        icons++;
        assert.match(open, /\b(label|accessibilityLabel)=/, file + ": " + open);
      }
  assert.ok(icons > 10);
});
test("erros são alertas e resultados são avisos, em regiões que já estão na tela", () => {
  const note = read("theme/ui.tsx").match(
    /export function Note[\s\S]*?\n}\n/,
  )[0];
  assert.match(note, /role=\{error \? "alert" : "status"\}/);
  assert.match(
    note,
    /accessibilityLiveRegion=\{error \? "assertive" : "polite"\}/,
  );
  assert.match(note, /if \(!children && !live\) return null/); // vazia, a região viva continua montada
  for (const [file, code] of screens) {
    // região criada junto com o texto não é falada
    assert.doesNotMatch(code, /&&\s*\(?\s*<Note (error|live)/, file);
    // erro fora do Note não é falado
    assert.doesNotMatch(code, /<T\b[^>]*danger\[1\][^>]*>\s*\{error/, file);
  }
  const login = read("app/login.tsx");
  assert.match(login, /<Note error>\{error\}<\/Note>/);
  assert.match(login, /<Note live>\{[^}]*"Entrando…"\}<\/Note>/);
});
test("Manter conectado é uma caixa de seleção com estado", () => {
  assert.match(
    read("theme/ui.tsx"),
    /accessibilityRole=\{box \? "checkbox" : "button"\}/,
  );
  const [open] = elements(read("app/login.tsx"), "Tap").find(([, body]) =>
    body.includes("Manter conectado"),
  );
  assert.match(open, /checked=\{remember\}/);
});
test("página de revista é descrita com título, número e total", () => {
  const item = { titulo: "Ciclo 12", totalPaginas: 48 };
  assert.equal(R.descricao(item, 3), "Ciclo 12, página 3 de 48");
  assert.equal(R.descricao(item, 0), "Ciclo 12, capa");
  assert.equal(
    read("theme/catalog.tsx").match(/accessibilityLabel=/g).length,
    read("theme/catalog.tsx").match(/descricao\(item, page\)/g).length,
  );
});
