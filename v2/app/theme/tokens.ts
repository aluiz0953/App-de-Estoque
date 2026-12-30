import { createContext, useContext, useSyncExternalStore } from "react";
import { readPref, writePref } from "./preference";
import { useColorScheme, StyleSheet } from "react-native";
import { useGlobalSearchParams } from "expo-router";
export const light = {
  canvas: "#f7f9f7",
  surface: "#ffffff",
  ink: "#17201b",
  muted: "#6f7872",
  secondary: "#5f6762",
  border: "#e7ebe8",
  green: "#239e4b",
  accent: "#147a37",
  tint: "#eaf7ee",
  pink: "#dd6383",
  rose: "#ba4566",
  on: "#ffffff",
  veil: "rgba(10,24,16,.42)",
  field: "#79857d",
  success: ["#eaf7ee", "#147a37"],
  warning: ["#fdf0d9", "#8a5a12"],
  danger: ["#fbe3e1", "#a13f3f"],
  neutral: ["#eceeed", "#5f6762"],
};
export const dark: typeof light = {
  ...light,
  canvas: "#101713",
  surface: "#1a251e",
  ink: "#f5faf6",
  muted: "#a0aea5",
  secondary: "#b4c3ba",
  border: "#33443a",
  accent: "#81df9d",
  tint: "#1b3928",
  rose: "#ff9db6",
  on: "#102116",
  field: "#778e80",
  success: ["#1b3928", "#90e4ad"],
  warning: ["#47351e", "#ffcf82"],
  danger: ["#492727", "#ffb6b1"],
  neutral: ["#303b34", "#c4d0c8"],
};
export const Palette = createContext(light);
export const useColors = () => useContext(Palette);
export const themeOptions = ["Automático", "Claro", "Escuro"];
let themeChoice = readPref("tema") ?? "Automático";
const themeListeners = new Set<() => void>();
export function setThemeChoice(v: string) {
  themeChoice = v;
  writePref("tema", v);
  themeListeners.forEach((f) => f());
}
export function useThemeChoice() {
  return useSyncExternalStore(
    (f) => (themeListeners.add(f), () => void themeListeners.delete(f)),
    () => themeChoice,
  );
}
export function useResolvedColors() {
  const { tema } = useGlobalSearchParams(); // ?tema= tem prioridade (telas de revisão)
  const scheme = useColorScheme();
  const choice = useThemeChoice();
  const isDark = tema
    ? tema === "escuro"
    : choice === "Automático"
      ? scheme === "dark"
      : choice === "Escuro";
  return isDark ? dark : light;
}
export const s = {
  xx: 2,
  x: 4,
  sm: 8,
  md: 12,
  lg: 16,
  page: 20,
  xl: 24,
  section: 32,
  hero: 40,
  touch: 48,
  field: 54,
  tab: 68,
  logo: 64,
  brand: 154,
  width: 620,
  form: 420,
  thumb: 52,
  portrait: 96,
  art: 222,
};
export const r = { small: 8, button: 12, panel: 16, sheet: 24, round: 100 };
export const fonts = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  bold: "PlusJakartaSans_700Bold",
  heavy: "PlusJakartaSans_800ExtraBold",
};
export const type = StyleSheet.create({
  title: {
    fontFamily: fonts.heavy,
    fontSize: 32,
    lineHeight: 41,
    letterSpacing: -1,
  },
  heading: {
    fontFamily: fonts.bold,
    fontSize: 21,
    lineHeight: 29,
    letterSpacing: -0.55,
  },
  metric: {
    fontFamily: fonts.heavy,
    fontSize: 24,
    lineHeight: 32,
    letterSpacing: -0.6,
  },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  strong: {
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 23,
    letterSpacing: -0.25,
  },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20 },
  meta: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 21 },
  small: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 18 },
  badge: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18 },
});
export const ui = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: s.md },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: s.sm,
  },
  grow: { flex: 1, minWidth: 0 },
  center: { alignItems: "center", justifyContent: "center" },
  panel: { borderRadius: r.panel, paddingHorizontal: s.lg },
  column: { gap: s.md },
  section: { gap: s.md, marginTop: s.section },
  page: {
    flexGrow: 1,
    width: "100%",
    maxWidth: s.width,
    alignSelf: "center",
    paddingHorizontal: s.page,
    paddingTop: s.lg,
    paddingBottom: s.hero,
  },
  target: { minWidth: s.touch, minHeight: s.touch, justifyContent: "center" },
  line: { borderBottomWidth: 1 },
  icon: {
    width: s.hero,
    height: s.hero,
    borderRadius: r.round,
    alignItems: "center",
    justifyContent: "center",
  },
});
export const motion = { press: 110, sheet: 250, fade: 160, toast: 2600 };

export const TabContent = createContext(false);
