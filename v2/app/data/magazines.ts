// Revistas guardadas no servidor. Puro: recebe o cliente, testável com fetch simulado.
import { ApiError, type Api } from "./api.ts";
import {
  pronta,
  type Cadastro,
  type Resumo,
  type Revista,
} from "./revistas.ts";

/** Mensagem em português que a tela mostra como está. */
export class ReadableError extends Error {}
export const MAX_PAGE = 1_887_436; // MAX_PAGINA em v2/api/src/rotas/revistas.ts

export const list = (api: Api) => api.get<Resumo[]>("/api/revistas");

/** Junta a lista do servidor ao que está no aparelho. Sem mudança, devolve a mesma lista (nada a gravar). */
export function merge(local: Revista[], server: Resumo[]) {
  const known = new Map(local.filter((r) => r.remota).map((r) => [r.id, r]));
  const remote = server.map((s) => {
    const old = known.get(s.id);
    return old && old.titulo === s.titulo && old.marcaNome === s.marcaNome
      ? old
      : { ...pronta(s, old?.salvas), remota: true };
  });
  const next = [
    ...remote,
    ...local.filter((r) => !r.remota && !server.some((s) => s.id === r.id)),
  ];
  return next.length === local.length && next.every((r) => local.includes(r))
    ? local
    : next;
}

/** Cria, envia a capa (0) e as páginas e finaliza. Se algo falhar, apaga o que ficou pela metade. */
export async function upload(
  api: Api,
  { titulo, marcaId, totalPaginas }: Cadastro,
  page: (n: number) => Promise<Blob>,
  sent: (n: number) => void,
) {
  const { id } = await api.post<{ id: number }>("/api/revistas", {
    titulo: titulo.trim(),
    marcaId,
    totalPaginas,
  });
  try {
    for (let n = 0; n <= totalPaginas; n++) {
      await api.request("PUT", `/api/revistas/${id}/paginas/${n}`, {
        body: await page(n),
        idem: true, // regravar a mesma página é seguro: tenta de novo se a rede falhar
        timeoutMs: 60_000,
      });
      sent(n);
    }
    await api.post(`/api/revistas/${id}/finalizar`, {}, true);
  } catch (e) {
    // ponytail: sem rede o resto fica no servidor como "processando" (não aparece na lista); limpar no cron se acumular
    await remove(api, id).catch(() => {});
    throw e;
  }
}

export async function remove(api: Api, id: number) {
  try {
    await api.request("DELETE", "/api/revistas/" + id);
  } catch (e) {
    if (!(e instanceof ApiError && e.kind === "notfound")) throw e;
  }
}

/** Primeira combinação de tamanho e qualidade em que a imagem cabe no limite do servidor. */
export async function jpegUnder(
  render: (scale: number, quality: number) => Promise<Blob>,
) {
  for (const [scale, quality] of [
    [1, 0.85],
    [1, 0.7],
    [0.8, 0.65],
    [0.6, 0.6],
  ]) {
    const image = await render(scale, quality);
    if (image.size <= MAX_PAGE) return image;
  }
  throw new ReadableError("Uma página ficou grande demais. Reduza o PDF e tente de novo.");
}
