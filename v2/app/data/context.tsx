import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import React, { useContext, useMemo, useState, useEffect, useRef } from "react";
import Storage from "@react-native-async-storage/async-storage";
import { useNetInfo } from "@react-native-community/netinfo";
import { useGlobalSearchParams, usePathname } from "expo-router";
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
import { Platform } from "react-native";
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
  type Database,
} from "./storage";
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
    sync === "offline" ||
    (Platform.OS === "web"
      ? !online
      : net.isConnected === false || net.isInternetReachable === false);
  const role: Role =
    perfil === "auditor"
      ? "AUDITOR"
      : perfil === "operador" && !account
        ? "OPERATOR"
        : (accounts[account] ?? "ADMIN");
  const lock = useRef(false);
  async function load() {
    fail(false);
    try {
      const db = await open(stressMode ? "tico-stress-v3" : "tico-v2");
      database.current = db;
      const { catalogs, ...data } = await hydrate(db, async () => {
        const { products } = await import("./seed");
        if (stressMode) return (await import("./stress")).stress(products);
        const [saved, magazines] = await Promise.all([
          Storage.getItem(key),
          Storage.getItem(catalogKey),
        ]);
        return migrate(saved, magazines, products);
      });
      current.current = data;
      set(data);
      setCatalogs((latest.current = catalogs));
      user((await Storage.getItem("sessao")) || "");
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
  async function save(next: Store) {
    if (lock.current) throw Error("Aguarde o lançamento anterior.");
    lock.current = true;
    try {
      await database.current!.write(
        delta(next, current.current),
        next.queue.length === 0,
      );
      current.current = next;
      set(next);
    } catch {
      throw Error(
        "Não foi possível salvar neste aparelho. Confira o espaço livre.",
      );
    } finally {
      lock.current = false;
    }
  }
  useEffect(() => {
    if (!ready || offline || !store.queue.length) return;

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

  async function commit(sku: string, action: Action, feedback: string) {
    const at = Date.now();
    await save(
      change(current.current, { sku, action, at, by: account || "Ana" }, role),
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
    await updateCatalogs((list) =>
      typeof item === "number" ? excluir(list, item, role) : [item, ...list],
    );
    toast(typeof item === "number" ? "Revista excluída" : "Revista adicionada");
    confirmSave(0);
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
  "login" | "role" | "canMove" | "canEdit" | "account"
>;
const SessionContext = React.createContext<Session>(null!);
const Network = React.createContext<
  Pick<Model, "offline" | "manage" | "cachePage">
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
  } = data;
  const session = useMemo(
    () => ({ account, login, role, canMove, canEdit }),
    [account, login, role, canMove, canEdit],
  );
  const network = useMemo(
    () => ({ offline, manage, cachePage }),
    [offline, manage, cachePage],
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
      <Presence>
        {data.message && (
          <Toast message={data.message} success={data.success} />
        )}
      </Presence>
    </>
  );
}
