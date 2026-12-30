import { Presence } from "@/theme/ui";
import { InlineList } from "@/theme/list";
import { View } from "react-native";
import { useMemo, useState } from "react";
import { usePreventRemove, useLocalSearchParams } from "expo-router";
import { useProducts, useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import { examples, type Receipt, type Product } from "@/data/fixtures";
import { change, date, money, total } from "@/data/inventory";
import { receiptOf } from "@/data/sync";
import {
  Screen,
  usePicker,
  Quantity,
  Panel,
  Note,
  ProductName,
  useSave,
  useCorrection,
  leave,
} from "@/theme/flows";
import { Button, Sheet, T, Input, Row, ui } from "@/theme/ui";

export default function Entry() {
  const { sku, etapa: step } = useLocalSearchParams(),
    etapa = DEMO && step, // romaneio de exemplo: nunca no app de verdade
    store = { products: useProducts() },
    { role } = useSession(),
    { error, fail, busy, save } = useSave();
  const product = (code: string) =>
    store.products.find((p) => p.sku === code && !p.archived);
  const { sampleReceipt } = useMemo(
    () => examples(store.products),
    [store.products],
  );
  const example = etapa === "editar" ? sampleReceipt[0] : undefined;
  const refused = useCorrection();
  const [editing, edit] = useState<number | undefined>(example ? 0 : undefined),
    [items, set] = useState<Receipt[]>(
      etapa === "revisao" || example
        ? sampleReceipt
        : refused
          ? receiptOf(refused)
          : [],
    ),
    [review, show] = useState(etapa === "revisao" || !!refused),
    [p, pick] = useState(product(example?.sku ?? String(sku))),
    [code, setCode] = useState(example?.lot.code ?? ""),
    [expiry, setExpiry] = useState(example ? date(example.lot.expiry) : ""),
    [qty, setQty] = useState(example ? String(example.lot.qty) : ""),
    [cost, setCost] = useState(p?.cost.toFixed(2).replace(".", ",") ?? "");
  const [discard, ask] = useState<(() => void) | undefined>();
  const [finished, finish] = useState(false);
  const unblock = usePreventRemove(
    !finished && !!(items.length || code || qty || expiry),
    ({ repeat }) => ask(() => repeat),
  );
  function exitDraft(action: () => void) {
    finish(true);
    unblock();
    action();
  }
  function choose(item?: Product) {
    edit(undefined);
    pick(item);
    show(false);
    fail("");
    setQty("");
    setCode("");
    setExpiry("");
    setCost(item?.cost.toFixed(2).replace(".", ",") ?? "");
  }
  function add() {
    if (!p) return;
    const lot = {
      code: code.trim().toUpperCase(),
      expiry: expiry.split("/").reverse().join("-"),
      qty: /^\d+$/.test(qty) ? Number(qty) : 0,
      cost: /^\d+([.,]\d{1,2})?$/.test(cost)
        ? Number(cost.replace(",", "."))
        : 0,
    };
    const row = { sku: p.sku, lot };
    const next =
      editing === undefined
        ? [...items, row]
        : items.map((x, i) => (i === editing ? row : x));
    try {
      change(
        { ...store, movements: [], queue: [], orders: [] },
        {
          sku: p.sku,
          action: { type: "romaneio", items: next },
          at: Date.now(),
          by: "",
        },
        role,
      );
      set(next);
      choose();
      show(true);
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const amount = total(
    items.map(({ sku, lot }) => ({ sku, qty: lot.qty, price: lot.cost })),
  );
  const picker = usePicker(!review && !p, { scan: true, pick: choose });
  return (
    <Screen
      body={picker.body}
      key={review ? "review" : (p?.sku ?? "pick")}
      form
      title={review ? "Revisar romaneio" : "Entrada de romaneio"}
      empty={review ? "Nenhum lote para conferir" : "Nenhum produto cadastrado"}
      back={
        review
          ? () => ask(() => leave)
          : p
            ? () => {
                choose();
                show(items.length > 0);
              }
            : items.length
              ? () => show(true)
              : undefined
      }
    >
      {review ? (
        <>
          <Note>
            Confira as quantidades e validades antes de atualizar o estoque.
          </Note>
          <Panel>
            <InlineList items={items} id={(r) => r.sku + "-" + r.lot.code}>
              {({ sku, lot }, i) => (
                <Row
                  onPress={() => {
                    choose(product(sku));
                    setCode(lot.code);
                    setExpiry(date(lot.expiry));
                    setQty(String(lot.qty));
                    setCost(lot.cost.toFixed(2).replace(".", ","));
                    edit(i);
                  }}
                >
                  <View style={ui.grow}>
                    <T v="strong">{product(sku)?.name ?? sku}</T>
                    <Note>
                      SKU {sku} · Lote {lot.code} · {date(lot.expiry)}
                    </Note>
                    <Note>
                      {lot.qty} × {money(lot.cost)}
                    </Note>
                  </View>
                  <T v="label">{money(lot.cost * lot.qty)}</T>
                </Row>
              )}
            </InlineList>
            <Row last>
              <T style={ui.grow} v="strong">
                {items.reduce((sum, i) => sum + i.lot.qty, 0)} un.
              </T>
              <T v="heading">{money(amount)}</T>
            </Row>
          </Panel>
          <Note>Toque em um lote para corrigir ou remover.</Note>
          <Button
            title="Adicionar outro produto"
            secondary
            onPress={() => choose()}
          />
          <Note error>{error}</Note>
          <Button
            disabled={busy}
            title="Confirmar entrada"
            onPress={() =>
              save(
                items[0].sku,
                { type: "romaneio", items },
                "Romaneio recebido",
                () => exitDraft(leave),
              )
            }
          />
        </>
      ) : p ? (
        <>
          <Panel>
            <Row last onPress={() => choose()}>
              <ProductName p={p} />
            </Row>
          </Panel>
          <Input
            label="Código do lote"
            value={code}
            autoCapitalize="characters"
            onChangeText={setCode}
          />
          <Input
            label="Validade"
            placeholder="DD/MM/AAAA"
            keyboardType="number-pad"
            value={expiry}
            onChangeText={(v) =>
              setExpiry(
                v
                  .replace(/\D/g, "")
                  .slice(0, 8)
                  .replace(/^(\d{2})(\d)/, "$1/$2")
                  .replace(/^(\d{2}\/\d{2})(\d)/, "$1/$2"),
              )
            }
          />
          <Quantity value={qty} set={setQty} />
          <Input
            label="Custo por unidade (R$)"
            value={cost}
            keyboardType="decimal-pad"
            onChangeText={setCost}
          />
          <Note error>{error}</Note>
          <Button
            title={
              editing === undefined ? "Adicionar ao romaneio" : "Salvar lote"
            }
            onPress={add}
          />
          {editing !== undefined && (
            <Button
              secondary
              title="Remover lote"
              onPress={() => {
                set(items.filter((_, i) => i !== editing));
                choose();
                show(items.length > 1);
              }}
            />
          )}
        </>
      ) : (
        <>
          {!!items.length && (
            <Button
              secondary
              title={"Revisar romaneio · " + money(amount)}
              onPress={() => show(true)}
            />
          )}
          {picker.controls}
        </>
      )}
      <Presence>
        {discard && (
          <Sheet
            title={refused ? "Sair da correção?" : "Descartar romaneio?"}
            close={() => ask(undefined)}
          >
            <T>
              {refused
                ? "Suas mudanças serão perdidas. O lançamento recusado continua na lista de sincronização."
                : "Os dados desta entrada serão perdidos. O estoque não vai mudar."}
            </T>
            <Button
              title="Continuar conferindo"
              onPress={() => ask(undefined)}
            />
            <Button
              secondary
              title={refused ? "Sair sem corrigir" : "Descartar e sair"}
              onPress={() => exitDraft(discard)}
            />
          </Sheet>
        )}
      </Presence>
    </Screen>
  );
}
