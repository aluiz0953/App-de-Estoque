import type { DocumentPickerAsset } from "expo-document-picker";
export async function pages(asset: DocumentPickerAsset) {
  const { File } = await import("expo-file-system");
  const file = new File(asset.uri);
  if (!file.size || file.size > 2 * 1024 * 1024) throw new RangeError();
  const bytes = await file.bytes();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const { PDFDocument, ParseSpeeds } =
    require("pdf-lib/dist/pdf-lib.min.js") as typeof import("pdf-lib");
  return (
    await PDFDocument.load(bytes, {
      updateMetadata: false,
      parseSpeed: ParseSpeeds.Slow,
    })
  ).getPageCount();
}

/** Só o app web desenha as páginas (pdf.web.ts). */
export async function render(
  _asset: DocumentPickerAsset,
): Promise<{ close(): void; page(n: number): Promise<Blob> }> {
  throw Error("Adicione a revista pelo site.");
}
