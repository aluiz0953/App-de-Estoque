import { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import Constants from "expo-constants";
import { usePathname } from "expo-router";
import { DEMO } from "@/data/config";
import { findUpdate, type Update } from "@/data/updates";
import { Button, Presence, Sheet, T } from "./ui";
const EVERY = 60 * 60 * 1000;
// Procura ao abrir e ao voltar para o app. Só aparece em Hoje e no login, para não cortar um lançamento no meio.
export function UpdateNotice() {
  const path = usePathname();
  const [found, set] = useState<Update | null>(null);
  const last = useRef(0);
  useEffect(() => {
    if (DEMO || Platform.OS !== "android") return;
    const look = async () => {
      if (Date.now() - last.current < EVERY) return;
      last.current = Date.now();
      const update = await findUpdate(Constants.expoConfig?.version ?? "0");
      if (update) set(update);
      else if (update === undefined) last.current = 0; // falhou: tenta de novo na próxima volta ao app
    };
    void look();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void look();
    });
    return () => sub.remove();
  }, []);
  // "Depois" vale até o app ser aberto de novo.
  const close = () => {
    last.current = Infinity;
    set(null);
  };
  return (
    <Presence>
      {found && (path === "/hoje" || path === "/login") && (
        <Sheet title="Atualização disponível" close={close}>
          <T>
            A versão {found.version} está pronta. O aparelho baixa o arquivo e
            pede para você confirmar a instalação. Seus dados continuam aqui.
          </T>
          <Button
            title="Atualizar agora"
            onPress={() => {
              void Linking.openURL(found.url);
              close();
            }}
          />
          <Button secondary title="Depois" onPress={close} />
        </Sheet>
      )}
    </Presence>
  );
}
