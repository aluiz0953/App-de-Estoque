// Sincronização com o servidor. Puro (sem React/Expo): recebe o cliente HTTP e o Store e devolve resultados.
//   push(): envia a fila local, em ordem, idempotente (chave estável por evento) → Outcome
//   applyOutcome(): tira da fila o que foi aceito, marca "atenção" no que o servidor recusou
//   pull(): baixa catálogo, lotes, pedidos e movimentações → Pulled
//   applyPull(): reconcilia por SKU (o servidor manda) sem perder o que ainda está na fila
import { ApiError, type Api } from "./api.ts";
import type { Movement, Order, Product, Receipt, Role } from "./fixtures.ts";
import { change, NO_EXPIRY, type Event, type Store } from "./inventory.ts";
import type { Table } from "./storage.ts";

export const MAX_BATCH = 20; // limite de /api/sync/mutacoes
const cents = (n: number) => Math.round(n * 100);
const SKU_MAX = 50; // o servidor corta SKU em 50 caracteres

export const eventKey = (e: Event) =>
  `${e.at}-${e.action.type}-${e.sku}`.slice(0, 80);
export const pendingOf = (queue: Event[]) => queue.filter((e) => !e.attention);
export const attentionOf = (queue: Event[]) => queue.filter((e) => e.attention);
export const receiptOf = ({ action: a, sku }: Event): Receipt[] =>
  a.type === "romaneio"
    ? a.items
    : a.type === "entrada"
      ? [{ sku, lot: a.lot }]
      : [];

// ---------------------------------------------------------------- mapeamentos
export const reasonOut: Record<string, string> = {
  Venda: "VENDA",
  Avaria: "DANIFICADO",
  Vencido: "VENCIDO",
  "Uso interno": "OUTRO",
  Brinde: "OUTRO",
  Ajuste: "CORRECAO_CONTAGEM",
};
export const reasonIn: Record<string, string> = {
  COMPRA_RECEBIDA: "Romaneio",
  ESTOQUE_INICIAL: "Estoque inicial",
  DEVOLUCAO: "Devolução",
  VENDA: "Venda",
  DANIFICADO: "Avaria",
  VENCIDO: "Vencido",
  PERDA: "Perda",
  CORRECAO_CONTAGEM: "Ajuste",
  OUTRO: "Outro",
};
const statuses: Record<string, Order["status"]> = {
  PENDENTE: "Pendente",
  CONFIRMADO: "Confirmado",
  ENVIADO: "Enviado",
  ENTREGUE: "Entregue",
  CANCELADO: "Cancelado",
};
export const statusIn = (s: string) => statuses[s] ?? "Confirmado";

/** Mensagem curta em português para o que o servidor recusou. */
export function human(
  code: string | undefined,
  message: string | undefined,
  available?: number,
) {
  if (code === "ESTOQUE_INSUFICIENTE")
    return (
      "Estoque insuficiente no servidor" +
      (available !== undefined ? ` (saldo ${available} un.)` : "") +
      "."
    );
  if (code === "TRANSICAO_INVALIDA")
    return message ?? "O pedido já foi encerrado.";
  return message || "O servidor recusou esta alteração.";
}
const humanErr = (e: ApiError) =>
  human(
    e.code,
    e.message,
    (e.detail as any)?.detalhes?.disponivel ?? (e.detail as any)?.disponivel,
  );

// ---------------------------------------------------------------- push
export type Outcome = {
  done: string[];
  attention: Record<string, string>;
  /** entrada recusada só em parte: posições das linhas que o servidor recusou */
  refused: Record<string, number[]>;
  /** id local do pedido (instante) → id no servidor */
  orders: Record<number, number>;
  /** sku → id no servidor, descobertos durante o envio */
  sids: Record<string, number>;
  stop?: "offline" | "retry" | "unauthorized";
};

class Skip extends Error {}
type Mutation = {
  id: string;
  tipo: "ENTRADA" | "SAIDA";
  payload: Record<string, unknown>;
  ocorridoEm: string;
};
const isStock = (e: Event) =>
  ["romaneio", "entrada", "retirar"].includes(e.action.type);

