import type { DocumentPickerAsset } from "expo-document-picker";
import { jpegUnder, ReadableError } from "./magazines.ts";
export async function pages(asset: DocumentPickerAsset) {
  const worker = new Worker(new URL("./pdf.worker", window.location.href));
  try {
    return await new Promise<number>((resolve, reject) => {
      worker.onmessage = ({ data }) =>
        typeof data === "number" ? resolve(data) : reject(Error());
      worker.onerror = () => reject(Error());
      worker.postMessage(asset.file);
    });
  } finally {
    worker.terminate();
    URL.revokeObjectURL(asset.uri);
  }
}

let library: Promise<any> | undefined;
// Copiado para public/pdfjs por scripts/copy-pdfjs.cjs; o módulo se publica em globalThis.pdfjsLib.
function pdfjs() {
  return (library ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/pdfjs/pdf.min.mjs";
    script.onload = () => resolve((globalThis as any).pdfjsLib);
    script.onerror = () => {
      library = undefined;
      script.remove();
      reject(new ReadableError("Não foi possível preparar o leitor de PDF."));
    };
    document.head.append(script);
  }));
}
/** Desenha as páginas do PDF em JPEG. 0 = capa (a primeira página em tamanho de capa). */
export async function render(asset: DocumentPickerAsset) {
  const lib = await pdfjs();
  lib.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const task = lib.getDocument({
    data: new Uint8Array(await asset.file!.arrayBuffer()),
    cMapUrl: "/pdfjs/cmaps/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
  });
  const document_ = await task.promise;
  return {
    close: () => void task.destroy(),
    page: async (n: number) => {
      const page = await document_.getPage(n || 1);
      const size = page.getViewport({ scale: 1 });
      // largura de leitura com zoom; a capa aparece pequena na lista
      const fit = Math.min((n ? 1400 : 600) / size.width, 2400 / size.height);
      return jpegUnder(async (scale, quality) => {
        const viewport = page.getViewport({ scale: fit * scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        // "print": desenha mesmo com a aba em segundo plano
        await page.render({ canvas, viewport, intent: "print" }).promise;
        return new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(Error())),
            "image/jpeg",
            quality,
          ),
        );
      });
    },
  };
}
