import { useMemo } from "react";
import { InlineList } from "@/theme/list";
import { useLocalSearchParams, router } from "expo-router";
import {
  useToday,
  useProducts,
  useOrders,
  useMovements,
  useSession,
} from "@/data/context";
import { DEMO } from "@/data/config";
import { examples } from "@/data/fixtures";
import { movementId, available } from "@/data/inventory";
import { Screen, Lines, Note, useSave } from "@/theme/flows";
import { Button, T, Pill, State } from "@/theme/ui";
export default function Order() {
  useToday();
  const store = {
      products: useProducts(),
      orders: useOrders(),
      movements: useMovements(),
    },
    { canMove } = useSession(),
    { id, exemplo: example } = useLocalSearchParams(),
    exemplo = DEMO && example,
    { busy, error, save } = useSave();
  const { exampleOrders, exampleMovements } = useMemo(
    () => examples(store.products),
    [store.products],
  );
  const list = exemplo ? exampleOrders : store.orders;
  const o = id ? list.find((o) => o.id === Number(id)) : list[0];
  const pending = o?.status === "Pendente",
    confirmed = o?.status === "Confirmado";
  const missing = o?.items.find((i) => {
    const p = store.products.find((p) => p.sku === i.sku);
    return !p || available(p) < i.qty;
  });
  return (
    <Screen
      title={o ? "Pedido #" + String(o.id).slice(-6) : "Pedido"}
      empty="Pedido não encontrado"
    >
      {!o ? (
        <State title="Pedido não encontrado" />
      ) : (
        <>
          <Pill tone={pending ? "warning" : confirmed ? "success" : "neutral"}>
            {o.status}
          </Pill>
          <T v="heading">{o.customer}</T>
          <Lines items={o.items} />
          {pending ? (
            <>
              <Note>
                A confirmação retira os produtos do estoque e encerra o pedido.
              </Note>
              <Note error>
                {missing &&
                  `Estoque insuficiente para ${store.products.find((p) => p.sku === missing.sku)?.name}. Nenhuma baixa foi feita.`}
              </Note>
              {canMove && (
                <>
                  <Note error>{error}</Note>
                  <Button
                    disabled={busy || !!missing}
                    title="Confirmar pedido"
                    onPress={() =>
                      save(
                        o.items[0].sku,
                        { type: "confirmar", id: o.id },
                        "Pedido confirmado e estoque atualizado",
                        () => {},
                      )
                    }
                  />
                  <Button
                    secondary
                    disabled={busy}
                    title="Cancelar pedido"
                    onPress={() =>
                      save(
                        o.items[0].sku,
                        { type: "cancelar", id: o.id },
                        "Pedido cancelado",
                        () => {},
                      )
                    }
                  />
                </>
              )}
            </>
          ) : confirmed ? (
            <>
              <Note>Estoque atualizado na confirmação.</Note>
              <InlineList
                items={(exemplo ? exampleMovements : store.movements).filter(
                  (m) => m.orderId === o.id,
                )}
                id={movementId}
              >
                {(m) => (
                  <Button
                    secondary
                    title={"Ver saída · SKU " + m.sku}
                    onPress={() =>
                      router.push(
                        "/movimentacao?id=" + encodeURIComponent(movementId(m)),
                      )
                    }
                  />
                )}
              </InlineList>
            </>
          ) : (
            <Note>O cancelamento manteve o estoque sem alterações.</Note>
          )}
        </>
      )}
    </Screen>
  );
}
