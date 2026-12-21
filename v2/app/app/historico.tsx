import { Presence } from "@/theme/ui";
import { memo, useMemo, useCallback } from "react";
import { feed, Cell } from "@/theme/list";
import { selectMovements } from "@/data/selectors";
import type { Movement } from "@/data/fixtures";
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
            {date(day(0, d))} · {clock.format(d)}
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
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useToday, useProducts, useMovements } from "@/data/context";
import { day } from "@/data/fixtures";
import { movementId, date, reasons } from "@/data/inventory";
import { Screen, Panel, Choice, Note } from "@/theme/flows";
import { T, Row, ui, useColors, State, Button, Sheet, Tap } from "@/theme/ui";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
export default function History() {
  useToday();
  const c = useColors(),
    store = { products: useProducts(), movements: useMovements() },
    { tipo, motivo, periodo, filtros } = useLocalSearchParams();
  const [type, choose] = useState(String(tipo || "Todos")),
    [reason, select] = useState(String(motivo || "Todos")),
    [period, set] = useState(String(periodo || "Sempre")),
    [open, show] = useState(!!filtros);
  const start =
    period === "Sempre"
      ? ""
      : day(period === "Hoje" ? 0 : period === "7 dias" ? -6 : -29);
  const rows = useMemo(
    () => selectMovements(store.movements, type, reason, start),
    [store.movements, type, reason, start],
  );
  const names = useMemo(
    () => new Map(store.products.map((p) => [p.sku, p.name])),
    [store.products],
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
    ]);
    for (const m of store.movements) values.add(m.reason);
    return [...values];
  }, [open, store.movements]);
  const active = reason !== "Todos" || period !== "Sempre";
  const clear = () => {
    select("Todos");
    set("Sempre");
    choose("Todos");
  };
  return (
    <Screen
      body={feed(
        rows,
        movementId,
        render,
        (active || type !== "Todos") && (
          <Button secondary title="Limpar filtros" onPress={clear} />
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
            ? [reason === "Todos" ? "Todos os motivos" : reason, period].join(
                " · ",
              )
            : "Filtrar por motivo e período"}
        </T>
      </Tap>
      {!rows.length && (
        <State
          title="Nenhuma movimentação encontrada"
          body={
            store.movements.length
              ? "Tente outro período ou motivo."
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
            <Button
              title={
                rows.length === 1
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
