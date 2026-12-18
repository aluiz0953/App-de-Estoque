import { useLayoutEffect, useRef, useState } from "react";
import {
  ScrollView,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  useReducedMotion,
} from "react-native-reanimated";
import Check from "lucide-react-native/icons/check";
import House from "lucide-react-native/icons/house";
import ArrowDownToLine from "lucide-react-native/icons/arrow-down-to-line";
import ArrowUpFromLine from "lucide-react-native/icons/arrow-up-from-line";
import ShoppingBag from "lucide-react-native/icons/shopping-bag";
import BookOpen from "lucide-react-native/icons/book-open";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import type { LucideIcon } from "lucide-react-native";
import {
  enterCurve,
  T,
  Button,
  Tap,
  Pill,
  s,
  r,
  ui,
  useColors,
} from "@/theme/ui";
import { useSession } from "@/data/context";
import { tutorialSteps, markTutorialSeen, type Step } from "@/data/tutorial";
import { writePref } from "@/theme/preference";

const mini: Record<
  Step["id"],
  {
    icon: LucideIcon;
    lines: [string, string][];
    tone: "warning" | "success" | "neutral";
  }
> = {
  hoje: {
    icon: House,
    tone: "warning",
    lines: [
      ["Vencem em 30 dias", "ver lista"],
      ["Estoque baixo", "ver lista"],
    ],
  },
  entrada: {
    icon: ArrowDownToLine,
    tone: "success",
    lines: [
      ["Lote", "EX2608"],
      ["Validade", "08/2027"],
    ],
  },
  retirar: {
    icon: ArrowUpFromLine,
    tone: "warning",
    lines: [
      ["Lote sugerido", "vence primeiro"],
      ["Motivo", "Venda"],
    ],
  },
  pedidos: {
    icon: ShoppingBag,
    tone: "neutral",
    lines: [
      ["Pedido", "Rascunho"],
      ["Estoque", "baixa ao confirmar"],
    ],
  },
  revistas: {
    icon: BookOpen,
    tone: "success",
    lines: [
      ["Revista do ciclo", "no app"],
      ["Sem internet", "sincroniza depois"],
    ],
  },
};

const tag: Record<Step["id"], string> = {
  hoje: "Hoje",
  entrada: "Entrada",
  retirar: "Retirar",
  pedidos: "Pedidos",
  revistas: "Revistas",
};

const moveCurve = Easing.bezier(0.77, 0, 0.175, 1);
function Dot({ active }: { active: boolean }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const p = useSharedValue(active ? 1 : 0);
  useLayoutEffect(() => {
    const target = active ? 1 : 0;
    p.set(
      reduced
        ? target
        : withTiming(target, { duration: 160, easing: moveCurve }),
    );
  }, [active, reduced, p]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scaleX: 1 + (s.xl / s.sm - 1) * p.get() }],
  }));
  return (
    <View style={{ width: s.xl, alignItems: "center" }}>
      <Animated.View
        style={[
          {
            width: s.sm,
            height: s.sm,
            borderRadius: r.round,
            backgroundColor: active ? c.accent : c.border,
          },
          style,
        ]}
      />
    </View>
  );
}

function Intro({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const p = useSharedValue(reduced ? 1 : 0);
  useLayoutEffect(() => {
    if (!reduced) p.set(withTiming(1, { duration: 180, easing: enterCurve }));
  }, [p, reduced]);
  const style = useAnimatedStyle(() => ({
    opacity: p.get(),
    transform: [
      { translateY: (1 - p.get()) * 8 },
      { scale: 0.95 + p.get() * 0.05 },
    ],
  }));
  return <Animated.View style={[ui.grow, style]}>{children}</Animated.View>;
}

export default function Tutorial() {
  const c = useColors(),
    safe = useSafeAreaInsets(),
    reduced = useReducedMotion(),
    { width } = useWindowDimensions(),
    { account, role } = useSession(),
    { passo, perfil } = useLocalSearchParams<{
      passo?: string;
      perfil?: string;
    }>();
  const shown =
    perfil === "auditor"
      ? "AUDITOR"
      : perfil === "operador"
        ? "OPERATOR"
        : role;
  const steps = tutorialSteps(shown);
  const start = Math.min(Math.max(Number(passo) || 1, 1), steps.length) - 1;
  const [index, setIndex] = useState(start);
  const pager = useRef<ScrollViewInstance>(null);
  const last = index === steps.length - 1;
  const w = Math.min(width, s.width);
  function finish() {
    if (account) markTutorialSeen(writePref, account);
    router.replace("/hoje");
  }
  function go(i: number) {
    setIndex(i);
    pager.current?.scrollTo({ x: i * width, animated: !reduced });
  }
  return (
    <View
      style={[
        ui.grow,
        {
          backgroundColor: c.canvas,
          paddingTop: safe.top,
          paddingBottom: safe.bottom + s.lg,
        },
      ]}
    >
      <View style={{ alignItems: "flex-end", padding: s.page }}>
        <Tap
          label="Pular tutorial"
          onPress={finish}
          style={{ paddingHorizontal: s.md }}
        >
          <T
            v="label"
            color={c.accent}
            style={{ textDecorationLine: "underline" }}
          >
            Pular
          </T>
        </Tap>
      </View>
      <Intro>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: start * width, y: 0 }}
          onMomentumScrollEnd={(e) =>
            setIndex(Math.round(e.nativeEvent.contentOffset.x / width))
          }
          style={ui.grow}
        >
          {steps.map((st, i) => {
            const m = mini[st.id],
              Icon = m.icon;
            return (
              <View
                key={st.id}
                accessible
                accessibilityLabel={`Passo ${i + 1} de ${steps.length}. ${st.title}. ${st.text}`}
                style={{ width, alignItems: "center", paddingHorizontal: s.xl }}
              >
                <View style={{ width: "100%", maxWidth: w, gap: s.xl }}>
                  <View
                    style={{
                      backgroundColor: c.surface,
                      borderRadius: r.panel,
                      padding: s.lg,
                      gap: s.md,
                      borderWidth: 1,
                      borderColor: c.border,
                    }}
                  >
                    <View style={[ui.row, { gap: s.md }]}>
                      <Icon color={c.accent} size={s.xl} />
                      <Pill tone={m.tone}>{tag[st.id]}</Pill>
                    </View>
                    {m.lines.map(([k, v]) => (
                      <View
                        key={k}
                        style={[ui.row, { justifyContent: "space-between" }]}
                      >
                        <T v="meta" color={c.secondary}>
                          {k}
                        </T>
                        <T v="strong">{v}</T>
                      </View>
                    ))}
                  </View>
                  <View style={{ gap: s.sm }}>
                    <T v="title">{st.title}</T>
                    <T color={c.secondary}>{st.text}</T>
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </Intro>
      <View
        style={{
          paddingHorizontal: s.xl,
          gap: s.page,
          alignSelf: "center",
          width: "100%",
          maxWidth: s.form,
        }}
      >
        <View
          accessibilityLabel={`Passo ${index + 1} de ${steps.length}`}
          style={{ flexDirection: "row", justifyContent: "center", gap: s.sm }}
        >
          {steps.map((st, i) => (
            <Dot key={st.id} active={i === index} />
          ))}
        </View>
        <Button
          title={last ? "Começar" : "Próximo"}
          icon={last ? Check : ArrowRight}
          onPress={() => (last ? finish() : go(index + 1))}
        />
      </View>
    </View>
  );
}