export async function push(api: Api, store: Store): Promise<Outcome> {
  const out: Outcome = {
    done: [],
    attention: {},
    refused: {},
    orders: {},
    sids: {},
  };
  const sidOf = new Map<string, number>();
  for (const p of store.products) if (p.sid) sidOf.set(p.sku, p.sid);
  const orderSid = new Map<number, number>();
  for (const o of store.orders) if (o.sid) orderSid.set(o.id, o.sid);
  const clients = new Map<string, number>();

  async function product(sku: string) {
    let id = sidOf.get(sku);
    if (id) return id;
    try {
      const p = await api.get<{ id: number }>(
        "/api/produtos/sku/" + encodeURIComponent(sku),
      );
      id = p.id;
    } catch (e) {
      if (e instanceof ApiError && e.kind === "notfound")
        throw new Skip("Este produto não existe no servidor.");
      throw e;
    }
    sidOf.set(sku, id);
    out.sids[sku] = id;
    return id;
  }
  async function client(name: string) {
    const nome = name.trim();
    const k = nome.toLowerCase();
    let id = clients.get(k);
    if (id) return id;
    const list = await api.get<{ id: number; nome: string }[]>(
      "/api/clientes",
      { search: nome },
    );
    id = list.find((c) => c.nome.trim().toLowerCase() === k)?.id;
    if (!id)
      id = (await api.post<{ id: number }>("/api/clientes", { nome })).id;
    clients.set(k, id);
    return id;
  }
  /** Decide o destino do erro: parar e tentar depois, ou devolver o motivo da recusa. */
  function refusal(e: unknown) {
    if (e instanceof Skip) return e.message;
    if (!(e instanceof ApiError))
      out.stop = "retry"; // erro inesperado: nunca descarta
    else if (e.kind === "unauthorized") out.stop = "unauthorized";
    else if (e.transient)
      out.stop =
        e.kind === "network" || e.kind === "timeout" ? "offline" : "retry";
    else
      return e.kind === "forbidden"
        ? "Seu perfil não permite esta ação."
        : humanErr(e);
  }
  /** Recusado: marca "atenção" sem perder o dado. */
  function fail(key: string, e: unknown) {
    const text = refusal(e);
    if (text) out.attention[key] = text;
  }

  async function stock(run: Event[]) {
    const mutations: Mutation[] = [];
    const mine = new Map<string, Mutation[]>();
    for (const e of run) {
      const key = eventKey(e);
      const a = e.action;
      try {
        const rows: any[] =
          a.type === "retirar"
            ? [{ sku: e.sku, qty: a.qty, reason: a.reason }]
            : receiptOf(e);
        const ms: Mutation[] = [];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const produtoId = await product(r.sku);
          ms.push({
            id: `${key}#${i}`,
            tipo: a.type === "retirar" ? "SAIDA" : "ENTRADA",
            ocorridoEm: new Date(e.at).toISOString(),
            payload:
              a.type === "retirar"
                ? {
                    produtoId,
                    quantidade: r.qty,
                    motivo: reasonOut[r.reason] ?? "OUTRO",
                    // o servidor só tem "OUTRO" para estes: o nome escolhido vai junto
                    ...(reasonOut[r.reason] === "OUTRO" && {
                      detalhe: r.reason,
                    }),
                  }
                : {
                    produtoId,
                    numeroLote: r.lot.code,
                    quantidade: r.lot.qty,
                    precoCustoCentavos: cents(r.lot.cost),
                    dataValidade: r.lot.expiry,
                    motivo: "COMPRA_RECEBIDA",
                  },
          });
        }
        mine.set(key, ms);
        mutations.push(...ms);
      } catch (err) {
        fail(key, err);
        if (out.stop) return;
      }
    }
    const result = new Map<string, any>();
    async function send(chunk: Mutation[]) {
      try {
        const res = await api.post<{ resultados: any[] }>(
          "/api/sync/mutacoes",
          { mutacoes: chunk },
          // a própria chamada é idempotente por mutação; o lote não precisa de chave
        );
        for (const r of res.resultados) result.set(r.id, r);
      } catch (err) {
        const mensagem = refusal(err);
        if (mensagem)
          for (const m of chunk)
            result.set(m.id, { estado: "CONFLITO", mensagem });
        return;
      }
      // A 2.1.0 pode ter enviado esta retirada sem `detalhe` e perdido a resposta: repete o corpo que ela mandou.
      const old = chunk.filter(
        (m) =>
          m.payload.detalhe &&
          result.get(m.id)?.codigo === "IDEMPOTENCY_KEY_REUTILIZADA",
      );
      if (!old.length) return;
      for (const m of old) {
        delete m.payload.detalhe;
        result.delete(m.id);
      }
      await send(old);
    }
    for (let i = 0; i < mutations.length && !out.stop; i += MAX_BATCH)
      await send(mutations.slice(i, i + MAX_BATCH));
    for (const e of run) {
      const key = eventKey(e);
      const ms = mine.get(key);
      if (!ms || out.attention[key]) continue;
      const rs = ms.map((m) => result.get(m.id));
      if (rs.some((r) => !r)) break; // não chegou ao servidor: mantém esta e as seguintes, em ordem
      if (rs.some((r) => r.estado === "ERRO_TRANSITORIO")) {
        out.stop ??= "retry";
        break;
      }
      const bad = rs.flatMap((r, i) => (r.estado === "CONFLITO" ? [i] : []));
      if (!bad.length) {
        out.done.push(key);
        continue;
      }
      out.attention[key] = [
        ...new Set(bad.map((i) => human(rs[i].codigo, rs[i].mensagem))),
      ].join(" ");
      if (bad.length < rs.length) out.refused[key] = bad;
    }
  }

  async function other(e: Event) {
    const key = eventKey(e);
    const a = e.action;
    try {
      switch (a.type) {
        case "novo":
        case "pedido": {
          const rows =
            a.type === "pedido" ? [{ sku: e.sku, qty: a.qty }] : a.items;
          const clienteId = await client(a.customer);
          const itens = [];
          for (const r of rows)
            itens.push({ produtoId: await product(r.sku), quantidade: r.qty });
          const res = await api.post<{ id: number }>(
            "/api/pedidos",
            { clienteId, itens },
            "ped-" + key,
          );
          out.orders[e.at] = res.id;
          orderSid.set(e.at, res.id);
          break;
        }
        case "confirmar":
        case "cancelar": {
          const sid = orderSid.get(a.id);
          if (!sid) throw new Skip("O pedido ainda não chegou ao servidor.");
          if (a.type === "confirmar")
            await api.put(
              `/api/pedidos/${sid}/confirmar`,
              undefined,
              "conf-" + key,
            );
          else
            try {
              await api.put(`/api/pedidos/${sid}/cancelar`);
            } catch (err) {
              // resposta perdida num envio anterior: se já está cancelado no servidor, está feito
              if (!(
                err instanceof ApiError && err.code === "TRANSICAO_INVALIDA"
              ))
                throw err;
              const atual = await api.get<{ status: string }>(
                `/api/pedidos/${sid}`,
              );
              if (atual.status !== "CANCELADO") throw err;
            }
          break;
        }
        case "editar":
          await api.put(`/api/produtos/${await product(e.sku)}`, {
            precoVendaCentavos: cents(a.price),
            estoqueMinimo: a.min,
          });
          break;
        case "arquivar":
          await api.put(`/api/produtos/${await product(e.sku)}/archive`);
          break;
      }
      out.done.push(key);
    } catch (err) {
      fail(key, err);
    }
  }

  const todo = pendingOf(store.queue);
  for (let i = 0; i < todo.length && !out.stop;) {
    if (isStock(todo[i])) {
      let j = i;
      while (j < todo.length && isStock(todo[j])) j++;
      await stock(todo.slice(i, j));
      // ordem: se algum evento do trecho ficou sem resposta, não passa para os seguintes
      if (
        todo
          .slice(i, j)
          .some(
            (e) =>
              !out.done.includes(eventKey(e)) && !out.attention[eventKey(e)],
          )
      )
        break;
      i = j;
    } else {
      await other(todo[i]);
      if (
        !out.done.includes(eventKey(todo[i])) &&
        !out.attention[eventKey(todo[i])]
      )
        break;
      i++;
    }
  }
  return out;
}

