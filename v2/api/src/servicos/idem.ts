// Idempotência (spec seção 5.2). A linha de mutacoes_processadas entra no MESMO db.batch dos efeitos
// (atômico); respostas 404/409 de regra de negócio, que não gravam nada, são registradas depois.
import { Erro } from "../lib/erros";
import { agoraIso } from "../lib/tempo";
import { carregarLote } from "./estoque";
import { carregarPedido } from "./pedidos";

export interface Idem {
  id: string;
  usuarioId: number;
  metodo: string;
  caminho: string;
  hash: string;
}
export interface Resultado {
  status: number;
  body: unknown;
  replayed?: boolean;
  idemGravada?: boolean;
}

export type Resposta = { json: unknown } | { recurso: "lote" | "pedido"; id?: number };

/** Statement que grava a mutação. Para recurso recém-criado sem id conhecido usa MAX(id): o batch é serial no D1. */
export function stmtIdem(db: D1Database, idem: Idem, status: number, resp: Resposta): D1PreparedStatement {
  let expr = "?";
  const params: unknown[] = [];
  if ("json" in resp) params.push(JSON.stringify(resp.json));
  else if (resp.id !== undefined) params.push(JSON.stringify({ recurso: resp.recurso, id: resp.id }));
  else expr = `json_object('recurso','${resp.recurso}','id',(SELECT MAX(id) FROM ${resp.recurso === "lote" ? "lotes" : "pedidos"}))`;
  return db
    .prepare(
      `INSERT INTO mutacoes_processadas (id, usuario_id, metodo, caminho, hash_corpo, http_status, resposta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ${expr}, ?)`,
    )
    .bind(idem.id, idem.usuarioId, idem.metodo, idem.caminho, idem.hash, status, ...params, agoraIso());
}

interface Linha {
  usuario_id: number;
  hash_corpo: string;
  http_status: number;
  resposta: string;
}
const buscar = (db: D1Database, id: string) =>
  db.prepare("SELECT usuario_id, hash_corpo, http_status, resposta FROM mutacoes_processadas WHERE id = ?").bind(id).first<Linha>();

async function repetir(db: D1Database, idem: Idem, ex: Linha): Promise<Resultado> {
  if (ex.hash_corpo !== idem.hash || ex.usuario_id !== idem.usuarioId)
    throw new Erro(422, "IDEMPOTENCY_KEY_REUTILIZADA", "Esta operação já foi enviada com outros dados.");
  const salvo = JSON.parse(ex.resposta) as { recurso?: string; id?: number };
  let body: unknown = salvo;
  if (salvo?.recurso === "lote") body = await carregarLote(db, salvo.id!);
  else if (salvo?.recurso === "pedido") body = await carregarPedido(db, salvo.id!);
  return { status: ex.http_status, body, replayed: true, idemGravada: true };
}

const ehChaveDuplicada = (e: unknown) => {
  const t = `${(e as Error)?.message ?? ""} ${((e as Error)?.cause as Error)?.message ?? ""}`;
  return t.includes("mutacoes_processadas");
};

/** Executa `fn` com proteção de idempotência. Sem `idem` apenas executa. Erros de regra 404/409 viram resultado gravado. */
export async function comIdem(db: D1Database, idem: Idem | undefined, fn: () => Promise<Resultado>): Promise<Resultado> {
  if (!idem) return semIdem(fn);
  const ex = await buscar(db, idem.id);
  if (ex) return repetir(db, idem, ex);
  try {
    const r = await semIdem(fn);
    if (!r.idemGravada && (r.status < 300 || r.status === 404 || r.status === 409)) {
      await stmtIdem(db, idem, r.status, { json: r.body }).run().catch(() => undefined); // corrida: outra gravou antes
    }
    return r;
  } catch (e) {
    if (ehChaveDuplicada(e)) {
      const ja = await buscar(db, idem.id);
      if (ja) return repetir(db, idem, ja);
    }
    throw e;
  }
}

async function semIdem(fn: () => Promise<Resultado>): Promise<Resultado> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Erro && (e.status === 404 || e.status === 409))
      return { status: e.status, body: { message: e.message, codigo: e.codigo, detalhes: e.detalhes } };
    throw e;
  }
}
