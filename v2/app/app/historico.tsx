import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import {
  useToday,
  useProducts,
  useMovements,
  useQueue,
  useNetwork,
  useSession,
} from "@/data/context";
import { DEMO } from "@/data/config";
import { api } from "@/data/server";
import { day, type Movement } from "@/data/fixtures";
import { movementId, date, reasons, search } from "@/data/inventory";
import { reasonIn } from "@/data/sync";
import {
  filterMovements,
  historyPage,
  people,
  unsent,
  type Filters,
  type Person,
} from "@/data/history";
import { feed, Cell } from "@/theme/list";
import { Screen, Choice, Note } from "@/theme/flows";
import {
  T,
  Row,
  ui,
  s,
  useColors,
  State,
  Button,
  Input,
  Presence,
  Sheet,
  Tap,
} from "@/theme/ui";

const clock = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
});
const HistoryRow = memo(function HistoryRow({
  m,
  name,
  first,
  last,
}: {
  m: Movement;
  name?: string;
  first: boolean;
  last: boolean;
}) {
  const c = useColors();
  const d = new Date(m.at);
  return (
    <Cell first={first} last={last}>
      <Row
        last={last}
        onPress={() =>
          router.push("/movimentacao?id=" + encodeURIComponent(movementId(m)))
        }
      >
        <View style={ui.grow}>
          <T v="strong">{name}</T>
          <Note>{m.reason}</Note>
          <Note>
            {date(day(0, d))} · {clock.format(d)} · {m.by}
          </Note>
        </View>
        <T v="strong" color={m.qty > 0 ? c.accent : c.rose}>
          {m.qty > 0 ? "+" : ""}
          {m.qty} un.
        </T>
      </Row>
    </Cell>
  );
});

export default function History() {
  useToday();
  const c = useColors(),
    products = useProducts(),
    movements = useMovements(),
    { tipo, motivo, periodo, filtros } = useLocalSearchParams();
  const [type, choose] = useState(String(tipo || "Todos")),
    [reason, select] = useState(String(motivo || "Todos")),
    [period, set] = useState(String(periodo || "Sempre")),
    [sku, pick] = useState(""),
    [person, assign] = useState<Person>(),
    [open, show] = useState(!!filtros);
  const start =
    period === "Sempre"
      ? ""
      : day(period === "Hoje" ? 0 : period === "7 dias" ? -6 : -29);
  const filters = useMemo<Filters>(
    () => ({ type, reason, start, sku: sku || undefined, person }),
    [type, reason, start, sku, person],
  );
  const product = products.find((p) => p.sku === sku);
  const server = useServerHistory(filters, product?.sid, movements);
  const queue = useQueue();
  const rows = useMemo(
    () =>
      server.page
        ? [
            ...filterMovements(unsent(movements, queue), filters),
            ...server.page.rows,
          ]
        : filterMovements(movements, filters),
    [server.page, movements, queue, filters],
  );
  const names = useMemo(
    () => new Map(products.map((p) => [p.sku, p.name])),
    [products],
  );
  const render = useCallback(
    ({ item, index }: { item: Movement; index: number }) => (
      <HistoryRow
        m={item}
        name={names.get(item.sku)}
        first={index === 0}
        last={index === rows.length - 1}
      />
    ),
    [rows.length, names],
  );
  const options = useMemo(() => {
    if (!open) return [];
    const values = new Set([
      "Todos",
      "Romaneio",
      "Pedido confirmado",
      ...reasons,
      ...Object.values(reasonIn),
    ]);
    for (const m of movements) values.add(m.reason);
    return [...values];
  }, [open, movements]);
  const active = reason !== "Todos" || period !== "Sempre" || !!sku || !!person;
  const more = !!server.page && !server.page.last;
  const clear = () => {
    select("Todos");
    set("Sempre");
    choose("Todos");
    pick("");
    assign(undefined);
  };
  return (
    <Screen
      body={feed(
        rows,
        movementId,
        render,
        (active || type !== "Todos" || more) && (
          <View style={{ gap: s.md }}>
            {more && (
              <Button
                disabled={server.loading}
                title={server.loading ? "Carregando…" : "Carregar mais"}
                onPress={server.next}
              />
            )}
            {(active || type !== "Todos") && (
              <Button secondary title="Limpar filtros" onPress={clear} />
            )}
          </View>
        ),
      )}
      title="Histórico"
      empty="Nenhuma movimentação registrada"
    >
      <Choice
        options={["Todos", "Entradas", "Saídas"]}
        value={type}
        select={choose}
      />
      <Tap style={ui.row} onPress={() => show(true)}>
        <SlidersHorizontal color={c.accent} />
        <T v="label" color={c.accent} style={ui.grow}>
          {active
            ? [
                reason === "Todos" ? "Todos os motivos" : reason,
                period,
                product?.name,
                person?.name,
              ]
                .filter(Boolean)
                .join(" · ")
            : "Filtrar por motivo, período, produto e responsável"}
        </T>
      </Tap>
      <Note live>{server.loading && "Buscando no servidor…"}</Note>
      <Note error>
        {server.error &&
          `${server.error} Mostrando só o que está neste aparelho.`}
      </Note>
      {!!server.error && (
        <Button secondary title="Tentar de novo" onPress={server.retry} />
      )}
      {!rows.length && !server.loading && (
        <State
          title="Nenhuma movimentação encontrada"
          body={
            more
              ? "Nada nas mais recentes. Toque em Carregar mais para procurar nas antigas."
              : active || type !== "Todos"
              ? "Tente outros filtros."
              : "As entradas e saídas vão aparecer aqui."
          }
        />
      )}

      <Presence>
        {open && (
          <Sheet title="Filtrar histórico" close={() => show(false)}>
            <T v="strong">Período</T>
            <Choice
              value={period}
              select={set}
              options={["Sempre", "Hoje", "7 dias", "30 dias"]}
            />
            <T v="strong">Motivo</T>
            <Choice value={reason} select={select} options={options} />
            <ProductFilter sku={sku} pick={pick} />
            <PersonFilter person={person} assign={assign} />
            <Button
              title={
                more
                  ? "Ver movimentações"
                  : rows.length === 1
                    ? "Ver 1 movimentação"
                    : "Ver " + rows.length + " movimentações"
              }
              onPress={() => show(false)}
            />
          </Sheet>
        )}
      </Presence>
    </Screen>
  );
}

