export class Erro extends Error {
  constructor(
    public status: number,
    public codigo: string,
    mensagem: string,
    public detalhes?: unknown,
    public cabecalhos?: Record<string, string>,
  ) {
    super(mensagem);
  }
}

export const naoEncontrado = (m = "Não encontrado") => new Erro(404, "NAO_ENCONTRADO", m);
export const invalido = (m: string, detalhes?: unknown) => new Erro(400, "VALIDACAO", m, detalhes);
export const conflito = (codigo: string, m: string, detalhes?: unknown) => new Erro(409, codigo, m, detalhes);

/** Nome de cada campo nas mensagens, com os termos das telas do app. Campo sem rótulo não compila. */
export const ROTULOS = {
  barcodeEan13: "código de barras EAN-13",
  barcodeUpc: "código de barras UPC",
  clienteId: "cliente",
  dataFim: "data final",
  dataInicio: "data inicial",
  dataValidade: "validade",
  descricao: "descrição",
  detalhe: "detalhe do motivo",
  dias: "período em dias",
  email: "e-mail",
  endereco: "endereço",
  estoqueMaximo: "estoque máximo",
  estoqueMinimo: "estoque mínimo",
  estrategia: "ordem de saída dos lotes",
  fornecedorId: "fornecedor",
  fragrancia: "fragrância",
  fullName: "nome completo",
  limit: "limite de itens",
  linha: "linha",
  linhaId: "linha",
  localizacaoArquivo: "localização",
  logoUrl: "endereço do logotipo",
  marca: "marca",
  marcaId: "marca",
  motivo: "motivo",
  nome: "nome",
  numeroLote: "código do lote",
  observacoes: "observações",
  page: "página",
  precoCustoCentavos: "preço de custo",
  precoVendaCentavos: "preço de venda",
  produtoId: "produto",
  quantidade: "quantidade",
  role: "papel",
  size: "itens por página",
  sku: "SKU",
  status: "situação",
  telefone: "telefone",
  tipo: "tipo",
  tipoProduto: "tipo de produto",
  titulo: "título",
  totalPaginas: "total de páginas",
  username: "usuário",
  usuarioId: "usuário",
} as const;
type Campo = keyof typeof ROTULOS;

// ---- validação manual (sem dependência) ----
export function inteiro(v: unknown, campo: Campo, min = -Infinity, max = Infinity): number {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max)
    throw invalido(`Campo inválido: ${ROTULOS[campo]}`);
  return n;
}
export function texto(v: unknown, campo: Campo, max: number, obrigatorio = true): string | null {
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) {
    if (obrigatorio) throw invalido(`Campo obrigatório: ${ROTULOS[campo]}`);
    return null;
  }
  if (typeof v !== "string") throw invalido(`Campo inválido: ${ROTULOS[campo]}`);
  const t = v.trim();
  if (t.length > max) throw invalido(`Campo muito longo: ${ROTULOS[campo]} (máx. ${max})`);
  return t;
}
export function dataIso(v: unknown, campo: Campo): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw invalido(`Data inválida: ${ROTULOS[campo]} (use AAAA-MM-DD)`);
  const d = new Date(v + "T00:00:00Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw invalido(`Data inválida: ${ROTULOS[campo]}`);
  return v;
}
export function oneOf<T extends string>(v: unknown, lista: readonly T[], campo: Campo): T {
  if (typeof v !== "string" || !lista.includes(v as T)) throw invalido(`Valor inválido: ${ROTULOS[campo]}`);
  return v as T;
}
export const ehObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
