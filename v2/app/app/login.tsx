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
import { Page, T, Input, Button, Tap, s, r, ui, useColors } from "@/theme/ui";
import { Garden } from "@/theme/art";
import { useSession, useNetwork } from "@/data/context";
import { accounts } from "@/data/fixtures";
import { DEMO } from "@/data/config";
import { ApiError } from "@/data/api";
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
    [sending, setBusy] = useState(false),
    busy = sending || estado === "carregando";
  async function enter() {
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
      setError("Sem internet. Conecte-se para entrar.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (DEMO) await login(id, remember);
      else await signIn(name, password, remember);
      router.replace("/hoje");
    } catch (e) {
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
              onSubmitEditing={enter}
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
              selected={remember}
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
          {!!error && (
            <T v="meta" color={c.danger[1]}>
              {error}
            </T>
          )}
          {busy && !DEMO && (
            <T v="meta" color={c.secondary}>
              Entrando…
            </T>
          )}
          <Reveal busy={busy}>
            {busy ? (
              <ButtonGhost />
            ) : (
              <Button
                title="Entrar"
                icon={ArrowRight}
                disabled={busy}
                onPress={enter}
              />
            )}
          </Reveal>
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
    </Page>
  );
}
