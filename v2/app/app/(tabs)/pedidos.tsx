import { memo, useMemo } from "react";
import { feed, Cell } from "@/theme/list";
import { router } from "expo-router";
import { View } from "react-native";
import { useOrders, useSession } from "@/data/context";
import { total, money } from "@/data/inventory";
import { Screen, Panel, Note } from "@/theme/flows";
import { Button, T, Row, ui, State } from "@/theme/ui";
import type { Order } from "@/data/fixtures";
type Item =
  | { status: string; empty: boolean }
  | { o: Order; first: boolean; last: boolean };
const key = (item: Item) => ("o" in item ? String(item.o.id) : item.status);
const kind = (item: Item) => ("o" in item ? "order" : "heading");
const OrderRow = memo(function OrderRow({ item }: { item: Item }) {
  if (!("o" in item))
    return (
      <View style={[ui.column, { marginBottom: 12 }]}>
        <T v="heading">{item.status}s</T>
        {item.empty && <Note>Nenhum pedido {item.status.toLowerCase()}.</Note>}
      </View>
    );
  const { o, first, last } = item;
  return (
    <View style={last ? { marginBottom: 12 } : undefined}>
      <Cell first={first} last={last}>
        <Row last={last} onPress={() => router.push("/pedido?id=" + o.id)}>
          <View style={ui.grow}>
            <T v="strong">{o.customer}</T>
            <Note>
              #{String(o.id).slice(-6)} ·{" "}
              {o.items.reduce((n, i) => n + i.qty, 0)} un.
            </Note>
          </View>
          <T v="strong">{money(total(o.items))}</T>
        </Row>
      </Cell>
    </View>
  );
});
const render = ({ item }: { item: Item }) => <OrderRow item={item} />;
export default function Orders() {
  const orders = useOrders(),
    { canMove } = useSession();
  const data = useMemo(() => {
    const result: Item[] = [];
    if (orders.length)
      for (const status of [
        "Pendente",
        "Confirmado",
        "Enviado",
        "Entregue",
        "Cancelado",
      ]) {
        const rows = orders.filter((o) => o.status === status);
        // enviado e entregue só aparecem quando há algum
        if (!rows.length && (status === "Enviado" || status === "Entregue"))
          continue;
        result.push({ status, empty: !rows.length });
        rows.forEach((o, i) =>
          result.push({ o, first: i === 0, last: i === rows.length - 1 }),
        );
      }
    return result;
  }, [orders]);
  return (
    <Screen
      tab
      body={feed(data, key, render, null, kind)}
      title="Pedidos"
      empty="Nenhum pedido registrado"
    >
      {canMove && (
        <Button
          title="Novo pedido"
          onPress={() => router.push("/novo-pedido")}
        />
      )}
      {!orders.length && <State title="Nenhum pedido registrado" />}
    </Screen>
  );
}
