import { Presence } from "@/theme/ui";
import { InlineList } from "@/theme/list";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import CloudCheck from "lucide-react-native/icons/cloud-check";
import CloudOff from "lucide-react-native/icons/cloud-off";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import ArrowDownLeft from "lucide-react-native/icons/arrow-down-left";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import ShoppingBag from "lucide-react-native/icons/shopping-bag";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import {
  toLogin,
  useQueue,
  useNetwork,
  useSession,
  useCommit,
} from "@/data/context";
import { DEMO } from "@/data/config";

import { type Product } from "@/data/fixtures";
import {
  T,
  Tap,
  Row,
  Input,
  Button,
  Sheet,
  State,
  ui,
  s,
  r,
  useColors,
} from "./ui";
export function Sync() {
  const { sync } = useLocalSearchParams();
  const c = useColors(),
    [open, set] = useState(sync === "detalhes"),
    [leaving, ask] = useState(false),
    store = { queue: useQueue() },
    { offline, syncState, discard, retry } = useNetwork(),
    { account, role } = useSession();
  // fila: pendentes (ainda vão subir) + "atenção" (o servidor recusou; ficam aqui até alguém descartar)
  const attention = store.queue.filter((e) => e.attention),
    q = store.queue.length - attention.length,
    failed = !DEMO && syncState === "error";
  const Icon = offline
      ? CloudOff
      : attention.length || failed
        ? CloudOff
        : q
          ? RefreshCw
          : CloudCheck,
    color = offline || attention.length || failed ? c.warning[1] : c.accent;
  const status = offline
    ? "Sem conexão"
    : attention.length
      ? "Precisa de atenção"
      : failed
        ? "Falha ao sincronizar"
        : q || syncState === "syncing"
          ? "Sincronizando"
          : "Sincronizado";
  return (
    <>
      <Tap style={[ui.row, { gap: s.sm }]} onPress={() => set(true)}>
        <Icon color={color} size={s.page} />
        <T v="label" color={color}>
          {status}
          {q + attention.length ? " · " + (q + attention.length) : ""}
        </T>
      </Tap>
      <Presence>
        {open && (
          <Sheet title={status} close={() => set(false)}>
            <T>
              {q
                ? q === 1
                  ? "1 alteração na fila."
                  : q + " alterações na fila."
                : "Nenhuma alteração pendente."}
            </T>
            <T v="meta" color={c.secondary}>
              {offline
                ? "Os lançamentos ficam neste aparelho até a conexão voltar. "
                : failed
                  ? "Não foi possível falar com o servidor. Tentamos de novo sozinhos. "
                  : ""}
              {DEMO
                ? "Na demonstração, a sincronização é simulada neste aparelho."
                : ""}
            </T>
            {attention.length > 0 && (
              <T v="meta" color={c.warning[1]}>
                {attention.length === 1
                  ? "1 lançamento foi recusado pelo servidor. Confira o saldo e lance de novo se precisar."
                  : attention.length +
                    " lançamentos foram recusados pelo servidor. Confira o saldo e lance de novo se precisar."}
              </T>
            )}
            {store.queue.length > 0 && (
              <View>
                <InlineList items={store.queue} id={(e) => String(e.at) + e.action.type}>
                  {(e) => (
                    <Row>
                      <T v="meta">
                        {
                          {
                            romaneio: "Entrada de romaneio",
                            novo: "Novo pedido",
                            confirmar: "Confirmar pedido",
                            cancelar: "Cancelar pedido",
                            ...labels,
                          }[e.action.type]
                        }{" "}
                        ·{" "}
                        {e.action.type === "romaneio" ||
                        e.action.type === "novo"
                          ? e.action.items.length + " item(ns)"
                          : "SKU " + e.sku}
                        {e.attention ? " · " + e.attention : ""}
                      </T>
                    </Row>
                  )}
                </InlineList>
              </View>
            )}
            <T v="strong">
              {account || "Ana"} ·{" "}
              {
                {
                  ADMIN: "Administração",
                  MANAGER: "Gerência",
                  OPERATOR: "Operação",
                  AUDITOR: "Auditoria",
                }[role]
              }
            </T>
            {!DEMO && !offline && (failed || attention.length > 0) && (
              <Button
                title={attention.length ? "Descartar recusados" : "Tentar agora"}
                secondary
                onPress={() => (attention.length ? discard() : retry())}
              />
            )}
            <Button
              title="Sair da conta"
              secondary
              onPress={() => {
                set(false);
                ask(true);
              }}
            />
          </Sheet>
        )}
      </Presence>
      <Presence>
        {leaving && <ConfirmLogout close={() => ask(false)} />}
      </Presence>
    </>
  );
}
// Único caminho para sair da conta. Fecha também quando o logout é recusado, para o aviso aparecer.
export function ConfirmLogout({ close }: { close: () => void }) {
  const { logout } = useSession(),
    [busy, set] = useState(false);
  async function leave() {
    set(true);
    try {
      if (await logout()) toLogin();
    } finally {
      close();
    }
  }
  return (
    <Sheet title="Sair da conta?" close={() => !busy && close()}>
      <T>Para entrar de novo, você vai precisar do seu usuário e senha.</T>
      <Button title="Continuar conectado" disabled={busy} onPress={close} />
      <Button
        secondary
        title={busy ? "Saindo…" : "Sair da conta"}
        disabled={busy}
        onPress={leave}
      />
    </Sheet>
  );
}
export function Back() {
  const c = useColors();
  return (
    <Tap
      label="Voltar"
      style={[ui.row, { gap: s.x }]}
      onPress={() =>
        router.canGoBack() ? router.back() : router.replace("/estoque")
      }
    >
      <ChevronLeft color={c.accent} />
      <T color={c.accent} v="strong">
        Voltar
      </T>
    </Tap>
  );
}
export function Load({
  children,
  name,
}: {
  children: ReactNode;
  name: string;
}) {
  const { estado } = useLocalSearchParams();
  return estado === "erro" ? (
    <State
      title={"Não foi possível carregar " + name}
      body="Confira a conexão e tente de novo."
      retry={() => router.setParams({ estado: "normal" })}
    />
  ) : (
    children
  );
}
export const labels = {
  entrada: "Entrada de romaneio",
  retirar: "Retirar",
  pedido: "Novo pedido",
  editar: "Editar produto",
  arquivar: "Arquivar produto",
};
export type Mode = keyof typeof labels;
const icons = {
  entrada: ArrowDownLeft,
  retirar: ArrowUpRight,
  pedido: ShoppingBag,
};
export function Actions({
  sku,
  disabled = false,
}: {
  sku?: string;
  disabled?: boolean;
}) {
  const c = useColors(),
    { canMove } = useSession();
  if (!canMove) return null;
  return (
    <View style={{ flexDirection: "row", gap: s.sm }}>
      {(["entrada", "retirar", "pedido"] as const).map((a) => {
        const Icon = icons[a],
          primary = a === "entrada",
          color = primary ? c.on : a === "retirar" ? c.rose : c.accent;
        return (
          <Tap
            key={a}
            onPress={() =>
              router.push({
                pathname: a === "pedido" ? "/novo-pedido" : "/" + a,
                params: sku ? { sku } : {},
              })
            }
            disabled={disabled && a === "retirar"}
            style={[
              ui.grow,
              ui.center,
              {
                gap: s.sm,
                borderRadius: r.panel,
                paddingVertical: s.lg,
                paddingHorizontal: s.x,
                backgroundColor: primary ? c.accent : c.surface,
              },
            ]}
          >
            <Icon color={color} size={s.xl} />
            <T
              v="label"
              style={{ textAlign: "center" }}
              color={primary ? c.on : c.ink}
            >
              {labels[a]}
            </T>
          </Tap>
        );
      })}
    </View>
  );
}

