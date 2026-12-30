import { Cell, feed, InlineList, type Body } from "./list";
import {
  useEffect,
  memo,
  useCallback,
  useMemo,
  useDeferredValue,
  useRef,
  useLayoutEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Search from "lucide-react-native/icons/search";
import ScanBarcode from "lucide-react-native/icons/scan-barcode";
import Trash2 from "lucide-react-native/icons/trash-2";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";

import {
  useSession,
  useToday,
  useProducts,
  useCommit,
  useQueue,
} from "@/data/context";
import { attentionOf, eventKey } from "@/data/sync";
import {
  available,
  normalize,
  searchKey,
  search,
  money,
  total,
  type Action,
} from "@/data/inventory";
import type { Product, Line } from "@/data/fixtures";
import { Back, Sync, Load } from "./controls";
import { Bottle } from "./art";
import {
  T,
  Tap,
  Button,
  Input,
  Row,
  State,
  Page,
  Note,
  ui,
  s,
  r,
  useColors,
} from "./ui";

/** Tela aberta por "Corrigir": o lançamento recusado que ela substitui ao salvar (useSave). */
export function useCorrection() {
  const { corrigir } = useLocalSearchParams(),
    queue = useQueue();
  return useState(() =>
    attentionOf(queue).find((e) => eventKey(e) === corrigir),
  )[0];
}
function Refused() {
  const e = useCorrection();
  return e ? (
    <Note error>{"Lançamento recusado. " + e.attention}</Note>
  ) : null;
}
export function Screen({
  title,
  children,
  tab,
  form,
  empty,
  body,
  emptyAction,
  back,
}: {
  title: string;
  children: ReactNode;
  tab?: boolean;
  form?: boolean;
  empty: string;
  body?: Body;
  emptyAction?: ReactNode;
  back?: () => void;
}) {
  const c = useColors(),
    { estado } = useLocalSearchParams(),
    { canMove } = useSession();
  const list =
    estado === "vazio" ||
    estado === "erro" ||
    (form && !canMove)
      ? undefined
      : body;
  return (
    <Page body={list}>
      <View
        style={[
          ui.column,
          list && { marginBottom: s.md },
          form && { width: "100%", maxWidth: s.form, alignSelf: "center" },
        ]}
      >
        <View style={ui.between}>
          {tab ? (
            <T v="title" style={ui.grow}>
              {title}
            </T>
          ) : back ? (
            <Tap onPress={back}>
              <T color={c.accent} v="strong">
                Voltar
              </T>
            </Tap>
          ) : (
            <Back />
          )}
          <Sync />
        </View>
        {!tab && <T v="title">{title}</T>}
        {form && <Refused />}
        <Load name={title.toLowerCase()}>
          {form && !canMove ? (
            <State
              title="Somente leitura"
              body="Seu perfil permite consultar o estoque e os pedidos."
            />
          ) : estado === "vazio" ? (
            <>
              <State title={empty} />
              {emptyAction}
            </>
          ) : (
            children
          )}
        </Load>
      </View>
    </Page>
  );
}
export function Panel({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[ui.panel, { backgroundColor: c.surface }]}>{children}</View>
  );
}
export { Note };
export function Password(props: ComponentProps<typeof Input>) {
  const c = useColors(),
    [show, toggle] = useState(false);
  const Icon = show ? EyeOff : Eye;
  return (
    <Input
      icon={LockKeyhole}
      secureTextEntry={!show}
      autoCapitalize="none"
      autoCorrect={false}
      end={
        <Tap
          style={ui.center}
          label={(show ? "Ocultar " : "Mostrar ") + props.label?.toLowerCase()}
          onPress={() => toggle(!show)}
        >
          <Icon size={s.page} color={c.secondary} />
        </Tap>
      }
      {...props}
    />
  );
}
export function Choice({
  options,
  value,
  select,
}: {
  options: string[];
  value: string;
  select: (v: string) => void;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: s.sm }}>
      {options.map((o) => (
        <Tap
          key={o}
          selected={o === value}
          onPress={() => select(o)}
          style={{
            paddingHorizontal: s.md,
            borderRadius: r.button,
            borderWidth: 1,
            borderColor: o === value ? c.accent : c.field,
            backgroundColor: o === value ? c.tint : c.surface,
          }}
        >
          <T
            v="label"
            style={
              o === value ? { textDecorationLine: "underline" } : undefined
            }
            color={o === value ? c.accent : c.ink}
          >
            {o}
          </T>
        </Tap>
      ))}
    </View>
  );
}
export function ProductName({ p }: { p: Product }) {
  return (
    <>
      <Bottle shape={p.shape} />
      <View style={ui.grow}>
        <T v="strong">{p.name}</T>
        <Note>
          {p.brand} · SKU {p.sku}
        </Note>
      </View>
    </>
  );
}
export function usePicker(
  enabled: boolean,
  {
    pick,
    footer,
    scan = false,
  }: {
    pick: (p: Product) => void;
    footer?: ReactNode;
    scan?: boolean;
  },
) {
  const c = useColors(),
    store = { products: useProducts() },
    [q, set] = useState(""),
    [camera, show] = useState(false),
    [error, fail] = useState(""),
    [CameraView, setView] = useState<typeof import("expo-camera").CameraView>();
  const term = useDeferredValue(q);
  const onPick = useRef(pick);
  useLayoutEffect(() => {
    onPick.current = pick;
  }, [pick]);
  const select = useCallback((p: Product) => onPick.current(p), []);
  useEffect(() => {
    if (!enabled) {
      set("");
      show(false);
      fail("");
    }
  }, [enabled]);
  const products = useMemo(
      () => (enabled ? store.products.filter((p) => !p.archived) : []),
      [store.products, enabled],
    ),
    items = useMemo(() => {
      const key = normalize(term);
      return key
        ? products.filter((p) => searchKey(p).includes(key))
        : products;
    }, [products, term]);
  function find(data: string) {
    show(false);
    const p = products.find((p) => p.sku === data.trim());
    if (p) pick(p);
    else {
      set(data);
      fail("Código não encontrado. Confira o SKU ou busque pelo nome.");
    }
  }
  const render = useCallback(
    ({ item, index }: { item: Product; index: number }) => (
      <PickRow
        p={item}
        pick={select}
        first={index === 0}
        last={index === items.length - 1}
      />
    ),
    [select, items.length],
  );
  return {
    body:
      enabled && !camera ? feed(items, productId, render, footer) : undefined,
    controls: (
      <>
        <Input
          icon={Search}
          placeholder="Buscar por SKU ou nome"
          value={q}
          onChangeText={(v) => {
            set(v);
            fail("");
          }}
          onSubmitEditing={() => {
            const hits =
              q === term ? items : products.filter((p) => search(p, q));
            if (hits.length === 1) pick(hits[0]);
          }}
          end={
            scan ? (
              <Tap
                label="Ler código com a câmera"
                style={ui.center}
                onPress={async () => {
                  fail("");
                  if (camera) return show(false);
                  try {
                    const mod = await import("expo-camera");
                    if (
                      (await mod.Camera.requestCameraPermissionsAsync()).granted
                    ) {
                      setView(() => mod.CameraView);
                      show(true);
                    } else
                      fail(
                        "Libere a câmera nas configurações ou digite o SKU.",
                      );
                  } catch {
                    fail("Câmera indisponível. Digite o SKU.");
                  }
                }}
              >
                <ScanBarcode color={c.accent} />
              </Tap>
            ) : undefined
          }
        />
        {camera && CameraView && (
          <>
            <Note>Aponte a câmera para o código do SKU.</Note>
            <CameraView
              style={{ height: s.art }}
              barcodeScannerSettings={{
                barcodeTypes: ["qr", "code128", "code39", "ean13", "ean8"],
              }}
              onMountError={() => {
                show(false);
                fail("Câmera indisponível. Digite o SKU.");
              }}
              onBarcodeScanned={({ data }) => find(data)}
            />
            <Button
              secondary
              title="Fechar câmera"
              onPress={() => show(false)}
            />
          </>
        )}
        <Note error>{error}</Note>
        {!camera && !items.length && (
          <State
            title="Nenhum produto encontrado"
            body="Tente outro nome ou SKU."
          />
        )}
      </>
    ),
  };
}
const productId = (p: Product) => p.sku;
const PickRow = memo(function PickRow({
  p,
  pick,
  first,
  last,
}: {
  p: Product;
  pick: (p: Product) => void;
  first: boolean;
  last: boolean;
}) {
  useToday();
  return (
    <View style={{ maxWidth: s.form, width: "100%", alignSelf: "center" }}>
      <Cell first={first} last={last}>
        <Row last={last} onPress={() => pick(p)}>
          <ProductName p={p} />
          <T v="label">{available(p)} un.</T>
        </Row>
      </Cell>
    </View>
  );
});
export function Quantity({
  value,
  set,
}: {
  value: string;
  set: (v: string) => void;
}) {
  return (
    <Input
      label="Quantidade"
      keyboardType="number-pad"
      inputMode="numeric"
      value={value}
      onChangeText={(v) => set(v)}
      maxLength={9}
    />
  );
}
export function useSave() {
  const commit = useCommit(),
    { corrigir } = useLocalSearchParams(),
    [error, fail] = useState(""),
    [busy, set] = useState(false);
  async function save(
    sku: string,
    a: Action,
    message: string,
    done: (id: number) => void,
  ) {
    if (busy) return;
    set(true);
    fail("");
    try {
      const id = await commit(
        sku,
        a,
        message,
        corrigir ? String(corrigir) : undefined,
      );
      done(id);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
    }
  }
  return { save, error, fail, busy };
}
export function Lines({
  items,
  remove,
}: {
  items: Line[];
  remove?: (i: number) => void;
}) {
  const store = { products: useProducts() },
    c = useColors();
  return (
    <Panel>
      <InlineList items={items} id={(l) => l.sku}>
        {(l, i) => {
          const p = store.products.find((p) => p.sku === l.sku)!;
          return (
            <Row>
              <View style={ui.grow}>
                <T v="strong">{p.name}</T>
                <Note>SKU {l.sku}</Note>
                <Note>
                  {l.qty} × {money(l.price)}
                </Note>
              </View>
              <T v="label">{money(l.qty * l.price)}</T>
              {remove && (
                <Tap
                  label={"Remover " + p.name}
                  onPress={() => remove(i)}
                  style={ui.center}
                >
                  <Trash2 color={c.danger[1]} size={s.page} />
                </Tap>
              )}
            </Row>
          );
        }}
      </InlineList>
      <Row last>
        <T v="strong" style={ui.grow}>
          Total
        </T>
        <T v="heading">{money(total(items))}</T>
      </Row>
    </Panel>
  );
}
export function leave() {
  if (router.canGoBack()) router.back();
  else router.replace("/estoque");
}
