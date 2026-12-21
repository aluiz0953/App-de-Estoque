import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  View,
  StyleSheet,
  type DimensionValue,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withRepeat,
  withTiming,
  cancelAnimation,
  type SharedValue,
} from "react-native-reanimated";
import { r, s, ui, useColors } from "./tokens";
import { Cell, feed } from "./list";

const Phase = createContext<SharedValue<number> | null>(null);
export function Reveal({
  busy,
  children,
  style,
}: {
  busy: boolean;
  children: ReactNode;
  style?: ViewStyle;
}) {
  const reduced = useReducedMotion(),
    phase = useSharedValue(0),
    opacity = useSharedValue(1);
  useEffect(() => {
    if (!busy || reduced) return;
    phase.set(withRepeat(withTiming(1, { duration: 1550 }), -1, false));
    return () => cancelAnimation(phase);
  }, [busy, reduced, phase]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  const wasBusy = useRef(busy);
  useLayoutEffect(() => {
    if (wasBusy.current && !busy && !reduced) {
      opacity.set(0);
      opacity.set(withTiming(1, { duration: 130 }));
    } else opacity.set(1);
    wasBusy.current = busy;
  }, [busy, reduced, opacity, wasBusy]);
  return (
    <Animated.View
      style={[style, fade]}
      accessible={busy || undefined}
      aria-busy={busy || undefined}
      accessibilityLabel={busy ? "Carregando…" : undefined}
      accessibilityState={busy ? { busy: true } : undefined}
    >
      <Phase.Provider value={busy && !reduced ? phase : null}>
        {children}
      </Phase.Provider>
    </Animated.View>
  );
}
function Shine({ phase }: { phase: SharedValue<number> }) {
  const c = useColors();
  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: phase.get() * 200 - 100 + "%" }],
  }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, ui.center, sweep]}>
      {[1, 0.65, 0.35].map((w) => (
        <View
          key={w}
          style={{
            position: "absolute",
            width: (w * 100 + "%") as DimensionValue,
            height: "100%",
            backgroundColor: c.canvas,
            opacity: 0.22,
          }}
        />
      ))}
    </Animated.View>
  );
}
export function Skeleton({
  w = "100%",
  h = s.lg,
  radius = r.small,
}: {
  w?: DimensionValue;
  h?: DimensionValue;
  radius?: number;
}) {
  const c = useColors(),
    phase = useContext(Phase);
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: w,
        height: h,
        borderRadius: radius,
        overflow: "hidden",
        backgroundColor: c.border,
      }}
    >
      {phase && <Shine phase={phase} />}
    </View>
  );
}
export function ButtonGhost() {
  return <Skeleton h={s.field} radius={r.button} />;
}
function Choices({ count = 3, h = s.touch }: { count?: number; h?: number }) {
  return (
    <View style={[ui.row, { gap: s.sm }]}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={ui.grow}>
          <Skeleton h={h} radius={h > s.touch ? r.panel : r.button} />
        </View>
      ))}
    </View>
  );
}
function Line({ kind = "", index = 0 }: { kind?: string; index?: number }) {
  const c = useColors(),
    cover = kind === "revistas",
    product = kind === "estoque",
    alert = kind === "alert";
  return (
    <View
      style={[
        ui.row,
        { paddingVertical: s.lg, borderBottomWidth: 1, borderColor: c.border },
      ]}
    >
      {cover ? (
        <Skeleton w={s.portrait} h={s.portrait * (index === 1 ? 1.5 : 1.41)} />
      ) : product || picker(kind) ? (
        <Skeleton w={s.thumb} h={s.thumb} />
      ) : alert ? (
        <Skeleton w={s.hero} h={s.hero} radius={r.round} />
      ) : null}
      <View style={[ui.grow, { gap: s.md }]}>
        {cover && <Skeleton w="35%" h={s.md} />}
        <Skeleton w={index % 2 ? "72%" : "88%"} />
        {!alert && <Skeleton w="58%" h={s.lg} />}
        {product && <Skeleton w={s.portrait} h={s.xl} radius={r.round} />}
      </View>
      <Skeleton w={cover ? s.page : s.hero} h={alert ? s.xl : s.lg} />
    </View>
  );
}
function Rows({ n, kind }: { n: number; kind?: string }) {
  const c = useColors();
  return (
    <View style={[ui.panel, { backgroundColor: c.surface }]}>
      {Array.from({ length: n }, (_, i) => (
        <Line key={i} kind={kind} index={i} />
      ))}
    </View>
  );
}
const picker = (route: string) =>
  ["entrada", "retirar", "novo-pedido"].includes(route);