export function Operation({
  mode,
  close,
  item: p,
}: {
  mode: "editar" | "arquivar";
  close: () => void;
  item: Product;
}) {
  const c = useColors(),
    commit = useCommit(),
    [price, setPrice] = useState(p.price.toFixed(2).replace(".", ",")),
    [min, setMin] = useState(String(p.min)),
    [error, fail] = useState("");
  async function submit() {
    try {
      await commit(
        p.sku,
        mode === "editar"
          ? {
              type: mode,
              price: Number(price.replace(",", ".")),
              min: min ? Number(min) : NaN,
            }
          : { type: mode },
        mode === "editar" ? "Produto atualizado" : "Produto arquivado",
      );
      close();
      if (mode === "arquivar") router.replace("/estoque");
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <Sheet title={labels[mode]} close={close}>
      <T v="strong">{p.name}</T>
      {mode === "arquivar" ? (
        <T>O produto vai sair da lista de estoque. O histórico será mantido.</T>
      ) : (
        <>
          <Input
            label="Estoque mínimo"
            keyboardType="number-pad"
            value={min}
            onChangeText={setMin}
          />
          <Input
            label="Preço de venda (R$)"
            keyboardType="decimal-pad"
            value={price}
            onChangeText={setPrice}
          />
        </>
      )}
      {!!error && <T color={c.danger[1]}>{error}</T>}
      <Button
        title={mode === "editar" ? "Salvar alterações" : labels[mode]}
        onPress={submit}
      />
    </Sheet>
  );
}
