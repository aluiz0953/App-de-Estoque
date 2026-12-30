import { brands, type Role } from "./fixtures.ts";

export type Resumo = {
  id: number;
  titulo: string;
  marcaId: number;
  marcaNome: string;
  totalPaginas: number;
  createdAt: string;
};
export type Revista = Resumo & {
  oficial?: boolean;
  /** Guardada no servidor, com as imagens das páginas. */
  remota?: boolean;
  status: "PROCESSANDO" | "PRONTA";
  salvas: number[];
};
export type Cadastro = Pick<Resumo, "titulo" | "marcaId" | "totalPaginas">;
/** Como o leitor de tela apresenta uma página (0 = capa). */
export const descricao = (
  r: Pick<Resumo, "titulo" | "totalPaginas">,
  n: number,
) => r.titulo + ", " + (n ? `página ${n} de ${r.totalPaginas}` : "capa");
export const imagem = (id: number, n = 0) =>
  "/revistas/" + id + (n ? "/paginas/" + n : "/capa");

// GET /revistas e POST /finalizar devolvem apenas resumos de revistas prontas.
export function pronta(r: Resumo, salvas: number[] = []): Revista {
  return { ...r, status: "PRONTA", salvas };
}
export function criar(
  { titulo, marcaId, totalPaginas }: Cadastro,
  role: Role,
  at = Date.now(),
): Revista {
  exigirGestao(role);
  const marcaNome = brands[marcaId - 1];
  if (!marcaNome || !titulo.trim() || titulo.trim().length > 150)
    throw Error("Confira a marca e o título.");
  if (!Number.isInteger(totalPaginas) || totalPaginas < 1 || totalPaginas > 200)
    throw Error("Escolha um PDF com 1 a 200 páginas.");
  return {
    id: at,
    titulo: titulo.trim(),
    marcaId,
    marcaNome,
    totalPaginas,
    createdAt: new Date(at).toISOString(),
    status: "PROCESSANDO",
    salvas: [],
  };
}
function exigirGestao(role: Role) {
  if (role !== "ADMIN" && role !== "MANAGER") throw Error("Somente leitura.");
}
export function excluir(lista: Revista[], id: number, role: Role) {
  exigirGestao(role);
  return lista.filter((r) => r.id !== id);
}
// A simulação guarda os números enviados, inclusive 0 para a capa.
export function enviar(r: Revista, n: number, role: Role): Revista {
  exigirGestao(role);
  if (
    r.status !== "PROCESSANDO" ||
    !Number.isInteger(n) ||
    n < 0 ||
    n > r.totalPaginas
  )
    throw Error("Página inválida.");
  return r.salvas.includes(n) ? r : { ...r, salvas: [...r.salvas, n] };
}
export function finalizar(r: Revista, role: Role) {
  exigirGestao(role);
  if (r.salvas.length !== r.totalPaginas + 1) throw Error("Faltam páginas.");
  return pronta(r, r.salvas);
}
export function disponivel(r: Revista, n: number, offline: boolean) {
  return (
    r.status === "PRONTA" &&
    Number.isInteger(n) &&
    n >= 1 &&
    n <= r.totalPaginas &&
    (!offline || r.salvas.includes(n))
  );
}
function edicao(
  id: number,
  marcaId: number,
  titulo: string,
  totalPaginas: number,
): Revista {
  return {
    ...pronta({
      id,
      marcaId,
      marcaNome: brands[marcaId - 1],
      titulo,
      totalPaginas,
      createdAt: "2026-12-01T12:00:00Z",
    }),
    oficial: true,
  };
}
export const revistas = [
  edicao(1001, 2, "Ciclo 17/2026", 176),
  edicao(1002, 3, "Episódio 17/2026 · Promos do Ano", 68),
];
export const processamento = criar(
  { marcaId: 2, titulo: "Guia de presentes", totalPaginas: 56 },
  "ADMIN",
  4,
);

export function endereco(id: number, n: number, web: boolean, base?: string) {
  const path = imagem(id, n);
  if (web) return path + ".jpg";
  return base ? base.replace(/\/+$/, "") + path : undefined;
}
export function vizinhas(page: number, total: number) {
  return [page - 1, page + 1].filter((n) => n >= 1 && n <= total);
}
