import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import React, { useContext, useMemo, useState, useEffect, useRef } from "react";
import Storage from "@react-native-async-storage/async-storage";
import { useNetInfo } from "@react-native-community/netinfo";
import { router, useGlobalSearchParams, usePathname } from "expo-router";
import {
  type Product,
  movements,
  orders,
  accounts,
  day,
  type Role,
} from "./fixtures";
import { change, type Action, type Store } from "./inventory";
import { Opening, Presence, Toast, motion, State, ui } from "@/theme/ui";
import { AppState, Platform, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { revistas, excluir, type Revista } from "./revistas";
const products: Product[] = [];
const initial: Store = { products, movements, orders, queue: [] };
const key = "tico-demo-v1";
import { open } from "./database";
import {
  hydrate,
  migrate,
  delta,
  catalogDelta,
  queueRewritten,
  reseed,
  type Database,
  type Table,
} from "./storage";
import { DEMO } from "./config";
import { api, setToken, onUnauthorized } from "./server";
import { ApiError } from "./api";
import { openSession } from "./account";
import * as magazines from "./magazines";
import { readToken, saveToken, clearToken } from "./token";
import {
  push,
  pull,
  applyOutcome,
  applyPull,
  correct,
  discardAttention,
  REWRITTEN,
  pendingOf,
  eventKey,
  isServerMovement,
} from "./sync";
type Remote = {
  id: number;
  user: string;
  role: Role;
  fullName: string;
  expiresAt: string;
  remember: boolean;
};
type SyncState = "idle" | "syncing" | "error";
// Tira as telas abertas da pilha: o Voltar do Android não pode reabrir uma tela da conta que saiu.
export function toLogin() {
  if (router.canDismiss()) router.dismissAll();
  router.replace("/login");
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
import * as SplashScreen from "expo-splash-screen";
function useStore(stressMode: boolean) {
  const database = useRef<Database | null>(null);
  const [catalogs, setCatalogs] = useState(revistas);
  const latest = useRef(catalogs);
  const catalogKey = "revistas-demo-v1";
  const [store, set] = useState(initial),
    [ready, loaded] = useState(false),
    [failed, fail] = useState(false),
    [account, user] = useState(""),
    [message, toast] = useState(""),
    [today, setDay] = useState(() => day());
  const [success, confirmSave] = useState(0);
  const [remote, setRemote] = useState<Remote | null>(null);
  const remoteRef = useRef(remote);
  remoteRef.current = remote;
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const sequence = useRef(0);
  const { sync, perfil } = useGlobalSearchParams();
  const net = useNetInfo();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const offline =
    (DEMO && sync === "offline") ||
    (Platform.OS === "web"
      ? !online
      : net.isConnected === false || net.isInternetReachable === false);
  const role: Role = !DEMO
    ? (remote?.role ?? "AUDITOR") // sem sessão no servidor: o mínimo
    : perfil === "auditor"
      ? "AUDITOR"
      : perfil === "operador" && !account
        ? "OPERATOR"
        : (accounts[account] ?? "ADMIN");
  const offlineRef = useRef(offline);
  offlineRef.current = offline;
  const lock = useRef(false);
  // Sessão do servidor: token no cofre do aparelho + perfil guardado ao entrar. Expirada = volta ao login.
  async function restore(): Promise<Remote | null> {
    try {
      const [raw, token] = await Promise.all([
        Storage.getItem("sessao-srv"),
        readToken(),
      ]);
      const s: Remote | null = raw ? JSON.parse(raw) : null;
      // até a 2.1.0 o nome de quem usa o aparelho só ficava na sessão
      if (s) await Storage.setItem("dono-srv-nome", s.fullName || s.user);
      if (!s || !token || !(Date.parse(s.expiresAt) > Date.now())) return null;
      setToken(token);
      return s;
    } catch {
      return null;
    }
  }
  async function load() {
    fail(false);
    try {
      const session = DEMO ? Promise.resolve(null) : restore();
      const db = await open(
        stressMode ? "tico-stress-v3" : DEMO ? "tico-v2" : "tico-srv-v1",
      );
      database.current = db;
      const { catalogs, ...data } = await hydrate(db, async () => {
        const { products } = await import("./seed");
        if (stressMode) return (await import("./stress")).stress(products);
        if (!DEMO) return migrate(null, null, products);
        const [saved, magazines] = await Promise.all([
          Storage.getItem(key),
          Storage.getItem(catalogKey),
        ]);
        return migrate(saved, magazines, products);
      });
      current.current = data;
      set(data);
      setCatalogs((latest.current = catalogs));
      if (DEMO) user((await Storage.getItem("sessao")) || "");
      else {
        const s = await session;
        setRemote(s);
        user(s?.user ?? "");
      }
      loaded(true);
    } catch {
      fail(true);
    }
  }
  useEffect(() => {
    void load();
    const id = setInterval(() => setDay(day()), 30000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => {
        toast("");
        confirmSave(0);
      }, motion.toast);
      return () => clearTimeout(id);
    }
  }, [message, success]);
  const lockBy = useRef<"user" | "sync">("user");
  // `make` roda já com a trava, sobre o estado mais recente: lançamentos e sincronização não se atropelam.
  // O lançamento do usuário espera a gravação da sincronização (curta); a dupla toque continua barrada.
  async function save(
    make: Store | ((cur: Store) => Store | null),
    o: { reset?: Table[]; by?: "user" | "sync" } = {},
  ) {
    const by = o.by ?? "user";
    if (lock.current && (by === "sync" || lockBy.current === "sync"))
      for (let i = 0; i < 150 && lock.current; i++) await sleep(20);
    if (lock.current) throw Error("Aguarde o lançamento anterior.");
    lock.current = true;
    lockBy.current = by;
    try {
      const cur = current.current;
      const next = typeof make === "function" ? make(cur) : make;
      if (!next || next === cur) return cur;
      try {
        await database.current!.write(
          delta(next, cur, o.reset),
          next.queue.length === 0 || queueRewritten(next, cur),
          [],
          false,
          o.reset,
        );
      } catch {
        throw Error(
          "Não foi possível salvar neste aparelho. Confira o espaço livre.",
        );
      }
      current.current = next;
      set(next);
      return next;
    } finally {
      lock.current = false;
    }
  }
  useEffect(() => {
    if (!DEMO || !ready || offline || !store.queue.length) return;

    const id = setTimeout(async () => {
      try {
        // The committed rows are the demo server. Acknowledgement only drains its outbox.
        if (!lock.current && current.current === store)
          await save({ ...store, queue: [] });
      } catch {
        confirmSave(0);
        toast("Sincronização pendente. Confira o espaço livre.");
      }
    }, 1200);
    return () => clearTimeout(id);
  }, [store, offline, ready]);
  const current = useRef(store);

  // `corrects`: chave do lançamento recusado que este substitui, na mesma gravação.
  async function commit(
    sku: string,
    action: Action,
    feedback: string,
    corrects?: string,
  ) {
    const at = Date.now();
    const event = { sku, action, at, by: account || "Ana" };
    await save(
      (cur) =>
        corrects
          ? correct(cur, corrects, event, role)
          : change(cur, event, role),
      corrects ? { reset: REWRITTEN } : {},
    );
    toast(feedback);
    const confirmed = ["entrada", "romaneio", "retirar", "confirmar"].includes(
      action.type,
    );
    confirmSave(
      confirmed || ["novo", "pedido"].includes(action.type)
        ? ++sequence.current
        : 0,
    );
    if (confirmed && Platform.OS !== "web")
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
        () => {},
      );
    return at;
  }
  async function login(name: string, remember: boolean) {
    if (remember) await Storage.setItem("sessao", name);
    else await Storage.removeItem("sessao");
    user(name);
  }
  // ---- servidor real: sincronização (enviar a fila, depois baixar) ----
  const job = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const lastPull = useRef(0);
  const leaving = useRef(false);
  function runSync(force = false): Promise<void> {
    if (DEMO || !remoteRef.current || offlineRef.current || !database.current)
      return Promise.resolve();
    if (job.current) {
      again.current = true;
      return job.current;
    }
    setSyncState("syncing");
    let state: SyncState = "idle";
    job.current = (async () => {
      try {
        let pushed = false;
        if (pendingOf(current.current.queue).length) {
          const out = await push(api, current.current);
          // recusa também baixa: o saldo local ainda conta o que o servidor não aceitou
          pushed = out.done.length > 0 || Object.keys(out.attention).length > 0;
          await save((cur) => applyOutcome(cur, out), { by: "sync" });
          if (out.stop === "unauthorized") return;
          if (out.stop) {
            state = "error";
            return;
          }
        }
        // só baixa com a fila de pendentes vazia: o que ainda não subiu não pode ser apagado pelo que veio
        if (
          (pushed ||
            (force && Date.now() - lastPull.current > 15_000) ||
            Date.now() - lastPull.current > 60_000) &&
          !pendingOf(current.current.queue).length
        ) {
          const sig = (st: Store) => st.queue.map(eventKey).join("|");
          const before = sig(current.current);
          const known = new Set(
            current.current.movements
              .filter(isServerMovement)
              .map((m) => m.id!),
          );
          const data = await pull(api, known);
          const opts: { by: "sync"; reset?: Table[] } = { by: "sync" };
          let fresh = true;
          await save((cur) => {
            if (sig(cur) !== before) {
              again.current = true; // a fila mudou durante o download: refaz
              fresh = false;
              return null;
            }
            const r = applyPull(cur, data);
            opts.reset = r?.reset;
            return r?.store ?? null;
          }, opts);
          lastPull.current = fresh ? Date.now() : 0;
        }
      } catch (e) {
        // 403 na leitura (auditoria): sem dados do servidor, mas não é falha de rede
        if (!(e instanceof ApiError && e.kind === "forbidden")) state = "error";
        else lastPull.current = Date.now();
      }
    })().finally(() => {
      job.current = null;
      setSyncState(state);
      if (again.current && state !== "error") {
        again.current = false;
        void runSync();
      }
    });
    return job.current;
  }
  const sync_ = useRef(runSync);
  sync_.current = runSync;
  // entrou, voltou a conexão ou o app voltou ao primeiro plano
  useEffect(() => {
    if (ready && remote && !offline) void sync_.current(true);
  }, [ready, remote, offline]);
  useEffect(() => {
    if (DEMO) return;
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") void sync_.current(true);
    });
    return () => sub.remove();
  }, []);
  // lançamento novo na fila: envia logo; se falhou, tenta de novo em 30 s
  const waiting = pendingOf(store.queue).length;
  useEffect(() => {
    if (DEMO || !ready || !remote || offline || !waiting) return;
    const id = setTimeout(
      () => void sync_.current(),
      syncState === "error" ? 30000 : 800,
    );
    return () => clearTimeout(id);
  }, [waiting, ready, remote, offline, syncState]);
  function expire() {
    if (!remoteRef.current || leaving.current) return;
    setToken(null);
    void clearToken();
    void Storage.removeItem("sessao-srv");
    setRemote(null);
    user("");
    confirmSave(0);
    toast("Sessão expirada. Entre de novo.");
    toLogin();
  }
  useEffect(() => {
    onUnauthorized(expire);
    return () => onUnauthorized(undefined);
  }, []);
  // Entrar no servidor. Outro usuário no mesmo aparelho começa do zero (nada da conta anterior fica);
  // com lançamentos na fila, só depois de escolher descartá-los (QueueHeld).
  async function signIn(
    username: string,
    password: string,
    remember: boolean,
    discard = false,
  ) {
    const [owner, ownerName] = await Promise.all([
      Storage.getItem("dono-srv"),
      Storage.getItem("dono-srv-nome"),
    ]);
    const { session: r, reset } = await openSession(
      api,
      [username.trim(), password, remember],
      { owner, ownerName, waiting: current.current.queue.length, discard },
    );
    if (reset) {
      const { products } = await import("./seed");
      const fresh = migrate(null, null, products);
      await reseed(database.current!, fresh);
      const { catalogs, ...data } = fresh;
      current.current = data;
      set(data);
      setCatalogs((latest.current = catalogs));
      lastPull.current = 0;
    }
    const s: Remote = {
      id: r.id,
      user: r.user,
      role: r.role,
      fullName: r.fullName,
      expiresAt: r.expiresAt,
      remember,
    };
    setToken(r.token);
    if (remember) {
      await saveToken(r.token);
      await Storage.setItem("sessao-srv", JSON.stringify(s));
    } else {
      await clearToken();
      await Storage.removeItem("sessao-srv");
    }
    await Storage.setItem("dono-srv", String(r.id));
    await Storage.setItem("dono-srv-nome", r.fullName || r.user);
    setRemote(s);
    user(r.user);
  }
  // Sair: tenta enviar o que está na fila; se sobrar algo, não sai (sairia perdendo lançamentos).
  async function logout(): Promise<boolean> {
    if (DEMO) {
      await login("", false);
      return true;
    }
    // sem nada para enviar, não espera baixar o catálogo só para sair
    if (pendingOf(current.current.queue).length || job.current)
      await sync_.current(true);
    if (pendingOf(current.current.queue).length) {
      confirmSave(0);
      toast("Há lançamentos sem enviar. Conecte-se para sair sem perdê-los.");
      return false;
    }
    leaving.current = true;
    try {
      await api.logout();
    } finally {
      leaving.current = false;
    }
    setToken(null);
    await clearToken();
    await Storage.removeItem("sessao-srv");
    setRemote(null);
    user("");
    return true;
  }
  /** Baixa o estado do servidor agora, sem esperar o intervalo. false = não deu. */
  async function refresh() {
    lastPull.current = 0;
    await sync_.current(true);
    return lastPull.current > 0;
  }
  /** Sem chave: todos os recusados. */
  async function discard(key?: string) {
    await save((cur) => discardAttention(cur, key), { reset: REWRITTEN });
    // o que foi descartado já não existe no servidor: baixa o estado verdadeiro
    void refresh();
  }
  const pending = useRef(Promise.resolve());
  function updateCatalogs(change: (list: Revista[]) => Revista[]) {
    const task = pending.current.then(async () => {
      const next = change(latest.current);
      if (next === latest.current) return;
      await database.current!.write(
        catalogDelta(next, latest.current),
        false,
        latest.current
          .filter((r) => !next.some((n) => n.id === r.id))
          .map((r) => r.id),
      );
      setCatalogs((latest.current = next));
    });
    pending.current = task.catch(() => {});
    return task;
  }
  async function manage(item: Revista | number) {
    if (offline || !(role === "ADMIN" || role === "MANAGER"))
      throw Error("Ação indisponível.");
    if (
      typeof item === "number" &&
      latest.current.find((r) => r.id === item)?.remota
    )
      await magazines.remove(api, item);
    await updateCatalogs((list) =>
      typeof item === "number" ? excluir(list, item, role) : [item, ...list],
    );
    toast(typeof item === "number" ? "Revista excluída" : "Revista adicionada");
    confirmSave(0);
  }
  /** Traz a lista de revistas do servidor. */
  async function syncMagazines() {
    if (DEMO || !remoteRef.current || offlineRef.current) return;
    const server = await magazines.list(api);
    await updateCatalogs((list) => magazines.merge(list, server));
  }
  function cachePage(id: number, n: number) {
    if (offline) return;
    void updateCatalogs((list) => {
      const r = list.find((item) => item.id === id);
      if (!r || r.status !== "PRONTA") return list;
      const salvas = [...r.salvas, n];
      return r.salvas.includes(n)
        ? list
        : list.map((item) => (item === r ? { ...r, salvas } : item));
    }).catch(() => {
      confirmSave(0);
      toast("Não foi possível salvar a página para leitura sem conexão.");
    });
  }
  const actions = {
    commit: useMemo(() => commit, [account, role]),
    login: useMemo(() => login, []),
    manage: useMemo(() => manage, [offline, role]),
    cachePage: useMemo(() => cachePage, [offline]),
    syncMagazines: useMemo(() => syncMagazines, []),
    signIn: useMemo(() => signIn, []),
    logout: useMemo(() => logout, []),
    discard: useMemo(() => discard, []),
    retry: useMemo(() => () => sync_.current(true), []),
    refresh: useMemo(() => refresh, []),
  };

  return {
    ...actions,
    catalogs,
    store,
    ready,
    failed,
    load,
    account,
    role,
    offline,
    syncState,
    message,
    success,
    today,
    canMove: role !== "AUDITOR",
    canEdit: role === "ADMIN" || role === "MANAGER",
  };
}
type Model = ReturnType<typeof useStore>;
const Products = React.createContext(products),
  Orders = React.createContext(orders),
  Movements = React.createContext(movements),
  Queue = React.createContext(initial.queue),
  Catalogs = React.createContext(revistas),
  Today = React.createContext(day());
