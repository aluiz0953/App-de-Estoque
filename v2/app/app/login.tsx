import { Reveal, ButtonGhost } from "@/theme/Skeleton";
import { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Check from "lucide-react-native/icons/check";
import Eye from "lucide-react-native/icons/eye";
import EyeOff from "lucide-react-native/icons/eye-off";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import UserRound from "lucide-react-native/icons/user-round";
import ArrowRight from "lucide-react-native/icons/arrow-right";
import {
  Page,
  T,
  Input,
  Button,
  Tap,
  Note,
  Presence,
  Sheet,
  s,
  r,
  ui,
  useColors,
} from "@/theme/ui";
import { Garden } from "@/theme/art";
import { useSession, useNetwork } from "@/data/context";
import { accounts } from "@/data/fixtures";
import { DEMO } from "@/data/config";
import { ApiError } from "@/data/api";
import { QueueHeld } from "@/data/account";
export default function Login() {
  const c = useColors(),
    { login, signIn } = useSession(),
    { offline } = useNetwork(),
    { estado } = useLocalSearchParams();
  const [name, setName] = useState(""),
    [password, setPassword] = useState(""),
    [show, toggle] = useState(false),
    [remember, save] = useState(true),
    [error, setError] = useState(
      estado === "erro"
        ? "Usuário ou senha incorretos. Confira os dados e tente de novo."
        : "",
    ),
    [held, hold] = useState<QueueHeld>(),
    [sending, setBusy] = useState(false),
    busy = sending || estado === "carregando";
  async function enter(discard = false) {
    if (busy) return;
    const id = name.toLowerCase().trim();
    if (!DEMO && (!id || !password)) {
      setError("Informe usuário e senha.");
      return;
    }
    if (DEMO && (!Object.hasOwn(accounts, id) || password !== "1234")) {
      setError(
        "Usuário ou senha incorretos. Confira os dados e tente de novo.",
      );
      return;
    }
    if (!DEMO && offline) {
      setError("Sem conexão. Conecte-se à internet para entrar.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (DEMO) await login(id, remember);
      else await signIn(name, password, remember, discard);
      router.replace("/hoje");
    } catch (e) {
      if (e instanceof QueueHeld) return hold(e);
      setError(
        DEMO || !(e instanceof ApiError)
          ? "Não foi possível salvar a sessão. Tente de novo."
          : e.kind === "unauthorized"
            ? "Usuário ou senha incorretos. Confira os dados e tente de novo."
            : e.kind === "network" || e.kind === "timeout"
              ? "Sem conexão com o servidor. Confira a internet e tente de novo."
              : e.kind === "ratelimit"
                ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
                : e.message,
      );
    } finally {
      setBusy(false);
    }
  }
  const EyeIcon = show ? EyeOff : Eye;
  return (
    <Page login>
      <View style={{ width: "100%", alignSelf: "center", maxWidth: s.width }}>
        <Garden />
        <View
          style={{
            alignSelf: "center",
            width: "100%",
            maxWidth: s.form,
            padding: s.xl,
            gap: s.page,
          }}
        >
          <View style={{ gap: s.x }}>
            <T v="title">Entrar</T>
            <T color={c.secondary}>Tico e Tica · Perfumaria</T>
          </View>
          <Input
            label="Usuário"
            placeholder="Seu usuário"
            icon={UserRound}
            value={name}
            onChangeText={setName}
            autoCapitalize="none"
            autoComplete="username"
            autoCorrect={false}
          />
          <View style={{ gap: s.x }}>
            <Input
              label="Senha"
              icon={LockKeyhole}
              value={password}
              onChangeText={setPassword}
              placeholder="Sua senha"
              secureTextEntry={!show}
              autoComplete="current-password"
              onSubmitEditing={() => enter()}
              end={
                <Tap
                  style={ui.center}
                  label={show ? "Ocultar senha" : "Mostrar senha"}
                  onPress={() => toggle(!show)}
                >
                  <EyeIcon size={s.page} color={c.secondary} />
                </Tap>
              }
            />
            <Tap
              checked={remember}
              style={ui.row}
              onPress={() => save(!remember)}
            >
              <View
                style={[
                  ui.center,
                  {
                    width: s.page,
                    height: s.page,
                    borderRadius: s.x,
                    borderWidth: 1,
                    borderColor: c.accent,
                    backgroundColor: remember ? c.accent : c.surface,
                  },
                ]}
              >
                {remember && <Check strokeWidth={3} size={s.lg} color={c.on} />}
              </View>
              <T v="meta">Manter conectado</T>
            </Tap>
          </View>
          <Note error>{error}</Note>
          <Note live>{busy && !DEMO && "Entrando…"}</Note>
          <Reveal busy={busy}>
            {busy ? (
              <ButtonGhost />
            ) : (
              <Button
                title="Entrar"
                icon={ArrowRight}
                disabled={busy}
                onPress={() => enter()}
              />
            )}
          </Reveal>
          {!DEMO && (
            <Tap
              style={[ui.center, { borderRadius: r.button }]}
              onPress={() => router.push("/criar-conta")}
            >
              <T v="label" color={c.accent}>
                Criar conta
              </T>
            </Tap>
          )}
          {DEMO && (
            <Tap
              label="Preencher dados de demonstração"
              style={[ui.center, { borderRadius: r.button }]}
              onPress={() => {
                setName("ana");
                setPassword("1234");
                setError("");
              }}
            >
              <T v="label" color={c.accent}>
                Usar dados de demonstração
              </T>
            </Tap>
          )}
        </View>
      </View>
      <Presence>
        {held && (
          <Sheet
            title="Há lançamentos de outra conta"
            close={() => hold(undefined)}
          >
            <T>{held.message}</T>
            <T>
              Para não perder nada, {held.ownerName || "quem usava este aparelho"}{" "}
              precisa entrar com a própria conta: os lançamentos são enviados, e
              os recusados podem ser corrigidos. Se você entrar agora, eles serão
              apagados e não vão para o estoque.
            </T>
            <Button title="Voltar" onPress={() => hold(undefined)} />
            <Button
              secondary
              title="Descartar lançamentos e entrar"
              onPress={() => {
                hold(undefined);
                void enter(true);
              }}
            />
          </Sheet>
        )}
      </Presence>
    </Page>
  );
}
