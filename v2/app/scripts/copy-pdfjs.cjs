// O pdfjs-dist carrega o próprio worker com import() dinâmico, que o Metro não empacota.
// Os arquivos vão para public/ (servidos como estão) e o app web os carrega como módulo.
const { cpSync } = require("node:fs");
const { join } = require("node:path");

const from = join(__dirname, "../node_modules/pdfjs-dist");
const to = join(__dirname, "../public/pdfjs");
for (const file of [
  "legacy/build/pdf.min.mjs",
  "legacy/build/pdf.worker.min.mjs",
  "cmaps",
  "standard_fonts",
  "wasm", // imagens JPEG 2000 e JBIG2 de dentro do PDF
  "iccs",
])
  cpSync(join(from, file), join(to, file.replace("legacy/build/", "")), {
    recursive: true,
  });