export function applyOutcome(store: Store, o: Outcome): Store {
  const queue = store.queue.flatMap((e) => {
    const k = eventKey(e);
    if (o.done.includes(k)) return [];
    if (!o.attention[k] || e.attention) return [e];
    // as linhas aceitas já estão no estoque: lançá-las de novo duplicaria
    const lines = o.refused[k],
      { action: a } = e;
    const action =
      lines && a.type === "romaneio"
        ? { ...a, items: lines.map((i) => a.items[i]) }
        : a;
    return [{ ...e, action, attention: o.attention[k] }];
  });
  const hasOrders = Object.keys(o.orders).length > 0;
  const hasSids = Object.keys(o.sids).length > 0;
  return {
    ...store,
    queue,
    orders: hasOrders
      ? store.orders.map((x) =>
          o.orders[x.id] && !x.sid ? { ...x, sid: o.orders[x.id] } : x,
        )
      : store.orders,
    products: hasSids
      ? store.products.map((p) =>
          o.sids[p.sku] && !p.sid ? { ...p, sid: o.sids[p.sku] } : p,
        )
      : store.products,
  };
}

/** Movimento que o aparelho registrou na hora por este lançamento (só das linhas que ainda estão nele). */
export const ownMovement = (m: Movement, { at, action: a }: Event) =>
  !isServerMovement(m) &&
  m.at === at &&
  (a.type !== "romaneio" ||
    a.items.some((i) => i.sku === m.sku && m.lots.includes(i.lot.code)));

