// Gera scripts/seed-catalogo-real.sql a partir de ../app/data/catalogo-real.json (backup do app antigo).
// Uso: npm run catalogo:gerar   (depois: npm run db:seed-real, só no D1 local)
import { readFileSync, writeFileSync } from "node:fs";

const entrada = new URL("../../app/data/catalogo-real.json", import.meta.url);
const saida = new URL("./seed-catalogo-real.sql", import.meta.url);
const { products } = JSON.parse(readFileSync(entrada, "utf8"));
const agora = "2026-10-15T00:00:00.000Z"; // data do backup: saída determinística
const q = (v) => (v == null || v === "" ? "NULL" : `'${String(v).replaceAll("'", "''")}'`);
const centavos = (v) => Math.round(Number(v) * 100);
const marca = (b) => `(SELECT id FROM marcas WHERE nome = ${q(b)})`;
const linha = (p) => `(SELECT id FROM linhas WHERE marca_id = ${marca(p.brand)} AND nome = ${q(p.line)})`;

const marcas = [...new Set(products.map((p) => p.brand))];
const linhas = [...new Map(products.map((p) => [p.brand + "\0" + p.line, p])).values()];
const sql = [
  "-- GERADO por scripts/gerar-catalogo.mjs — não edite. Catálogo real: marcas, linhas e produtos, sem estoque.",
  "INSERT OR IGNORE INTO marcas (nome, is_active, created_at, updated_at) VALUES",
  marcas.map((b) => `  (${q(b)}, 1, '${agora}', '${agora}')`).join(",\n") + ";",
  "INSERT OR IGNORE INTO linhas (marca_id, nome, is_active, created_at, updated_at) VALUES",
  linhas.map((p) => `  (${marca(p.brand)}, ${q(p.line)}, 1, '${agora}', '${agora}')`).join(",\n") + ";",
  // Blocos de 40 linhas: um INSERT único estoura o limite de tamanho de statement do D1 (SQLITE_TOOBIG).
  ...Array.from({ length: Math.ceil(products.length / 40) }, (_, i) =>
    "INSERT OR IGNORE INTO produtos (linha_id, sku, nome, barcode_ean13, preco_custo_centavos, preco_venda_centavos, tipo_produto, fragrancia, estoque_minimo, is_active, created_at, updated_at) VALUES\n" +
    products
      .slice(i * 40, i * 40 + 40)
      .map(
        (p) =>
          `  (${linha(p)}, ${q(p.sku)}, ${q(p.name)}, ${q(p.ean13)}, ${centavos(p.cost)}, ${centavos(p.price)}, ${q(p.type && p.type.slice(0, 50))}, ${q(p.fragrance)}, ${p.min}, ${p.archived ? 0 : 1}, '${agora}', '${agora}')`,
      )
      .join(",\n") + ";",
  ),
  "",
].join("\n");
writeFileSync(saida, sql);
console.log(`${marcas.length} marcas, ${linhas.length} linhas, ${products.length} produtos -> scripts/seed-catalogo-real.sql`);
