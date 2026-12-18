import type { DocumentPickerAsset } from "expo-document-picker";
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
