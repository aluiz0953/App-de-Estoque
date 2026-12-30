import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useNetwork, useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import { api } from "@/data/server";
import {
  passwordProblem,
  resetPassword,
  roleNames,
  setActive,
  setRole,
  team,
  PASSWORD_MIN,
  type Person,
} from "@/data/account";
import type { Role } from "@/data/fixtures";
import { Screen, Panel, Note, Choice, Password } from "@/theme/flows";
import { Button, Pill, Presence, Row, Sheet, State, T, ui } from "@/theme/ui";
const roles = Object.keys(roleNames) as Role[];
export default function Team() {
  const { account, role } = useSession(),
    { offline } = useNetwork();
  const allowed = role === "ADMIN" && !DEMO;
  const [people, show] = useState<Person[]>(),
    [error, fail] = useState(""),
    [picked, pick] = useState<Person>();
  const load = useCallback(async () => {
    fail("");
    try {
      show(await team(api));
    } catch (e) {
      fail((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (offline)
      pick(undefined); // ao reconectar, a lista vem nova; o painel antigo não volta sozinho
    else if (allowed) void load();
  }, [allowed, offline, load]);
  return (
    <Screen title="Equipe" empty="Ninguém na equipe">
      {!allowed ? (
        <State
          title={
            DEMO
              ? "Indisponível na demonstração"
              : "Só a administração vê a equipe"
          }
        />
      ) : offline ? (
        <State
          title="Sem conexão"
          body="Conecte-se para ver e mudar os acessos da equipe."
        />
      ) : error ? (
        <State
          title="Não foi possível carregar a equipe"
          body={error}
          retry={load}
        />
      ) : !people ? (
        <Note live>Carregando…</Note>
      ) : (
        <Panel>
          {people.map((p, i) => {
            const own = p.username === account;
            return (
              <Row
                key={p.id}
                last={i === people.length - 1}
                onPress={own ? undefined : () => pick(p)}
              >
                <View style={ui.grow}>
                  <T v="strong">{p.fullName}</T>
                  <Note>
                    {p.username} · {roleNames[p.role]}
                    {own ? " · Você" : ""}
                  </Note>
                </View>
                {!p.active && <Pill tone="warning">Sem acesso</Pill>}
              </Row>
            );
          })}
        </Panel>
      )}
      <Presence>
        {picked && allowed && !offline && (
          <Manage
            key={picked.id}
            person={picked}
            close={() => pick(undefined)}
            changed={(p) => {
              pick(p);
              show((list) => list?.map((old) => (old.id === p.id ? p : old)));
            }}
          />
        )}
      </Presence>
    </Screen>
  );
}
type Part = "access" | "role" | "password";
function Manage({
  person: p,
  close,
  changed,
}: {
  person: Person;
  close: () => void;
  changed: (p: Person) => void;
}) {
  const [role, choose] = useState(p.role),
    [password, type] = useState(""),
    [asking, ask] = useState(false),
    [result, tell] = useState<{ at: Part; text: string; error?: boolean }>(),
    [busy, set] = useState(false);
  // A resposta aparece junto do botão usado: o painel rola em telas pequenas.
  const answer = (at: Part) => (
    <Note live error={result?.error}>
      {result?.at === at && result.text}
    </Note>
  );
  async function run(
    at: Part,
    action: () => Promise<Person | void>,
    text: string,
  ) {
    if (busy) return;
    set(true);
    tell(undefined);
    try {
      const next = await action();
      if (next) changed(next);
      tell({ at, text });
    } catch (e) {
      tell({ at, text: (e as Error).message, error: true });
    } finally {
      set(false);
      ask(false);
    }
  }
  async function reset() {
    const problem = passwordProblem(password);
    if (problem) return tell({ at: "password", text: problem, error: true });
    await run(
      "password",
      async () => {
        await resetPassword(api, p.id, password);
        type("");
      },
      "Senha redefinida. Avise a pessoa: ela precisa entrar de novo.",
    );
  }
  if (asking)
    return (
      <Sheet title="Desativar acesso?" close={() => !busy && ask(false)}>
        <T>
          {p.fullName} sai da conta em todos os aparelhos. Lançamentos feitos
          sem conexão e ainda não enviados só vão para o servidor se você
          liberar o acesso de novo.
        </T>
        <Button
          title="Manter acesso"
          disabled={busy}
          onPress={() => ask(false)}
        />
        <Button
          secondary
          title="Desativar acesso"
          disabled={busy}
          onPress={() =>
            run(
              "access",
              () => setActive(api, p.id, false),
              "Acesso desativado.",
            )
          }
        />
      </Sheet>
    );
  return (
    <Sheet title={p.fullName} close={() => !busy && close()}>
      <Note>
        {p.username} · {p.email}
      </Note>
      {p.active ? (
        <Button
          secondary
          title="Desativar acesso"
          disabled={busy}
          onPress={() => ask(true)}
        />
      ) : (
        <Button
          title="Liberar acesso"
          disabled={busy}
          onPress={() =>
            run("access", () => setActive(api, p.id, true), "Acesso liberado.")
          }
        />
      )}
      {answer("access")}
      <T v="label">Perfil</T>
      <Choice
        options={roles.map((r) => roleNames[r])}
        value={roleNames[role]}
        select={(name) => choose(roles.find((r) => roleNames[r] === name)!)}
      />
      <Button
        secondary
        title="Salvar perfil"
        disabled={busy || role === p.role}
        onPress={() =>
          run(
            "role",
            () => setRole(api, p.id, role),
            "Perfil salvo. As telas da pessoa mudam quando ela entrar de novo.",
          )
        }
      />
      {answer("role")}
      <Password
        label="Senha nova"
        value={password}
        onChangeText={type}
        autoComplete="new-password"
      />
      <Note>
        Pelo menos {PASSWORD_MIN} caracteres. A pessoa sai de todos os
        aparelhos.
      </Note>
      <Button
        secondary
        title="Redefinir senha"
        disabled={busy || !password}
        onPress={reset}
      />
      {answer("password")}
    </Sheet>
  );
}
