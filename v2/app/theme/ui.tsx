import {
  useRoute,
  useGlobalSearchParams,
  useLocalSearchParams,
  usePathname,
} from "expo-router";
import { Outline, Skeleton, ghostList, Reveal, ButtonGhost } from "./Skeleton";
import type { Body } from "./list";
import { Image } from "expo-image";
import React, { useState, type ReactNode } from "react";
import {
  Text,
  TextInput,
  View,
  Pressable,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  type TextInputProps,
  type ViewStyle,
  type StyleProp,
  type TextStyle,
} from "react-native";
import Check from "lucide-react-native/icons/check";
import X from "lucide-react-native/icons/x";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import PackageOpen from "lucide-react-native/icons/package-open";
import CloudAlert from "lucide-react-native/icons/cloud-alert";
import type { LucideIcon } from "lucide-react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
  Easing,
  useReducedMotion,
} from "react-native-reanimated";
import { TabContent, s, r, ui, type, useColors, motion } from "./tokens";
export * from "./tokens";
export type Tone = "success" | "warning" | "danger" | "neutral";
export function T({
  children,
  v = "body",
  color,
  style,
}: {
  children: ReactNode;
  v?: keyof typeof type;
  color?: string;
  style?: StyleProp<TextStyle>;
}) {
  const c = useColors();
  return (
    <Text
      accessibilityRole={
        v === "heading" || v === "title" ? "header" : undefined
      }
      style={[
        type[v],
        {
          textAlign: "left",
          fontVariant: ["tabular-nums"],
          color: color ?? c.ink,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export const enterCurve = Easing.bezier(0.23, 1, 0.32, 1);
const drawerCurve = Easing.bezier(0.32, 0.72, 0, 1);

// Keep the last committed panel alive until the reverse transition finishes.
const Visibility = React.createContext({ open: true, done: () => {} });
export function Presence({ children }: { children: ReactNode }) {
  const [last, keep] = useState<ReactNode>(null);
  const open = !!children;
  React.useLayoutEffect(() => {
    if (children) keep(children);
  }, [children]);
  const done = React.useCallback(() => keep(null), []);
  if (!open && !last) return null;
  return (
    <Visibility.Provider value={{ open, done }}>
      {open ? children : last}
    </Visibility.Provider>
  );
}

function usePopup(sheet = false) {
  const { open, done } = React.useContext(Visibility);
  const reduced = useReducedMotion();
  const progress = useSharedValue(reduced ? 1 : 0);
  React.useLayoutEffect(() => {
    if (reduced) {
      if (!open) done();
      return;
    }
    progress.set(
      withTiming(
        open ? 1 : 0,
        {
          duration: sheet ? motion.sheet : motion.fade,
          easing: sheet ? drawerCurve : enterCurve,
        },
        (finished) => {
          if (finished && !open) runOnJS(done)();
        },
      ),
    );
  }, [open, done, reduced, progress, sheet]);
  const veil = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: p,
      transform: [
        { translateY: (1 - p) * (sheet ? 40 : 16) },
        { scale: 0.95 + p * 0.05 },
      ],
    };
  });
  return { veil, panel, open };
}

export function Tap({
  onPressIn,
  onPressOut,
  children,
  onPress,
  style,
  label,
  disabled,
  selected,
  checked,
}: {
  onPressIn?: () => void;
  onPressOut?: () => void;
  children: ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  label?: string;
  disabled?: boolean;
  selected?: boolean;
  /** Presente = caixa de seleção (ligada ou desligada). */
  checked?: boolean;
}) {
  const box = checked !== undefined;
  // Na web o react-native-web ignora accessibilityState e só aceita Espaço em botões.
  const web = Platform.OS === "web" && {
    "aria-pressed": selected,
    onKeyDown: box
      ? (e: { nativeEvent: { key: string }; preventDefault(): void }) => {
          if (e.nativeEvent.key !== " ") return;
          e.preventDefault();
          onPress();
        }
      : undefined,
  };
  const c = useColors(),
    [focus, set] = useState(false),
    [hover, hovering] = useState(false);
  return (
    <Pressable
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onHoverIn={Platform.OS === "web" ? () => hovering(true) : undefined}
      onHoverOut={Platform.OS === "web" ? () => hovering(false) : undefined}
      accessibilityLabel={label}
      accessibilityRole={box ? "checkbox" : "button"}
      accessibilityState={{ disabled, selected, checked }}
      aria-checked={checked}
      {...web}
      disabled={disabled}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
      onPress={onPress}
      style={({ pressed }) => [
        ui.target,
        style,
        focus &&
          Platform.OS === "web" && {
            outlineWidth: 2,
            outlineColor: c.accent,
            outlineOffset: 2,
          },
        { opacity: disabled ? 0.55 : pressed ? 0.65 : 1 },
        hover && { filter: "brightness(0.95)" }, // opacidade tiraria o contraste do texto
      ]}
    >
      {children}
    </Pressable>
  );
}
export function Button({
  title,
  label,
  icon: Icon,
  secondary,
  onPress,
  disabled,
}: {
  title: string;
  /** Para o leitor de tela, quando vários botões têm o mesmo título. */
  label?: string;
  icon?: LucideIcon;
  secondary?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const c = useColors(),
    color = secondary ? c.accent : c.on;
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();
  const press = (value: number) => {
    if (!reduced)
      scale.set(
        withTiming(value, { duration: motion.press, easing: enterCurve }),
      );
  };
  const feedback = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  return (
    <Tap
      label={label}
      onPressIn={() => press(0.97)}
      onPressOut={() => press(1)}
      disabled={disabled}
      onPress={onPress}
      style={[
        ui.row,
        ui.center,
        {
          backgroundColor: secondary ? c.tint : c.accent,
          borderRadius: r.button,
          paddingHorizontal: s.md,
          minHeight: s.field,
          paddingVertical: s.sm,
        },
      ]}
    >
      <Animated.View style={[ui.row, ui.center, { flexShrink: 1 }, feedback]}>
        {Icon && <Icon color={color} size={s.page} />}
        <T
          v="strong"
          color={color}
          style={{ textAlign: "center", flexShrink: 1 }}
        >
          {title}
        </T>
      </Animated.View>
    </Tap>
  );
}
export function Input({
  label,
  icon: Icon,
  end,
  ...props
}: TextInputProps & { label?: string; icon?: LucideIcon; end?: ReactNode }) {
  const c = useColors(),
    [focus, set] = useState(false);
  return (
    <View style={{ gap: s.sm }}>
      {label && <T v="label">{label}</T>}
      <View
        style={[
          ui.row,
          {
            backgroundColor: c.surface,
            borderRadius: r.button,
            borderWidth: 1,
            borderColor: focus ? c.accent : c.field,
            paddingLeft: s.lg,
            paddingRight: end ? s.x : s.md,
            minHeight: s.field,
          },
        ]}
      >
        {Icon && <Icon color={c.secondary} size={s.page} />}
        <TextInput
          accessibilityLabel={label ?? props.placeholder}
          placeholderTextColor={c.secondary}
          selectionColor={c.green}
          onFocus={() => set(true)}
          onBlur={() => set(false)}
          style={[
            ui.grow,
            type.body,
            {
              color: c.ink,
              minHeight: s.touch,
              fontVariant: ["tabular-nums"],
              outlineWidth: 0,
            },
          ]}
          {...props}
        />
        {end}
      </View>
    </View>
  );
}
// O leitor de tela só fala o que muda dentro de uma região que já existia. Por isso a região dos erros e
// resultados fica montada mesmo vazia (fora do fluxo, para não abrir espaço na tela).
export function Note({
  children,
  error = false,
  live = error,
}: {
  children: ReactNode;
  error?: boolean;
  /** Resultado de uma ação: o leitor de tela fala assim que aparece. Erro sempre fala. */
  live?: boolean;
}) {
  const c = useColors();
  if (!children && !live) return null;
  const text = !!children && (
    <T v={error ? "label" : "meta"} color={error ? c.danger[1] : c.secondary}>
      {children}
    </T>
  );
  return live ? (
    <View
      collapsable={false}
      role={error ? "alert" : "status"}
      accessibilityLiveRegion={error ? "assertive" : "polite"}
      style={!children && { position: "absolute" }}
    >
      {text}
    </View>
  ) : (
    text
  );
}
export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  const c = useColors();
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: r.round,
        paddingVertical: s.xx,
        paddingHorizontal: s.sm,
        backgroundColor: c[tone][0],
      }}
    >
      <T v="badge" color={c[tone][1]}>
        {children}
      </T>
    </View>
  );
}
export function Metric({
  value,
  label,
}: {
  value: string | number;
  label: string;
}) {
  const c = useColors();
  return (
    <View style={ui.grow}>
      <T v="meta" color={c.secondary}>
        {label}
      </T>
      <T v="heading">{value}</T>
    </View>
  );
}
export function Row({
  children,
  onPress,
  selected,
  last,
  arrow = true,
}: {
  children: ReactNode;
  onPress?: () => void;
  selected?: boolean;
  last?: boolean;
  arrow?: boolean;
}) {
  const c = useColors();
  const style = [
    ui.row,
    {
      paddingVertical: s.lg,
      borderBottomWidth: last ? 0 : 1,
      borderColor: c.border,
    },
  ];
  return onPress ? (
    <Tap style={style} selected={selected} onPress={onPress}>
      {children}
      {arrow && <ChevronRight color={c.muted} size={s.page} />}
    </Tap>
  ) : (
    <View style={style}>{children}</View>
  );
}
export function Logo({ large = false }) {
  const w = large ? s.brand : s.logo;
  return (
    <Image
      accessibilityLabel="Tico e Tica"
      source={require("../assets/logo-tico-e-tica.png")}
      style={{ width: w, height: w * 0.68 }}
      contentFit="contain"
      cachePolicy="disk"
    />
  );
}
export function Page({
  children,
  body,
  login = false,
}: {
  children: ReactNode;
  body?: Body;
  login?: boolean;
}) {
  const { estado, etapa, exemplo } = useLocalSearchParams();
  const route = useRoute().name;
  const busy = !login && estado === "carregando";
  const list = busy && body ? ghostList(route) : body;
  return (
    <PageFrame login={login} busy={busy} body={list}>
      {busy ? (
        <Outline
          route={route}
          list={!!body}
          review={etapa === "revisao" || !!exemplo}
        />
      ) : (
        children
      )}
    </PageFrame>
  );
}
export function Opening() {
  const route = usePathname().slice(1),
    { sku, etapa, exemplo } = useGlobalSearchParams();
  const list =
    ["estoque", "historico", "pedidos", "revistas", "telas"].includes(route) ||
    (["entrada", "retirar", "novo-pedido"].includes(route) &&
      !sku &&
      !etapa &&
      !exemplo);
  if (!route || route === "login")
    return (
      <Reveal
        busy
        style={{ ...ui.center, ...ui.grow, paddingHorizontal: s.page }}
      >
        <View style={{ width: "100%", maxWidth: s.form }}>
          <ButtonGhost />
        </View>
      </Reveal>
    );
  if (route === "revista")
    return (
      <Reveal busy style={{ ...ui.grow, paddingVertical: s.touch }}>
        <Skeleton h="100%" />
      </Reveal>
    );
  return (
    <PageFrame busy body={list ? ghostList(route) : undefined}>
      <Outline
        route={route}
        list={list}
        review={etapa === "revisao" || !!exemplo}
      />
    </PageFrame>
  );
}
function PageFrame({
  busy,
  body,
  children,
  login,
}: {
  busy: boolean;
  body?: Body;
  children: ReactNode;
  login?: boolean;
}) {
  const c = useColors();
  const safe = useSafeAreaInsets();
  const bottom = React.useContext(TabContent)
    ? s.tab + s.md + safe.bottom
    : Math.max(s.hero, safe.bottom);
  return (
    <SafeAreaView
      style={[ui.grow, { backgroundColor: login ? c.surface : c.canvas }]}
      edges={["top", "left", "right"]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={ui.grow}
      >
        <Reveal busy={busy} style={ui.grow}>
          {body ? (
            body(children, bottom)
          ) : (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={
                login ? { flexGrow: 1 } : [ui.page, { paddingBottom: bottom }]
              }
            >
              {children}
            </ScrollView>
          )}
        </Reveal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const c = useColors(),
    safe = useSafeAreaInsets(),
    { panel, veil, open } = usePopup(true);
  return (
    <Modal transparent onRequestClose={close} visible animationType="none">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[ui.grow, { justifyContent: "flex-end" }]}
      >
        <Animated.View
          style={[
            { position: "absolute", inset: 0, backgroundColor: c.veil },
            veil,
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fechar painel"
          onPress={close}
          style={{ position: "absolute", inset: 0 }}
        />
        <Animated.View
          pointerEvents={open ? "auto" : "none"}
          style={[
            panel,
            {
              maxHeight: "92%",
              width: "100%",
              alignSelf: "center",
              maxWidth: s.width,
              backgroundColor: c.surface,
              padding: s.page,
              paddingBottom: s.xl + safe.bottom,
              borderTopLeftRadius: r.sheet,
              borderTopRightRadius: r.sheet,
            },
          ]}
        >
          <View style={[ui.between, { marginBottom: s.md }]}>
            <T v="heading" style={ui.grow}>
              {title}
            </T>
            <Tap label="Fechar" onPress={close} style={ui.center}>
              <X color={c.ink} />
            </Tap>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: s.lg }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
function SuccessCheck({ color }: { color: string }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced ? 1 : 0);
  React.useEffect(() => {
    if (!reduced)
      p.set(withTiming(1, { duration: motion.fade, easing: enterCurve }));
  }, [p, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: p.get(),
    transform: [{ scale: 0.95 + p.get() * 0.05 }],
  }));
  return (
    <Animated.View style={style}>
      <Check color={color} size={20} />
    </Animated.View>
  );
}

export function Toast({
  message,
  success,
}: {
  message: string;
  success?: number;
}) {
  const c = useColors();
  const { panel } = usePopup();
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        panel,
        ui.row,
        {
          position: "absolute",
          bottom: s.tab + s.section,
          alignSelf: "center",
          backgroundColor: c.ink,
          borderRadius: r.button,
          padding: s.lg,
          maxWidth: "90%",
        },
      ]}
    >
      {!!success && <SuccessCheck key={success} color={c.surface} />}
      <T v="label" style={{ flexShrink: 1 }} color={c.surface}>
        {message}
      </T>
    </Animated.View>
  );
}
export function State({
  title,
  body,
  retry,
}: {
  title: string;
  body?: string;
  retry?: () => void;
}) {
  const c = useColors(),
    Icon = retry ? CloudAlert : PackageOpen;
  return (
    <View style={[ui.center, { paddingVertical: s.hero, gap: s.md }]}>
      <Icon size={s.section} color={retry ? c.danger[1] : c.secondary} />
      <T v="strong" style={{ textAlign: "center" }}>
        {title}
      </T>
      {body && (
        <T v="meta" color={c.secondary} style={{ textAlign: "center" }}>
          {body}
        </T>
      )}
      {retry && <Button title="Tentar de novo" onPress={retry} />}
    </View>
  );
}