const slots = Array.from({ length: 8 }, (_, i) => i);
export function ghostList(route: string) {
  return feed(
    route === "revistas" ? slots.slice(0, 4) : slots,
    (i) => "ghost-" + i,
    ({ item: i }) => (
      <>
        {route === "pedidos" && i === 0 && (
          <View style={{ paddingVertical: s.md }}>
            <Skeleton w="44%" h={s.xl} />
          </View>
        )}
        <View
          style={
            picker(route)
              ? { width: "100%", maxWidth: s.form, alignSelf: "center" }
              : undefined
          }
        >
          <Cell first={!i} last={i === (route === "revistas" ? 3 : 7)}>
            <Line kind={route} index={i} />
          </Cell>
        </View>
      </>
    ),
    null,
    () => "ghost",
  );
}
function Field() {
  return (
    <View style={{ gap: s.sm }}>
      <Skeleton w="38%" h={s.page} />
      <ButtonGhost />
    </View>
  );
}
function Content({
  route,
  list,
  review,
}: {
  route: string;
  list: boolean;
  review: boolean;
}) {
  const actions = <Choices h={84} />,
    heading = <Skeleton w="56%" h={29} />,
    button = <ButtonGhost />;
  switch (route) {
    case "hoje":
      return (
        <View>
          <Rows n={3} kind="alert" />
          <View style={ui.section}>
            {heading}
            {actions}
          </View>
          <View
            style={{
              marginTop: s.xl,
              height: s.touch,
              justifyContent: "center",
            }}
          >
            {heading}
          </View>
          {slots.slice(0, 4).map((i) => (
            <Line key={i} index={i} />
          ))}
        </View>
      );
    case "estoque":
      return (
        <View>
          {button}
          <View style={{ marginVertical: s.sm }}>
            <Choices />
          </View>
          <View style={{ height: 45, justifyContent: "center" }}>
            <Skeleton w="35%" />
          </View>
        </View>
      );
    case "produto":
      return (
        <>
          <View style={[ui.row, { marginVertical: s.md }]}>
            <Skeleton w={s.portrait} h={104} />
            <View style={[ui.grow, ui.column]}>
              <Skeleton h={s.section} />
              <Skeleton w="75%" />
              <Skeleton w="53%" />
              <Skeleton w="40%" />
            </View>
          </View>
          <Rows n={2} />
          {actions}
          {heading}
          <Rows n={3} />
        </>
      );
    case "mais":
      return (
        <>
          <Rows n={1} />
          {actions}
        </>
      );
    case "historico":
      return (
        <>
          <Choices />
          <View style={{ height: s.touch, justifyContent: "center" }}>
            <Skeleton w="68%" />
          </View>
        </>
      );
    case "pedidos":
      return button;
    case "revistas":
      return (
        <>
          {button}
          <Choices count={4} />
        </>
      );
    case "nova-revista":
      return (
        <>
          <Skeleton w="30%" />
          <Choices />
          <Field />
          <Field />
          {button}
        </>
      );
    case "entrada":
    case "retirar":
    case "novo-pedido":
      if (review)
        return (
          <>
            <Rows n={3} />
            {button}
            {button}
          </>
        );
      return (
        <>
          {route === "novo-pedido" && <Field />}
          {list ? (
            button
          ) : (
            <>
              <Rows n={1} />
              <Field />
              {route === "entrada" ? (
                <>
                  <Field />
                  <Field />
                  <Field />
                </>
              ) : route === "retirar" ? (
                <>
                  <Skeleton w="70%" />
                  <Choices />
                  <Choices />
                  <Rows n={2} />
                </>
              ) : null}
              {button}
            </>
          )}
        </>
      );
    case "pedido":
      return (
        <>
          <Skeleton w="32%" h={s.xl} />
          {heading}
          <Rows n={2} />
          <Rows n={1} />
          {button}
          {button}
        </>
      );
    case "movimentacao":
      return (
        <>
          <Rows n={2} />
          {heading}
          <Rows n={2} />
        </>
      );
    default:
      return heading;
  }
}
export function Outline({
  route,
  list = false,
  review = false,
}: {
  route: string;
  list?: boolean;
  review?: boolean;
}) {
  const tab = ["estoque", "pedidos", "revistas", "mais"].includes(route),
    home = route === "hoje";
  const form = picker(route);
  return (
    <View
      style={[
        ui.column,
        route === "estoque" && { gap: s.page },
        list && route !== "estoque" && { marginBottom: s.md },
        form && { width: "100%", maxWidth: s.form, alignSelf: "center" },
      ]}
    >
      <View style={[ui.between, { height: s.touch }]}>
        <Skeleton
          w={tab ? "42%" : s.logo}
          h={tab ? s.section : home ? s.hero : s.page}
        />
        <Skeleton w={s.logo} h={s.xl} />
      </View>
      {!tab && route !== "produto" && (
        <View
          style={{
            height: 41,
            justifyContent: "center",
            marginTop: home ? s.md : 0,
            marginBottom: home ? s.sm : 0,
          }}
        >
          <Skeleton w={home ? "25%" : "65%"} h={s.section} />
        </View>
      )}
      <Content route={route} list={list} review={review} />
    </View>
  );
}