/** Páginas do servidor para estes filtros. Sem conexão (ou na demonstração), `page` fica vazio e vale o aparelho. */
function useServerHistory(
  filters: Filters,
  produtoId: number | undefined,
  movements: Movement[],
) {
  const { offline } = useNetwork(),
    { account } = useSession();
  const on = !DEMO && !offline && !!account;
  const key = JSON.stringify([filters, produtoId]);
  const [loaded, load] = useState<{
      key: string;
      rows: Movement[];
      number: number;
      last: boolean;
    }>(),
    [error, fail] = useState(""),
    [loading, work] = useState(false);
  const latest = useRef(0);
  async function fetchPage(number: number) {
    const turn = ++latest.current;
    work(true);
    fail("");
    try {
      const r = await historyPage(api, filters, produtoId, number);
      if (turn !== latest.current) return;
      load((old) => {
        const before = number && old?.key === key ? old.rows : [];
        const ids = new Set(before.map((m) => m.id));
        return {
          key,
          rows: before.concat(r.rows.filter((m) => !ids.has(m.id))),
          number,
          last: r.last,
        };
      });
    } catch (e) {
      if (turn === latest.current) fail((e as Error).message);
    } finally {
      if (turn === latest.current) work(false);
    }
  }
  // o aparelho mudou (lançamento ou sincronização): recomeça da primeira página
  useEffect(() => {
    if (on) void fetchPage(0);
    return () => {
      latest.current++;
      work(false);
      fail("");
    };
  }, [key, on, movements]);
  const page = on && loaded?.key === key ? loaded : undefined;
  return {
    page,
    loading,
    error,
    next: () => page && void fetchPage(page.number + 1),
    retry: () => void fetchPage(page ? page.number + 1 : 0),
  };
}

function ProductFilter({
  sku,
  pick,
}: {
  sku: string;
  pick: (sku: string) => void;
}) {
  const products = useProducts(),
    [q, type] = useState("");
  const chosen = products.find((p) => p.sku === sku);
  const found = q.trim()
    ? products.filter((p) => search(p, q)).slice(0, 5)
    : [];
  return (
    <View style={{ gap: s.sm }}>
      <T v="strong">Produto</T>
      {chosen ? (
        <>
          <Note>
            {chosen.name} · SKU {chosen.sku}
          </Note>
          <Button
            secondary
            title="Todos os produtos"
            onPress={() => pick("")}
          />
        </>
      ) : (
        <>
          <Input
            placeholder="Buscar por SKU ou nome"
            value={q}
            onChangeText={type}
          />
          {found.map((p, i) => (
            <Row
              key={p.sku}
              last={i === found.length - 1}
              onPress={() => {
                pick(p.sku);
                type("");
              }}
            >
              <View style={ui.grow}>
                <T v="strong">{p.name}</T>
                <Note>SKU {p.sku}</Note>
              </View>
            </Row>
          ))}
          <Note>
            {!!q.trim() && !found.length && "Nenhum produto encontrado."}
          </Note>
        </>
      )}
    </View>
  );
}

function PersonFilter({
  person,
  assign,
}: {
  person?: Person;
  assign: (p?: Person) => void;
}) {
  const movements = useMovements(),
    { offline } = useNetwork();
  const [team, load] = useState<Person[]>();
  useEffect(() => {
    if (DEMO || offline) return load(undefined);
    let on = true;
    // sem resposta: ficam os nomes do aparelho
    people(api).then(
      (p) => on && load(p),
      () => {},
    );
    return () => {
      on = false;
    };
  }, [offline]);
  const list =
    team ?? [...new Set(movements.map((m) => m.by))].map((name) => ({ name }));
  const all = "Todas as pessoas";
  return (
    <View style={{ gap: s.sm }}>
      <T v="strong">Responsável</T>
      <Choice
        value={person?.name ?? all}
        options={[
          ...new Set([
            all,
            ...(person ? [person.name] : []),
            ...list.map((p) => p.name),
          ]),
        ]}
        select={(name) => assign(list.find((p) => p.name === name))}
      />
    </View>
  );
}
