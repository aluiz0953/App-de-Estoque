import { useEffect, type ReactNode } from "react";
import { Stack, router, usePathname } from "expo-router";
import { useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import { tutorialSeen } from "@/data/tutorial";
import { readPref } from "@/theme/preference";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold";
import { useReducedMotion } from "react-native-reanimated";
import { Provider } from "@/data/context";
import { UpdateNotice } from "@/theme/UpdateNotice";
import { Palette, useResolvedColors, useColors, dark, ui } from "@/theme/ui";
void SplashScreen.preventAutoHideAsync();
function Theme({ children }: { children: ReactNode }) {
  const colors = useResolvedColors();
  return <Palette.Provider value={colors}>{children}</Palette.Provider>;
}
export default function Root() {
  return (
    <Theme>
      <Shell />
    </Theme>
  );
}
// Primeiro acesso do usuário: ao chegar em /hoje sem ter visto o tutorial, abre /tutorial uma vez.
function TutorialGate() {
  const { account } = useSession(),
    path = usePathname();
  useEffect(() => {
    if (account && path === "/hoje" && !tutorialSeen(readPref, account))
      router.replace("/tutorial");
  }, [account, path]);
  return null;
}
// Na web dá para abrir o endereço de uma tela interna direto: sem sessão, vai para o login.
function SessionGate() {
  const { account } = useSession(),
    path = usePathname();
  useEffect(() => {
    if (!DEMO && !account && !["/", "/login", "/criar-conta"].includes(path))
      router.replace("/login");
  }, [account, path]);
  return null;
}
function Shell() {
  const [ok, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const c = useColors(),
    reduced = useReducedMotion();
  return (
    <GestureHandlerRootView style={[ui.grow, { backgroundColor: c.canvas }]}>
      <StatusBar style={c === dark ? "light" : "dark"} />
      <Provider fontsReady={ok || !!error}>
        <SessionGate />
        <TutorialGate />
        <UpdateNotice />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: reduced ? "none" : "default",
            contentStyle: { backgroundColor: c.canvas },
          }}
        />
      </Provider>
    </GestureHandlerRootView>
  );
}
