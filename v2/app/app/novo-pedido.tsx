import { useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useProducts } from "@/data/context";
import { DEMO } from "@/data/config";
import { type Line, examples } from "@/data/fixtures";
import { money } from "@/data/inventory";
import {
  Screen,
  Panel,
  Note,
  usePicker,
  ProductName,
  Lines,
  Quantity,
  useSave,
  useCorrection,
} from "@/theme/flows";
import { Button, T, Row, Input } from "@/theme/ui";
export default function Create() {
  const store = { products: useProducts() },
    { sku, exemplo: example } = useLocalSearchParams(),
    exemplo = DEMO && example,
    { busy, error, fail, save } = useSave();
  const { exampleOrders } = useMemo(
    () => examples(store.products),
    [store.products],
  );
  const action = useCorrection()?.action,
    refused = action?.type === "novo" ? action : undefined;
  const [customer, name] = useState(
      exemplo ? exampleOrders[0].customer : (refused?.customer ?? ""),
    ),
    [items, set] = useState<Line[]>(() =>
      exemplo
        ? exampleOrders[0].items
        : (refused?.items ?? []).map((i) => ({
            ...i,
            price: store.products.find((p) => p.sku === i.sku)?.price ?? 0,
          })),
    ),
    [code, pick] = useState(sku),
    [qty, count] = useState("1"),
    [adding, show] = useState(!items.length);
  const p = store.products.find((p) => p.sku === code && !p.archived),
    n = /^\d+$/.test(qty) ? Number(qty) : 0;
  function add() {
    if (!p || !n) return fail("Informe uma quantidade inteira maior que zero.");
    set(
      items.some((i) => i.sku === p.sku)
        ? items.map((i) => (i.sku === p.sku ? { ...i, qty: i.qty + n } : i))
        : [...items, { sku: p.sku, qty: n, price: p.price }],
    );
    pick("");
    count("1");
    show(false);
    fail("");
  }
  const back = !!items.length && (
    <Button
      secondary
      title="Voltar ao pedido"
      onPress={() => {
        show(false);
        pick("");
        fail("");
      }}
    />
  );
  const picker = usePicker(adding && !p, {
    footer: back,
    pick: (x) => pick(x.sku),
  });
  return (
    <Screen
      body={picker.body}
      title="Novo pedido"
      form
      empty="Nenhum produto cadastrado"
    >
      <Input
        label="Cliente"
        value={customer}
        placeholder="Nome do cliente"
        onChangeText={(v) => {
          name(v);
          fail("");
        }}
      />
      {!!items.length && (
        <Lines
          items={items}
          remove={(i) => {
            set(items.filter((_, j) => i !== j));
            if (items.length === 1) show(true);
          }}
        />
      )}
      {adding ? (
        <>
          <T v="heading">Produto</T>
          {p ? (
            <>
              <Panel>
                <Row last onPress={() => pick("")}>
                  <ProductName p={p} />
                </Row>
              </Panel>
              <Quantity value={qty} set={count} />
              <Note error>{error}</Note>
              <Button
                title={"Adicionar · " + money(n * p.price)}
                onPress={add}
              />
            </>
          ) : (
            picker.controls
          )}
          {p && back}
        </>
      ) : (
        <>
          <Button
            secondary
            title="Adicionar produto"
            onPress={() => show(true)}
          />
          <Note>
            O pedido fica pendente. A confirmação dá baixa no estoque.
          </Note>
          <Note error>{error}</Note>
          <Button
            disabled={busy}
            title="Salvar pedido"
            onPress={() =>
              save(
                items[0].sku,
                { type: "novo", customer, items },
                "Pedido salvo",
                (id) => router.replace("/pedido?id=" + id),
              )
            }
          />
        </>
      )}
    </Screen>
  );
}
