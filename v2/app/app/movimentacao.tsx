import { InlineList } from "@/theme/list";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useProducts, useMovements } from "@/data/context";
import { DEMO } from "@/data/config";
import { day, examples } from "@/data/fixtures";
import { date, movementId, money } from "@/data/inventory";
import { seen } from "@/data/history";
import { Screen, Panel, Note, ProductName } from "@/theme/flows";
import { Button, T, Row, State, ui, useColors } from "@/theme/ui";
export default function Movement() {
  const { id, indice, exemplo: example } = useLocalSearchParams(),
    exemplo = DEMO && example,
    store = { products: useProducts(), movements: useMovements() },
    list = exemplo
      ? examples(store.products).exampleMovements
      : store.movements,
    c = useColors();
  const m = id
      ? (list.find((m) => movementId(m) === id) ?? seen.get(String(id)))
      : list[Number(indice ?? 0)],
    p = store.products.find((p) => p.sku === m?.sku);
  const d = new Date(m?.at ?? 0);
  return (
    <Screen title="Movimentação" empty="Movimentação não encontrada">
      {!m || !p ? (
        <State title="Movimentação não encontrada" />
      ) : (
        <>
          <Panel>
            <Row
              onPress={
                p.archived
                  ? undefined
                  : () => router.push("/produto?sku=" + p.sku)
              }
            >
              <ProductName p={p} />
            </Row>
            <Row last>
              <View style={ui.grow}>
                <T v="strong">{m.qty > 0 ? "Entrada" : "Saída"}</T>
                <Note>{m.reason}</Note>
              </View>
              <T v="metric" color={m.qty > 0 ? c.accent : c.rose}>
                {m.qty > 0 ? "+" : ""}
                {m.qty} un.
              </T>
            </Row>
          </Panel>
          <T v="label">Registro de {m.by}</T>
          <Note>
            {date(day(0, d))} às{" "}
            {d.toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Note>
          <T v="heading">{m.lots.length === 1 ? "Lote" : "Lotes"}</T>
          <Panel>
            <InlineList items={m.lots} id={(code) => code}>
              {(code, i) => {
                const lot = p.lots.find((l) => l.code === code),
                  qty =
                    m.allocations?.find((a) => a.code === code)?.qty ??
                    (m.lots.length === 1 ? Math.abs(m.qty) : undefined);
                return (
                  <Row key={code} last={i === m.lots.length - 1}>
                    <View style={ui.grow}>
                      <T v="strong">{code}</T>
                      {lot && <Note>Validade · {date(lot.expiry)}</Note>}
                      {lot && m.qty > 0 && (
                        <Note>Custo unitário · {money(lot.cost)}</Note>
                      )}
                    </View>
                    {qty !== undefined && <T v="strong">{qty} un.</T>}
                  </Row>
                );
              }}
            </InlineList>
          </Panel>
          {m.orderId && (
            <Button
              title="Ver pedido"
              secondary
              onPress={() =>
                router.push(
                  "/pedido?id=" + m.orderId + (exemplo ? "&exemplo=1" : ""),
                )
              }
            />
          )}
        </>
      )}
    </Screen>
  );
}
