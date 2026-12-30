import { Presence } from "@/theme/ui";
import { memo, useMemo, useCallback, useDeferredValue } from "react";
import { feed, Cell } from "@/theme/list";
import { useToday } from "@/data/context";
import { stockSummary, selectProducts } from "@/data/selectors";
import type { Product } from "@/data/fixtures";
const productKey = (p: Product) => p.sku;
const ProductRow = memo(function ProductRow({
  p,
  first,
  last,
}: {
  p: Product;
  first: boolean;
  last: boolean;
}) {
  const c = useColors();
  const { balance: n, expired, soon } = stockSummary(p, useToday());
  return (
    <Cell first={first} last={last}>
      <Row
        last={last}
        arrow={false}
        onPress={() => router.push("/produto?sku=" + p.sku)}
      >
        <Bottle shape={p.shape} />
        <View style={[ui.grow, { gap: s.x }]}>
          <T v="strong">{p.name}</T>
          <T v="small" color={c.secondary}>
            {p.brand} · SKU {p.sku}
          </T>
          <View
            style={{
              flexDirection: "row",
              gap: s.x,
              flexWrap: "wrap",
            }}
          >
            {!!expired && <Pill tone="danger">Lote vencido</Pill>}
            {!!soon && <Pill tone="warning">Vence em breve</Pill>}
            {n <= p.min && (
              <Pill tone="neutral">{n ? "Estoque baixo" : "Sem estoque"}</Pill>
            )}
            {n > p.min && !soon && !expired && (
              <Pill tone="success">Disponível</Pill>
            )}
          </View>
        </View>
        <T v="strong" style={{ minWidth: s.touch, textAlign: "right" }}>
          {n} un.
        </T>
      </Row>
    </Cell>
  );
});
import { useEffect, useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Search from "lucide-react-native/icons/search";
import X from "lucide-react-native/icons/x";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ArrowUpDown from "lucide-react-native/icons/arrow-up-down";
import Check from "lucide-react-native/icons/check";
import { brandNames } from "@/data/products";
import { useNetwork, useProducts, useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import Plus from "lucide-react-native/icons/plus";
import { filters } from "@/data/inventory";
import {
  Page,
  T,
  Input,
  Tap,
  Pill,
  Sheet,
  Row,
  State,
  Button,
  ui,
  s,
  r,
  useColors,
} from "@/theme/ui";
import { Sync, Load } from "@/theme/controls";
import { Bottle } from "@/theme/art";
const options = (brands: string[]) => [
  ["Todas as marcas", ...brands],
  filters,
  [
    "Pendências primeiro",
    "Nome de A a Z",
    "Menor saldo",
    "Maior saldo",
    "Validade mais próxima",
  ],
];
export default function Inventory() {
  const c = useColors(),
    store = { products: useProducts() },
    { estado, status, origem, painel, busca } = useLocalSearchParams();
  const [q, query] = useState(String(busca ?? "")),
    [selection, set] = useState([0, Number(status) || 0, 0]),
    [sheet, show] = useState(painel ? Number(painel) : -1);
  useEffect(() => {
    const filter = Number(status) || 0;
    set((prev) =>
      prev[0] === 0 && prev[1] === filter && prev[2] === 0
        ? prev
        : [0, filter, 0],
    );
    query(String(busca ?? ""));
  }, [status, origem, busca]);
  const [brand, filter, sort] = selection;
  const today = useToday(),
    qSlow = useDeferredValue(q),
    products = store.products,
    brands = useMemo(() => brandNames(products), [products]),
    lists = options(brands),
    { canEdit } = useSession(),
    { offline } = useNetwork();
  const items = useMemo(
    () =>
      estado === "vazio"
        ? []
        : selectProducts(
            products,
            qSlow,
            brands[brand - 1],
            filter,
            sort,
            today,
          ),
    [estado, products, qSlow, brands, brand, filter, sort, today],
  );
  const render = useCallback(
    ({ item, index }: { item: Product; index: number }) => (
      <ProductRow
        p={item}
        first={index === 0}
        last={index === items.length - 1}
      />
    ),
    [items.length],
  );
  return (
    <Page
      body={estado === "erro" ? undefined : feed(items, productKey, render)}
    >
      <View style={[ui.between, { marginBottom: s.page }]}>
        <T v="title">Estoque</T>
        <Sync />
      </View>
      {canEdit && !offline && !DEMO && (
        <View style={{ marginBottom: s.sm }}>
          <Button
            secondary
            icon={Plus}
            title="Novo produto"
            onPress={() => router.push("/novo-produto")}
          />
        </View>
      )}
      <Input
        icon={Search}
        placeholder="Buscar por nome, linha ou SKU"
        value={q}
        onChangeText={query}
        end={
          q ? (
            <Tap
              label="Limpar busca"
              style={ui.center}
              onPress={() => query("")}
            >
              <X size={s.page} color={c.secondary} />
            </Tap>
          ) : undefined
        }
      />
      <View style={[ui.row, { marginVertical: s.sm, gap: s.sm }]}>
        {["Marca", "Situação", "Ordenar"].map((title, i) => {
          const Icon = i === 2 ? ArrowUpDown : ChevronDown,
            color = selection[i] ? c.accent : c.ink;
          return (
            <Tap
              key={title}
              label={title + ", " + lists[i][selection[i]]}
              style={[
                ui.row,
                ui.center,
                {
                  gap: s.x,
                  flex: 1,
                  borderRadius: r.button,
                  backgroundColor: selection[i] ? c.tint : c.surface,
                },
              ]}
              onPress={() => show(i)}
            >
              <T v="label" style={{ flexShrink: 1 }} color={color}>
                {title}
              </T>
              <Icon size={s.lg} color={color} />
            </Tap>
          );
        })}
      </View>
      {selection.some(Boolean) && (
        <Tap style={ui.between} onPress={() => set([0, 0, 0])}>
          <T style={ui.grow} v="label" color={c.accent}>
            {selection
              .map((v, i) => (v ? lists[i][v] : null))
              .filter(Boolean)
              .join(" · ")}
          </T>
          <X color={c.accent} size={s.page} />
        </Tap>
      )}
      <Load name="o estoque">
        {items.length ? (
          <>
            <T style={{ marginVertical: s.md }} v="meta" color={c.secondary}>
              {items.length === 1 ? "1 produto" : items.length + " produtos"}
            </T>
          </>
        ) : estado !== "vazio" && products.some((p) => !p.archived) ? (
          <>
            <State
              title="Nenhum produto encontrado"
              body="Tente outro nome ou ajuste os filtros."
            />
            <Button
              secondary
              title="Limpar busca e filtros"
              onPress={() => {
                query("");
                set([0, 0, 0]);
              }}
            />
          </>
        ) : (
          <State
            title="Estoque vazio"
            body="Os produtos cadastrados vão aparecer aqui."
          />
        )}
      </Load>
      <Presence>
        {lists[sheet] && (
          <Sheet
            title={["Marca", "Situação", "Ordenar por"][sheet]}
            close={() => show(-1)}
          >
            <View>
              {lists[sheet].map((name, i) => (
                <Row
                  key={name}
                  arrow={false}
                  selected={selection[sheet] === i}
                  onPress={() => {
                    set(selection.map((v, j) => (j === sheet ? i : v)));
                    show(-1);
                  }}
                >
                  <T style={ui.grow}>{name}</T>
                  {selection[sheet] === i && <Check color={c.accent} />}
                </Row>
              ))}
            </View>
          </Sheet>
        )}
      </Presence>
    </Page>
  );
}