/** Tabelas que discardAttention/correct encolhem: grave com este `reset`. */
export const REWRITTEN: Table[] = ["orders", "movements"];
/** Descarta da fila um recusado, ou todos (ação explícita de quem usa o app). O saldo certo vem do próximo pull. */
export function discardAttention(store: Store, key?: string): Store {
  const gone = attentionOf(store.queue).filter(
    (e) => !key || eventKey(e) === key,
  );
  return {
    ...store,
    queue: store.queue.filter((e) => !gone.includes(e)),
    movements: store.movements.filter(
      (m) => !gone.some((e) => ownMovement(m, e)),
    ),
    orders: store.orders.filter(
      (o) =>
        o.sid ||
        !gone.some(
          (e) => ["novo", "pedido"].includes(e.action.type) && e.at === o.id,
        ),
    ),
  };
}
/** Troca o recusado pelo corrigido de uma vez: se o novo não passa, o recusado continua na fila. */
export function correct(store: Store, key: string, event: Event, role: Role) {
  if (!attentionOf(store.queue).some((e) => eventKey(e) === key))
    throw Error("Este lançamento já foi corrigido ou descartado.");
  return change(discardAttention(store, key), event, role);
}
/** Tela que corrige este lançamento, já preenchida. undefined = não há o que corrigir, só descartar. */
export function correction(e: Event) {
  const { action: a, sku } = e,
    corrigir = eventKey(e);
  switch (a.type) {
    case "retirar":
      return {
        pathname: "/retirar",
        params: {
          corrigir,
          sku,
          motivo: a.reason,
          quantidade: String(a.qty),
        },
      } as const;
    case "romaneio":
    case "entrada":
      return { pathname: "/entrada", params: { corrigir } } as const;
    case "novo":
      return { pathname: "/novo-pedido", params: { corrigir } } as const;
  }
}

// ---------------------------------------------------------------- pull
export type Pulled = {
  products: any[];
  lots: Record<number, any[]>;
  orders: any[] | null; // null = sem permissão para ler
  movements: any[] | null;
};

const optional = async <T>(f: () => Promise<T>): Promise<T | null> => {
  try {
    return await f();
  } catch (e) {
    if (e instanceof ApiError && e.kind === "forbidden") return null;
    throw e;
  }
};

export async function pull(
  api: Api,
  known: Set<string> = new Set(),
): Promise<Pulled> {
  const [products, stock] = await Promise.all([
    api.get<any[]>("/api/produtos", { incluirInativos: true }),
    api.get<any[]>("/api/estoque/lotes"),
  ]);
  const lots: Record<number, any[]> = {};
  for (const l of stock) (lots[l.produtoId] ??= []).push(l);
  const orders = await optional(async () => {
    const all: any[] = [];
    for (let page = 0; page < 5; page++) {
      const r = await api.get<{ content: any[]; last: boolean }>(
        "/api/pedidos",
        { size: 100, page },
      );
      all.push(...r.content);
      if (r.last) break;
    }
    return all;
  });
  const movements = await optional(async () => {
    const all: any[] = [];
    for (let page = 0; page < 3; page++) {
      const r = await api.get<{ content: any[]; last: boolean }>(
        "/api/estoque/movimentacoes/historico",
        { size: 100, page },
      );
      all.push(...r.content);
      if (r.last || r.content.some((m) => known.has("s" + m.id))) break;
    }
    return all;
  });
  return { products, lots, orders, movements };
}

const shapeOf = (sku: string) =>
  [...sku].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 7, 0);
const same = (a: Product, b: Product) =>
  a.name === b.name &&
  a.brand === b.brand &&
  a.line === b.line &&
  a.kind === b.kind &&
  a.cost === b.cost &&
  a.price === b.price &&
  a.min === b.min &&
  a.sid === b.sid &&
  !!a.archived === !!b.archived &&
  !!a.costUnknown === !!b.costUnknown &&
  !!a.placeholderPrice === !!b.placeholderPrice &&
  JSON.stringify(a.lots) === JSON.stringify(b.lots);

