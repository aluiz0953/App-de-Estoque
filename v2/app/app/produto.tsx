import { Presence } from "@/theme/ui";
import { InlineList } from "@/theme/list";
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import { useToday, useProducts, useOrders, useSession } from "@/data/context";
import {
  available,
  ordered,
  active,
  expired,
  soon,
  money,
  date,
} from "@/data/inventory";
import { marginPct } from "@/data/products";
import {
  T,
  Tap,
  Page,
  Row,
  Pill,
  Metric,
  State,
  Sheet,
  Button,
  ui,
  s,
  useColors,
} from "@/theme/ui";
import { Back, Actions, Load, Sync, Operation } from "@/theme/controls";
import { Bottle } from "@/theme/art";
export default function Detail() {
  useToday();
  const c = useColors(),
    store = { products: useProducts(), orders: useOrders() },
    { sku = store.products[0]?.sku, estado, acao } = useLocalSearchParams(),
    { canEdit, canMove } = useSession();
  const [mode, open] = useState<"editar" | "arquivar" | undefined>(
      acao === "editar" || acao === "arquivar" ? acao : undefined,
    ),
    [menu, show] = useState(acao === "menu");
  const found = store.products.find((p) => p.sku === sku && !p.archived);
  if (!found)
    return (
      <Page>
        <Back />
        <State
          title="Produto não encontrado"
          body="Confira o SKU na lista de estoque."
        />
        <Button
          title="Abrir estoque"
          onPress={() => router.replace("/estoque")}
        />
      </Page>
    );
  const p = estado === "vazio" ? { ...found, lots: [] } : found,
    lots = ordered(p),
    first = active(p)[0],
    qty = available(p);
  const margin = marginPct(p.cost, p.price, p.costUnknown);
  const pending = store.orders.filter(
    (x) => x.items.some((i) => i.sku === sku) && x.status === "Pendente",
  );
  return (
    <Page>
      <View style={ui.between}>
        <Back />
        <Sync />
        {canEdit && (
          <Tap
            label="Gerenciar produto"
            onPress={() => show(true)}
            style={ui.center}
          >
            <Ellipsis color={c.ink} />
          </Tap>
        )}
      </View>
      <Load name="o produto">
        <View style={[ui.row, { marginVertical: s.xl }]}>
          <Bottle shape={p.shape} big />
          <View style={[ui.grow, { gap: s.x }]}>
            <T v="metric">{p.name}</T>
            <T v="meta">
              {p.brand} · {p.line}
            </T>
            <T v="meta" color={c.secondary}>
              {p.kind}
            </T>
            <T v="small" color={c.secondary}>
              SKU {p.sku}
            </T>
          </View>
        </View>
        <View
          style={[ui.panel, { backgroundColor: c.surface, marginBottom: s.lg }]}
        >
          <Row>
            <View style={ui.grow}>
              <T v="meta" color={c.secondary}>
                Disponível
              </T>
              <T v="metric">{qty} un.</T>
            </View>
            <View style={{ alignItems: "flex-end", gap: s.x }}>
              {qty <= p.min && (
                <Pill tone="neutral">
                  {qty ? "Estoque baixo" : "Sem estoque"}
                </Pill>
              )}
              <T v="meta" color={c.secondary}>
                Mínimo de {p.min} un.
              </T>
            </View>
          </Row>
          <Row last={margin === null}>
            <Metric
              label="Custo"
              value={p.costUnknown ? "A informar" : money(p.cost)}
            />
            <View style={ui.grow}>
              <Metric
                label="Venda"
                value={p.price ? money(p.price) : "A informar"}
              />
              {p.placeholderPrice && p.price > 0 && (
                <T v="small" color={c.secondary}>
                  Preço a confirmar
                </T>
              )}
            </View>
          </Row>
          {margin !== null && (
            <Row last>
              <Metric
                label="Margem sobre a venda"
                value={margin.toLocaleString("pt-BR") + "%"}
              />
            </Row>
          )}
        </View>
        <Actions sku={p.sku} disabled={!lots.length} />
        {pending.length > 0 && (
          <View style={ui.section}>
            <T v="heading">Pedidos pendentes</T>
            <InlineList items={pending} id={(o) => String(o.id)}>
              {(o) => (
                <Row onPress={() => router.push("/pedido?id=" + o.id)}>
                  <T style={ui.grow} v="strong">
                    {o.customer}
                  </T>
                  <T>
                    {o.items
                      .filter((i) => i.sku === sku)
                      .reduce((sum, i) => sum + i.qty, 0)}{" "}
                    un.
                  </T>
                </Row>
              )}
            </InlineList>
          </View>
        )}
        <View style={ui.section}>
          <T v="heading">Lotes por validade</T>
          {lots.length ? (
            <View style={[ui.panel, { backgroundColor: c.surface }]}>
              <InlineList items={lots} id={(l) => l.code}>
                {(l, i) => (
                  <Row last={i === lots.length - 1}>
                    <View style={[ui.grow, { gap: s.x }]}>
                      <View style={[ui.row, { flexWrap: "wrap", gap: s.sm }]}>
                        <T v="strong">{l.code}</T>
                        {expired(l) ? (
                          <Pill tone="danger">Vencido</Pill>
                        ) : l === first ? (
                          <Pill tone={soon(l) ? "warning" : "success"}>
                            Sai primeiro
                          </Pill>
                        ) : soon(l) ? (
                          <Pill tone="warning">Vence em breve</Pill>
                        ) : null}
                      </View>
                      <T
                        v="meta"
                        color={
                          expired(l)
                            ? c.danger[1]
                            : soon(l)
                              ? c.warning[1]
                              : c.secondary
                        }
                      >
                        {expired(l) ? "Venceu em " : "Vence em "}
                        {date(l.expiry)}
                      </T>
                    </View>
                    <T v="strong">{l.qty} un.</T>
                  </Row>
                )}
              </InlineList>
            </View>
          ) : (
            <State
              title="Sem estoque ainda"
              body="Registre uma entrada de romaneio para criar o primeiro lote."
            />
          )}
          {lots.some(expired) && (
            <T v="meta" color={c.secondary}>
              Unidades vencidas ficam fora do saldo disponível.
            </T>
          )}
        </View>
      </Load>
      <Presence>
        {menu && canEdit && (
          <Sheet title="Gerenciar produto" close={() => show(false)}>
            <Button
              title="Editar produto"
              onPress={() => {
                show(false);
                open("editar");
              }}
            />
            <Button
              title="Arquivar produto"
              secondary
              onPress={() => {
                show(false);
                open("arquivar");
              }}
            />
          </Sheet>
        )}
      </Presence>
      <Presence>
        {mode &&
          canMove &&
          (canEdit || !["editar", "arquivar"].includes(mode)) && (
            <Operation item={p} mode={mode} close={() => open(undefined)} />
          )}
      </Presence>
    </Page>
  );
}
