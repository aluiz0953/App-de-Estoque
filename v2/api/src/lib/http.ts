import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { sha256Hex } from "./cripto";
import { Erro, ehObjeto, invalido } from "./erros";
import type { Idem, Resultado } from "../servicos/idem";
import type { Ctx } from "../tipos";

export type C = Context<Ctx>;

/** Lê o corpo JSON (ou, na transição, a query string) e devolve também o texto cru para o hash da idempotência. */
export async function lerCorpo(c: C): Promise<{ raw: string; dados: Record<string, unknown> }> {
  const raw = await c.req.text();
  if (raw.trim() === "") {
    const q = c.req.query();
    return { raw: JSON.stringify(q), dados: q };
  }
  let dados: unknown;
  try {
    dados = JSON.parse(raw);
  } catch {
    throw invalido("JSON inválido");
  }
  if (!ehObjeto(dados)) throw invalido("Corpo inválido");
  return { raw, dados };
}

export async function idemDe(c: C, raw: string): Promise<Idem | undefined> {
  const chave = c.req.header("Idempotency-Key");
  if (!chave) return undefined;
  if (chave.length > 100) throw invalido("Idempotency-Key muito longa");
  const url = new URL(c.req.url);
  return {
    id: chave,
    usuarioId: c.get("sessao").usuarioId,
    metodo: c.req.method,
    caminho: url.pathname,
    hash: await sha256Hex(`${c.req.method} ${url.pathname}\n${raw}`),
  };
}

export function responder(c: C, r: Resultado) {
  if (r.replayed) c.header("Idempotency-Replayed", "true");
  return c.json(r.body as never, r.status as ContentfulStatusCode);
}

export function id(c: C, nome = "id"): number {
  const n = Number(c.req.param(nome));
  if (!Number.isInteger(n) || n < 1) throw new Erro(404, "NAO_ENCONTRADO", "Não encontrado");
  return n;
}

/** Traduz violação de UNIQUE do SQLite em 409 amigável. */
export function mapaUnico(e: unknown, mapa: Record<string, [string, string]>): never {
  const t = `${(e as Error)?.message ?? ""} ${((e as Error)?.cause as Error)?.message ?? ""}`;
  for (const [campo, [codigo, msg]] of Object.entries(mapa)) if (t.includes(campo)) throw new Erro(409, codigo, msg);
  throw e;
}
