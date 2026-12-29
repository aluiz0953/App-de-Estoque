import { SELF, env } from "cloudflare:test";
import { criarHash } from "../src/lib/cripto";

export const SENHA = "senha-de-teste-123";
let hashRapido: string | undefined; // 1.000 iterações: só para acelerar os testes (o código aceita o que está gravado)
let contador = 0;

const TABELAS = [
  "guarda_batch", "mutacoes_processadas", "audit_logs", "notificacoes", "revista_paginas_dados", "revista_paginas", "revistas",
  "pedido_itens", "pedidos", "clientes", "movimentacoes_estoque", "lotes", "fornecedores", "produtos", "linhas",
  "marcas", "tentativas_login", "sessoes", "usuarios",
];
export async function limparBanco() {
  // num batch só: a auditoria do teste anterior (waitUntil) não consegue gravar no meio da limpeza
  await env.DB.batch([...TABELAS, "sqlite_sequence"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
}

export async function criarUsuario(role: string, opcoes: { ativo?: boolean; username?: string } = {}) {
  hashRapido ??= await criarHash(SENHA, 1000);
  const n = ++contador;
  const username = opcoes.username ?? `${role.toLowerCase()}${n}`;
  const agora = new Date().toISOString();
  const r = await env.DB
    .prepare("INSERT INTO usuarios (username, email, full_name, password_hash, role, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(username, `${username}@exemplo.test`, `Pessoa ${username}`, hashRapido, role, opcoes.ativo === false ? 0 : 1, agora, agora)
    .run();
  return { id: r.meta.last_row_id as number, username };
}

let ipN = 0;
export const novoIp = () => `10.0.${Math.floor(++ipN / 250)}.${ipN % 250}`;

export async function req(token: string | null, metodo: string, caminho: string, corpo?: unknown, cab: Record<string, string> = {}) {
  const headers: Record<string, string> = { "CF-Connecting-IP": "192.0.2.1", ...cab };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  const r = await SELF.fetch(`http://exemplo.test/api${caminho}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const txt = await r.text();
  let json: any = null;
  try { json = txt ? JSON.parse(txt) : null; } catch { json = txt; }
  return { status: r.status, json, headers: r.headers };
}

/** Cria usuário, faz login pelo app e devolve o token. */
export async function tokenDe(role: string) {
  const u = await criarUsuario(role);
  const r = await req(null, "POST", "/auth/login", { username: u.username, password: SENHA }, { "X-Client": "app", "CF-Connecting-IP": novoIp() });
  if (r.status !== 200) throw new Error(`login falhou: ${JSON.stringify(r.json)}`);
  return { token: r.json.token as string, ...u };
}

export async function criarProduto(opcoes: { minimo?: number; venda?: number; custo?: number; sku?: string } = {}) {
  const agora = new Date().toISOString();
  const m = await env.DB.prepare("INSERT INTO marcas (nome, is_active, created_at, updated_at) VALUES (?,1,?,?)").bind(`Marca ${++contador}`, agora, agora).run();
  const l = await env.DB.prepare("INSERT INTO linhas (marca_id, nome, is_active, created_at, updated_at) VALUES (?,?,1,?,?)").bind(m.meta.last_row_id, "Linha", agora, agora).run();
  const p = await env.DB
    .prepare("INSERT INTO produtos (linha_id, sku, nome, preco_custo_centavos, preco_venda_centavos, estoque_minimo, is_active, created_at, updated_at) VALUES (?,?,?,?,?,?,1,?,?)")
    .bind(l.meta.last_row_id, opcoes.sku ?? `SKU-${++contador}`, `Produto ${contador}`, opcoes.custo ?? 2500, opcoes.venda ?? 6000, opcoes.minimo ?? 0, agora, agora)
    .run();
  return p.meta.last_row_id as number;
}

/** Insere lote direto no banco (controla criado_em e validade). */
export async function criarLote(produtoId: number, q: { quantidade: number; validade: string; criadoEm?: string; status?: string; custo?: number }, usuarioId: number) {
  const criado = q.criadoEm ?? new Date().toISOString();
  const r = await env.DB
    .prepare("INSERT INTO lotes (produto_id, numero_lote, quantidade, data_validade, preco_custo_lote_centavos, status, criado_por, criado_em, atualizado_em) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(produtoId, `L${++contador}`, q.quantidade, q.validade, q.custo ?? 2500, q.status ?? "ATIVO", usuarioId, criado, criado)
    .run();
  return r.meta.last_row_id as number;
}

export const qtds = async (produtoId: number) =>
  (await env.DB.prepare("SELECT id, quantidade, status FROM lotes WHERE produto_id = ? ORDER BY id").bind(produtoId).all<{ id: number; quantidade: number; status: string }>()).results;
export const contar = async (tabela: string) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).first<{ n: number }>())!.n;
