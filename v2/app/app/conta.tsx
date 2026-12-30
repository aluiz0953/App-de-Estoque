import { useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import UserRound from "lucide-react-native/icons/user-round";
import UsersRound from "lucide-react-native/icons/users-round";
import { useNetwork, useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import { api } from "@/data/server";
import {
  changePassword,
  passwordProblem,
  profile,
  roleNames,
  PASSWORD_MIN,
  type Person,
} from "@/data/account";
import { Screen, Panel, Note, Password } from "@/theme/flows";
import { Button, Row, T, s, ui, useColors } from "@/theme/ui";
export default function Account() {
  const c = useColors(),
    { account, role } = useSession(),
    { offline } = useNetwork();
  const [me, load] = useState<Person>(),
    [failed, fail] = useState(false);
  useEffect(() => {
    load(undefined); // outra conta neste aparelho não pode ver os dados da anterior
    fail(false);
    if (DEMO || offline || !account) return;
    let on = true;
    profile(api).then(
      (p) => on && load(p),
      () => on && fail(true),
    );
    return () => {
      on = false;
    };
  }, [offline, account]);
  return (
    <Screen title="Minha conta" empty="Nenhuma conta aberta">
      <Panel>
        <Row last={role !== "ADMIN"}>
          <UserRound color={c.accent} />
          <View style={ui.grow}>
            <T v="strong">{me?.fullName ?? account}</T>
            <Note>
              {account} · {roleNames[role]}
            </Note>
            {me && <Note>{me.email}</Note>}
            <Note error>
              {failed && "Não foi possível carregar o nome e o e-mail."}
            </Note>
          </View>
        </Row>
        {role === "ADMIN" && (
          <Row last onPress={() => router.push("/equipe")}>
            <UsersRound color={c.accent} />
            <View style={ui.grow}>
              <T v="strong">Equipe</T>
              <Note>Liberar acesso, mudar perfil e redefinir senha</Note>
            </View>
          </Row>
        )}
      </Panel>
      <ChangePassword blocked={DEMO || offline} />
    </Screen>
  );
}
function ChangePassword({ blocked }: { blocked: boolean }) {
  const [current, setCurrent] = useState(""),
    [next, setNext] = useState(""),
    [again, setAgain] = useState(""),
    [error, fail] = useState(""),
    [done, finish] = useState(false),
    [busy, set] = useState(false);
  async function save() {
    if (busy) return;
    finish(false);
    const problem = current
      ? passwordProblem(next, again, current)
      : "Informe a senha atual.";
    fail(problem);
    if (problem) return;
    set(true);
    try {
      await changePassword(api, current, next);
      setCurrent("");
      setNext("");
      setAgain("");
      finish(true);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <View style={{ width: "100%", maxWidth: s.form, gap: s.lg }}>
      <T v="heading">Trocar senha</T>
      {blocked ? (
        <Note>
          {DEMO
            ? "Na demonstração, a senha não pode ser trocada."
            : "Conecte-se à internet para trocar a senha."}
        </Note>
      ) : (
        <>
          <Password
            label="Senha atual"
            value={current}
            onChangeText={setCurrent}
            autoComplete="current-password"
          />
          <Password
            label="Senha nova"
            value={next}
            onChangeText={setNext}
            autoComplete="new-password"
          />
          <Password
            label="Repita a senha nova"
            value={again}
            onChangeText={setAgain}
            autoComplete="new-password"
            onSubmitEditing={save}
          />
          <Note>
            Use pelo menos {PASSWORD_MIN} caracteres. Seus outros aparelhos vão
            precisar entrar de novo.
          </Note>
          <Note error>{error}</Note>
          <Note live>{done && "Senha trocada."}</Note>
          <Button
            title={busy ? "Trocando…" : "Trocar senha"}
            disabled={busy}
            onPress={save}
          />
        </>
      )}
    </View>
  );
}
