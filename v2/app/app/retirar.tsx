import { InlineList } from "@/theme/list";
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useToday, useProducts } from "@/data/context";
import { reasons, plan, date, candidates } from "@/data/inventory";
import {
  Screen,
  usePicker,
  Quantity,
  Panel,
  Note,
  ProductName,
  useSave,
  leave,
  Choice,
} from "@/theme/flows";
import { Button, Pill, T, Row, ui } from "@/theme/ui";

export default function Withdraw() {
  useToday();
  const { sku, estado, motivo, quantidade } = useLocalSearchParams(),
    store = { products: useProducts() },
    { save, busy, error, fail } = useSave();
  const [code, pick] = useState(sku),
    [qty, set] = useState(
      estado === "insuficiente" ? "999" : String(quantidade ?? 1),
    ),
    [reason, select] = useState(
      estado === "insuficiente"
        ? "Venda"
        : (reasons.find((r) => r === motivo) ?? ""),
    );
  const p = store.products.find((x) => x.sku === code && !x.archived);
  const n = /^\d+$/.test(qty) ? Number(qty) : 0;
  let warning = "",
    parts: ReturnType<typeof plan> = [];
  if (p)
    try {
      parts = plan(p, n, reason);
    } catch (e) {
      warning = (e as Error).message;
    }
  const reset = () => {
    pick("");
    set("1");
    select("");
    fail("");
  };
  const picker = usePicker(!p, { pick: (x) => pick(x.sku) });
  return (
    <Screen
      body={picker.body}
      form
      key={p?.sku}
      title="Retirar"
      empty="Nenhum produto cadastrado"
      back={p ? reset : undefined}
    >
      {!p ? (
        picker.controls
      ) : (
        <>
          <Panel>
            <Row last onPress={reset}>
              <ProductName p={p} />
            </Row>
          </Panel>
          <Quantity
            value={qty}
            set={(v) => {
              fail("");
              set(v);
            }}
          />
          <T v="label">Motivo da retirada (obrigatório)</T>
          <Choice
            options={reasons}
            value={reason}
            select={(v) => {
              select(v);
              fail("");
            }}
          />
          <Note error>{warning || error}</Note>
          {!!parts.length && (
            <>
              <T v="strong">
                {reason === "Vencido"
                  ? "Lotes vencidos para descarte"
                  : "Lotes por ordem de validade"}
              </T>
              <Panel>
                <InlineList items={parts} id={(p) => p.code}>
                  {({ code, qty }, i) => {
                    const lot = candidates(p, reason).find(
                      (l) => l.code === code,
                    )!;
                    return (
                      <Row last={i === parts.length - 1}>
                        <View style={ui.grow}>
                          <T v="label">{code}</T>
                          {i === 0 && parts.length > 1 && (
                            <Pill tone="success">Sai primeiro</Pill>
                          )}
                          <Note>
                            {reason === "Vencido" ? "Venceu em " : "Vence em "}
                            {date(lot.expiry)}
                          </Note>
                        </View>
                        <T v="strong">
                          {qty} de {lot.qty} un.
                        </T>
                      </Row>
                    );
                  }}
                </InlineList>
              </Panel>
            </>
          )}
          <Button
            disabled={busy || !!warning}
            title="Confirmar retirada"
            onPress={() =>
              reason
                ? save(
                    p.sku,
                    { type: "retirar", qty: n, reason },
                    "Retirada registrada",
                    leave,
                  )
                : fail("Escolha o motivo da retirada.")
            }
          />
        </>
      )}
    </Screen>
  );
}