export function mapProduct(sp: any, lots: any[] = [], ex?: Product): Product {
  const tipo: string | null = sp.tipoProduto;
  const kind =
    ex && (tipo ? ex.kind.startsWith(tipo) : true) // o servidor não guarda o volume: preserva o da semente
      ? ex.kind
      : [tipo, sp.fragrancia].filter(Boolean).join(" · ") || sp.linha.nome;
  const p: Product = {
    sku: sp.sku,
    name: sp.nome,
    brand: sp.linha.marca.nome,
    line: sp.linha.nome,
    kind,
    cost: sp.precoCustoCentavos / 100,
    price: sp.precoVendaCentavos / 100,
    min: sp.estoqueMinimo ?? 0,
    shape: ex?.shape ?? shapeOf(sp.sku),
    lots: lots.map((l) => ({
      code: l.numeroLote,
      expiry: l.dataValidade ?? NO_EXPIRY,
      qty: l.quantidade,
      cost: (l.precoCustoLoteCentavos ?? 0) / 100,
    })),
    sid: sp.id,
  };
  if (!sp.active) p.archived = true;
  if (sp.precoCustoCentavos === 0) p.costUnknown = true;
  if (ex?.placeholderPrice) p.placeholderPrice = true;
  return ex && same(ex, p) ? ex : p;
}

export const isServerMovement = (m: Movement) => !!m.id && /^s\d+$/.test(m.id);

export function mapMovement(m: any): Movement {
  const qty = m.tipo === "SAIDA" ? -m.quantidade : m.quantidade;
  return {
    id: "s" + m.id,
    sku: m.produto.sku,
    qty,
    reason: m.detalhe || (reasonIn[m.motivo] ?? m.motivo),
    at: Date.parse(m.ocorridoEm ?? m.dataMovimentacao),
    by: m.usuario?.fullName || m.usuario?.username || "Servidor",
    lots: [],
  };
}
export function mapOrder(o: any): Order {
  return {
    id: o.id,
    sid: o.id,
    customer: o.cliente.nome,
    status: statusIn(o.status),
    items: o.itens.map((i: any) => ({
      sku: i.produto.sku,
      qty: i.quantidade,
      price: i.precoUnitarioCentavos / 100,
    })),
  };
}

export const findOrder = (orders: Order[], id: number) =>
  orders.find((o) => o.id === id || o.ref === id);

/** Reconcilia por SKU (servidor manda). Devolve null se nada mudou. Só use com a fila de pendentes vazia. */
export function applyPull(
  store: Store,
  pulled: Pulled,
): { store: Store; reset: Table[] } | null {
  const index = new Map<string, number>();
  store.products.forEach((p, i) => index.set(p.sku.slice(0, SKU_MAX), i));
  const products = store.products.slice();
  let changed = false;
  for (const sp of pulled.products) {
    const i = index.get(sp.sku);
    const next = mapProduct(
      sp,
      pulled.lots[sp.id],
      i === undefined ? undefined : products[i],
    );
    if (i === undefined) {
      index.set(sp.sku, products.push(next) - 1);
      changed = true;
    } else if (next !== products[i]) {
      products[i] = next;
      changed = true;
    }
  }
  const reset: Table[] = [];
  let orders = store.orders;
  if (pulled.orders) {
    const local = store.orders.filter((o) => !o.sid); // ainda não enviados / recusados
    // o pedido criado aqui troca o id local pelo do servidor: guarda o antigo para quem ainda aponta para ele
    const refs = new Map(store.orders.map((o) => [o.sid, o.ref ?? o.id]));
    const next = [
      ...local,
      ...pulled.orders.map(mapOrder).map((o) => {
        const ref = refs.get(o.id);
        return ref && ref !== o.id ? { ...o, ref } : o;
      }),
    ];
    if (JSON.stringify(next) !== JSON.stringify(store.orders)) {
      orders = next;
      reset.push("orders");
    }
  }
  let movements = store.movements;
  if (pulled.movements) {
    const fresh = pulled.movements.map(mapMovement);
    const ids = new Set(fresh.map((m) => m.id));
    const older = store.movements.filter(
      (m) => isServerMovement(m) && !ids.has(m.id),
    );
    // movimentos otimistas de eventos ainda na fila
    const local = store.movements.filter((m) =>
      store.queue.some((e) => ownMovement(m, e)),
    );
    const next = [
      ...local,
      ...[...fresh, ...older].sort((a, b) => b.at - a.at),
    ].slice(0, 500);
    if (JSON.stringify(next) !== JSON.stringify(store.movements)) {
      movements = next;
      reset.push("movements");
    }
  }
  if (!changed && !reset.length) return null;
  return {
    store: {
      ...store,
      products: changed ? products : store.products,
      orders,
      movements,
    },
    reset,
  };
}
