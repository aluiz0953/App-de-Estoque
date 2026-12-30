const { PDFDocument } =
  require("pdf-lib/dist/pdf-lib.min.js") as typeof import("pdf-lib");
self.onmessage = async ({ data }: { data: File }) => {
  try {
    const pdf = await PDFDocument.load(await data.arrayBuffer(), {
      updateMetadata: false,
    });
    self.postMessage(pdf.getPageCount());
  } catch {
    self.postMessage(null);
  }
};
