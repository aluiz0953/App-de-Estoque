import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { InlineList } from "@/theme/list";
import { useLocalSearchParams, router } from "expo-router";
import {
  useToday,
  useProducts,
  useOrders,
  useMovements,
  useSession,
  useNetwork,
} from "@/data/context";
import { api } from "@/data/server";
import { statusIn } from "@/data/sync";
import {
  advance,
  contactProblem,
  nextStep,
  orderDetails,
  saveContact,
  type Contact,
  type OrderDetails,
} from "@/data/orders";
import { DEMO } from "@/data/config";
import { findOrder } from "@/data/sync";
import { examples } from "@/data/fixtures";
import { movementId, available } from "@/data/inventory";
import { Screen, Lines, Note, useSave } from "@/theme/flows";
import { Button, Input, T, Pill, State, s } from "@/theme/ui";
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
  const o = id ? findOrder(list, Number(id)) : list[0];
  const server = useServerOrder(exemplo ? undefined : o?.sid, o?.status);
  // Enviado e entregue só o servidor muda; antes disso vale o aparelho (pode haver confirmação na fila).
  const remote = server.info && statusIn(server.info.status);
  const status =
    remote === "Enviado" || remote === "Entregue" ? remote : o?.status;
  const pending = status === "Pendente",
    confirmed = !!status && !pending && status !== "Cancelado";
  const step =
    canMove && confirmed && server.info
      ? nextStep(server.info.status)
      : undefined;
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
            {status}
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
                  (m) => !!m.orderId && [o.id, o.ref].includes(m.orderId),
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
          <Note error>{server.error}</Note>
          <Note live>{server.done}</Note>
          {step && (
            <Button
              title={server.busy ? "Salvando…" : step.title}
              disabled={server.busy}
              onPress={() => server.move(step)}
            />
          )}
          {server.offline ? (
            <Note>
              Conecte-se para ver os dados do cliente e atualizar o envio.
            </Note>
          ) : (
            server.info && (
              <Client
                key={server.info.cliente.id}
                client={server.info.cliente}
                editable={canMove}
              />
            )
          )}
        </>
      )}
    </Screen>
  );
}

/** O pedido como está no servidor. Sem conexão, na demonstração ou antes do envio, não há o que mostrar. */
function useServerOrder(sid?: number, local?: string) {
  const { offline, syncState, refresh } = useNetwork();
  const [loaded, load] = useState<{ sid: number; data: OrderDetails }>(),
    [error, fail] = useState(""),
    [unread, failRead] = useState(""),
    [done, finish] = useState(""),
    [busy, work] = useState(false),
    [version, reload] = useState(0);
  const on = !DEMO && !offline && !!sid;
  useEffect(() => {
    if (!on || syncState === "syncing") return;
    let current = true;
    orderDetails(api, sid!).then(
      (data) => {
        if (!current) return;
        failRead("");
        load({ sid: sid!, data });
      },
      (e) => current && failRead((e as Error).message),
    );
    return () => {
      current = false;
    };
  }, [on, sid, local, syncState, version]);
  async function move(step: NonNullable<ReturnType<typeof nextStep>>) {
    if (busy) return;
    work(true);
    fail("");
    finish("");
    try {
      await advance(api, sid!, step.to);
      finish(step.done);
      void refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
      reload((v) => v + 1);
    }
  }
  return {
    offline: !DEMO && offline && !!sid,
    info: on && loaded?.sid === sid ? loaded!.data : undefined,
    error: error || (on ? unread : ""),
    done,
    busy,
    move,
  };
}
function Client({
  client,
  editable,
}: {
  client: OrderDetails["cliente"];
  editable: boolean;
}) {
  const [form, type] = useState<Contact>({
      telefone: client.telefone ?? "",
      email: client.email ?? "",
      endereco: client.endereco ?? "",
    }),
    [error, fail] = useState(""),
    [done, finish] = useState(""),
    [busy, work] = useState(false);
  const field = (k: keyof Contact) => ({
    value: form[k],
    onChangeText: (v: string) => {
      finish("");
      type((f) => ({ ...f, [k]: v }));
    },
  });
  async function save() {
    if (busy) return;
    const problem = contactProblem(form);
    fail(problem);
    if (problem) return;
    work(true);
    try {
      await saveContact(api, client.id, form);
      finish("Dados do cliente salvos.");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <View style={{ width: "100%", maxWidth: s.form, gap: s.md }}>
      <T v="heading">Dados do cliente</T>
      {!editable ? (
        <>
          <Note>Telefone: {form.telefone || "não informado"}</Note>
          <Note>E-mail: {form.email || "não informado"}</Note>
          <Note>Endereço: {form.endereco || "não informado"}</Note>
        </>
      ) : (
        <>
          <Input
            label="Telefone"
            inputMode="tel"
            keyboardType="phone-pad"
            maxLength={20}
            {...field("telefone")}
          />
          <Input
            label="E-mail"
            inputMode="email"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={100}
            {...field("email")}
          />
          <Input label="Endereço" maxLength={255} {...field("endereco")} />
          <Note error>{error}</Note>
          <Note live>{done}</Note>
          <Button
            secondary
            title={busy ? "Salvando…" : "Salvar dados do cliente"}
            disabled={busy}
            onPress={save}
          />
        </>
      )}
    </View>
  );
}
