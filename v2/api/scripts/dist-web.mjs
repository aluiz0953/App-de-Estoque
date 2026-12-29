// O wrangler roda isto antes de `dev` e de `deploy` (build.command no wrangler.jsonc). Prepara ../app/dist, a pasta "assets".
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const dist = new URL("../../app/dist/", import.meta.url);
if (existsSync(new URL("index.html", dist))) {
  // o app divide a origem com a API: nenhum outro site pode abri-lo num quadro para induzir cliques
  writeFileSync(new URL("_headers", dist), "/*\n  X-Frame-Options: DENY\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: same-origin\n");
} else if (process.env.WRANGLER_COMMAND === "dev") {
  mkdirSync(dist, { recursive: true }); // só a API: o wrangler exige que a pasta exista
} else {
  console.error("Falta o app web em v2/app/dist. Publique com `npm run deploy`, que o gera antes.");
  process.exit(1); // publicar sem ele tiraria a versão web do ar
}
