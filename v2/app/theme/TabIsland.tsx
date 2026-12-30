import { memo, useContext, useEffect, useState } from "react";
import { Keyboard, Platform, Pressable, Text, View } from "react-native";
import {
  Tabs,
  BottomTabBarHeightCallbackContext,
  type BottomTabBarProps,
} from "expo-router/js-tabs";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from "react-native-reanimated";
import House from "lucide-react-native/icons/house";
import Package from "lucide-react-native/icons/package";
import ShoppingBag from "lucide-react-native/icons/shopping-bag";
import Ellipsis from "lucide-react-native/icons/ellipsis";
import BookOpen from "lucide-react-native/icons/book-open";
import { TabContent, s, r, type, ui, useColors } from "./tokens";

const tabs = [
  ["hoje", "Hoje", House],
  ["estoque", "Estoque", Package],
  ["revistas", "Revistas", BookOpen],
  ["pedidos", "Pedidos", ShoppingBag],
  ["mais", "Mais", Ellipsis],
] as const;
const count = tabs.length;

function useKeyboard() {
  const [visible, set] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") {
      const viewport = window.visualViewport;
      const update = () =>
        set(
          !!document.activeElement?.matches(
            "input,textarea,[contenteditable=true]",
          ) &&
            (window.matchMedia?.("(pointer: coarse)")?.matches ||
              (!!viewport && viewport.height < window.innerHeight - s.tab)),
        );
      document.addEventListener("focusin", update);
      document.addEventListener("focusout", update);
      viewport?.addEventListener("resize", update);
      return () => {
        document.removeEventListener("focusin", update);
        document.removeEventListener("focusout", update);
        viewport?.removeEventListener("resize", update);
      };
    }
    set(Keyboard.isVisible());
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => set(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () => set(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

const Island = memo(function Island({
  state,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const reportHeight = useContext(BottomTabBarHeightCallbackContext);
  const c = useColors(),
    hidden = useKeyboard(),
    reduced = useReducedMotion();
  const [focus, setFocus] = useState<string>(),
    [hover, setHover] = useState<string>();
  const position = useSharedValue(state.index);
  const width = useSharedValue(0);
  useEffect(() => {
    position.value =
      reduced || hidden
        ? state.index
        : withTiming(state.index, { duration: 180 });
  }, [state.index, reduced, hidden, position]);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: (position.value * width.value) / count }],
  }));
  if (hidden) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        bottom: insets.bottom + s.md,
        left: insets.left + s.sm,
        right: insets.right + s.sm,
        alignItems: "center",
      }}
    >
      <View
        style={{
          width: "100%",
          maxWidth: s.form + s.page,
          height: s.tab,
          padding: s.x,
          borderRadius: r.round,
          borderWidth: 1,
          borderColor: c.border,
          backgroundColor: c.surface,
          shadowColor: c.ink,
          shadowOpacity: 0.13,
          shadowRadius: s.md,
          shadowOffset: { width: 0, height: s.x },
          elevation: s.x,
        }}
      >
        <View
          role="tablist"
          onLayout={(e) => {
            width.value = e.nativeEvent.layout.width;
            reportHeight?.(s.tab + s.md + insets.bottom);
          }}
          style={{ flex: 1, flexDirection: "row" }}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                height: "100%",
                width: `${100 / count}%`,
                backgroundColor: c.tint,
                borderRadius: r.round,
              },
              slide,
            ]}
          />
          {state.routes.map((route, i) => {
            const [, label, Icon] = tabs.find(([name]) => name === route.name)!;
            const selected = i === state.index,
              color = selected ? c.accent : c.secondary; // muted fica em 4,31:1 no fundo do mouse
            return (
              <Pressable
                key={route.key}
                role="tab"
                aria-selected={selected}
                accessibilityState={{ selected }}
                accessibilityLabel={label}
                onFocus={() => setFocus(route.key)}
                onBlur={() => setFocus(undefined)}
                onHoverIn={() => {
                  if (
                    Platform.OS === "web" &&
                    window.matchMedia?.("(hover:hover)")?.matches
                  )
                    setHover(route.key);
                }}
                onHoverOut={() => setHover(undefined)}
                onLongPress={() =>
                  emitter.emit({ type: "tabLongPress", target: route.key })
                }
                onPress={() => {
                  const event = emitter.emit({
                    type: "tabPress",
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!selected && !event.defaultPrevented)
                    navigateToTab(route.key);
                }}
                style={({ pressed }) => [
                  ui.center,
                  {
                    flex: 1,
                    minWidth: s.touch,
                    minHeight: s.touch,
                    borderRadius: r.round,
                    gap: s.xx,
                    transform: [{ scale: pressed ? 0.98 : 1 }],
                  },
                  hover === route.key &&
                    !selected && { backgroundColor: c.canvas },
                  focus === route.key && {
                    outlineColor: c.accent,
                    outlineWidth: s.xx,
                    outlineStyle: "solid",
                    boxShadow: [
                      {
                        offsetX: 0,
                        offsetY: 0,
                        spreadDistance: s.x,
                        color: c.tint,
                      },
                    ],
                  },
                ]}
              >
                <Icon
                  size={s.xl}
                  color={color}
                  strokeWidth={selected ? 2.3 : 1.8}
                />
                <Text
                  numberOfLines={1}
                  style={[type.badge, { fontSize: 13, color }]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
});
const renderBar = (props: BottomTabBarProps) => <Island {...props} />;
export default function Layout() {
  return (
    <TabContent.Provider value={true}>
      <Tabs
        tabBar={renderBar}
        screenOptions={{ headerShown: false, animation: "none" }}
      >
        {tabs.map(([name, title]) => (
          <Tabs.Screen key={name} name={name} options={{ title }} />
        ))}
      </Tabs>
    </TabContent.Provider>
  );
}