type Session = Pick<
  Model,
  "login" | "role" | "canMove" | "canEdit" | "account" | "signIn" | "logout"
>;
const SessionContext = React.createContext<Session>(null!);
const Network = React.createContext<
  Pick<
    Model,
    | "offline"
    | "manage"
    | "cachePage"
    | "syncMagazines"
    | "syncState"
    | "discard"
    | "retry"
    | "refresh"
  >
>(null!);
const Commit = React.createContext<Model["commit"]>(null!);
export const useSession = () => useContext(SessionContext),
  useNetwork = () => useContext(Network),
  useCommit = () => useContext(Commit),
  useCatalogs = () => useContext(Catalogs),
  useQueue = () => useContext(Queue),
  useOrders = () => useContext(Orders),
  useMovements = () => useContext(Movements),
  useToday = () => useContext(Today);
export function useProducts() {
  return useContext(Products);
}
export function Provider({
  children,
  fontsReady,
}: {
  children: React.ReactNode;
  fontsReady: boolean;
}) {
  const { carga } = useGlobalSearchParams(),
    path = usePathname();
  const [large, setLarge] = useState(carga === "grande");
  useEffect(() => {
    if (path === "/telas") setLarge(false);
    else if (carga === "grande") setLarge(true);
  }, [path, carga]);
  return (
    <Local key={String(large)} large={large} fontsReady={fontsReady}>
      {children}
    </Local>
  );
}
function Local({
  fontsReady,
  children,
  large,
}: {
  children: React.ReactNode;
  large: boolean;
  fontsReady: boolean;
}) {
  const data = useStore(large);
  const reduced = useReducedMotion();
  const settled = fontsReady && (data.ready || data.failed);
  useEffect(() => {
    if (settled) void SplashScreen.hideAsync();
  }, [settled]);
  // Native splash already covers hydration. Avoid mounting a second list for fast web reads.
  const [showOpening, show] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "web" || settled) return;
    const timer = setTimeout(() => show(true), 120);
    return () => clearTimeout(timer);
  }, [settled]);
  const {
    store,
    account,
    login,
    role,
    canMove,
    canEdit,
    manage,
    offline,
    cachePage,
    syncMagazines,
    syncState,
    discard,
    retry,
    refresh,
    signIn,
    logout,
  } = data;
  const session = useMemo(
    () => ({ account, login, role, canMove, canEdit, signIn, logout }),
    [account, login, role, canMove, canEdit, signIn, logout],
  );
  const network = useMemo(
    () => ({
      offline,
      manage,
      cachePage,
      syncMagazines,
      syncState,
      discard,
      retry,
      refresh,
    }),
    [
      offline,
      manage,
      cachePage,
      syncMagazines,
      syncState,
      discard,
      retry,
      refresh,
    ],
  );
  return (
    <>
      {!settled ? (
        showOpening && <Opening />
      ) : data.failed ? (
        <State
          title="Não foi possível abrir os dados locais"
          retry={data.load}
        />
      ) : (
        <SessionContext.Provider value={session}>
          <Network.Provider value={network}>
            <Commit.Provider value={data.commit}>
              <Today.Provider value={data.today}>
                <Products.Provider value={store.products}>
                  <Orders.Provider value={store.orders}>
                    <Movements.Provider value={store.movements}>
                      <Queue.Provider value={store.queue}>
                        <Catalogs.Provider value={data.catalogs}>
                          <Animated.View
                            style={ui.grow}
                            entering={
                              showOpening && !reduced
                                ? FadeIn.duration(130)
                                : undefined
                            }
                          >
                            {children}
                          </Animated.View>
                        </Catalogs.Provider>
                      </Queue.Provider>
                    </Movements.Provider>
                  </Orders.Provider>
                </Products.Provider>
              </Today.Provider>
            </Commit.Provider>
          </Network.Provider>
        </SessionContext.Provider>
      )}
      <View
        collapsable={false}
        pointerEvents="none"
        role="status"
        accessibilityLiveRegion="polite"
        style={StyleSheet.absoluteFill}
      >
        <Presence>
          {data.message && (
            <Toast message={data.message} success={data.success} />
          )}
        </Presence>
      </View>
    </>
  );
}
