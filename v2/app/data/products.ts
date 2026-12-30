// Novo produto, margem e marcas. Puro: recebe o cliente do servidor, testável com fetch simulado.
import { ApiError, type Api } from "./api.ts";
import { brands, type Product } from "./fixtures.ts";

/** Margem em %, pela mesma conta de margemBps no servidor. null = sem custo ou sem preço. */
export function marginPct(cost: number, price: number, costUnknown = false) {
  const c = Math.round(cost * 100),
    v = Math.round(price * 100);
  if (costUnknown || c <= 0 || v <= 0) return null;
  const q = Math.floor((2 * Math.abs(v - c) * 10000 + v) / (2 * v));
  return (v < c ? -q : q) / 100;
}
/** "R$ 1.234,56" → 123456. null = não é um valor. */
export function toCents(text: string) {
  let t = text.replace(/R\$|\s/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null;
}
/** As três marcas de sempre e, depois, as novas que aparecem nos produtos. */
export function brandNames(products: Pick<Product, "brand" | "archived">[]) {
  const fixed: string[] = [...brands];
  const extra = new Set(
    products
      .filter((p) => !p.archived && !fixed.includes(p.brand))
      .map((p) => p.brand),
  );
  return [...fixed, ...[...extra].sort((a, b) => a.localeCompare(b, "pt-BR"))];
}

export type ProductForm = Record<
  | "brand"
  | "line"
  | "sku"
  | "name"
  | "type"
  | "fragrance"
  | "cost"
  | "price"
  | "min",
  string
>;
export function productProblem(f: ProductForm) {
  if (!f.brand.trim()) return "Informe a marca.";
  if (!f.line.trim()) return "Informe a linha.";
  if (!f.sku.trim()) return "Informe o SKU.";
  if (!f.name.trim()) return "Informe o nome do produto.";
  if (f.cost.trim() && toCents(f.cost) === null)
    return "Confira o custo. Exemplo: 12,50.";
  if (!toCents(f.price)) return "Confira o preço de venda. Exemplo: 29,90.";
  if (!/^\d{0,6}$/.test(f.min.trim()))
    return "O estoque mínimo precisa ser um número inteiro.";
  return "";
}
const same = (a: string, b: string) =>
  a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");
type Named = { id: number; nome: string };
/** Marca e linha são achadas pelo nome antes de criar: repetir o envio não duplica nada. */
export async function createProduct(api: Api, f: ProductForm) {
  const brand =
    (await api.get<Named[]>("/api/marcas")).find((m) =>
      same(m.nome, f.brand),
    ) ?? (await api.post<Named>("/api/marcas", { nome: f.brand.trim() }));
  const line =
    (await api.get<Named[]>("/api/linhas", { marcaId: brand.id })).find((l) =>
      same(l.nome, f.line),
    ) ??
    (await api.post<Named>("/api/linhas", {
      nome: f.line.trim(),
      marcaId: brand.id,
    }));
  const body = {
    sku: f.sku.trim(),
    nome: f.name.trim(),
    tipoProduto: f.type.trim(),
    fragrancia: f.fragrance.trim(),
    precoCustoCentavos: toCents(f.cost) ?? 0, // 0 = custo a informar
    precoVendaCentavos: toCents(f.price)!,
    estoqueMinimo: Number(f.min.trim()),
    linha: { id: line.id },
  };
  try {
    await api.post("/api/produtos", body);
  } catch (e) {
    if (!(e instanceof ApiError && e.code === "SKU_DUPLICADO")) throw e;
    // resposta perdida num envio anterior: se o que está lá é este mesmo produto, está feito
    const p = await api.get<any>(
      "/api/produtos/sku/" + encodeURIComponent(body.sku),
    );
    if (
      !same(p.nome, body.nome) ||
      p.linha.id !== line.id ||
      p.precoCustoCentavos !== body.precoCustoCentavos ||
      p.precoVendaCentavos !== body.precoVendaCentavos
    )
      throw e;
  }
  return body.sku;
}
