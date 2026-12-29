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
  standing,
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
    if (allowed && !offline) void load();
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
          title="Sem internet"
          body="Conecte-se para ver e mudar os acessos da equipe."
        />
      ) : error ? (
        <State
          title="Não foi possível carregar a equipe"
          body={error}
          retry={load}
        />
      ) : !people ? (
        <Note>Carregando…</Note>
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
                {standing(p) !== "active" && (
                  <Pill tone={standing(p) === "waiting" ? "warning" : "danger"}>
                    {standing(p) === "waiting" ? "Aguardando" : "Sem acesso"}
                  </Pill>
                )}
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
    [error, fail] = useState(""),
    [done, finish] = useState(""),
    [busy, set] = useState(false);
  async function run(action: () => Promise<Person | void>, message: string) {
    if (busy) return;
    set(true);
    fail("");
    finish("");
    try {
      const next = await action();
      if (next) changed(next);
      finish(message);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      set(false);
      ask(false);
    }
  }
  async function reset() {
    const problem = passwordProblem(password);
    finish("");
    fail(problem);
    if (problem) return;
    await run(async () => {
      await resetPassword(api, p.id, password);
      type("");
    }, "Senha redefinida. Avise a pessoa: ela precisa entrar de novo.");
  }
  if (asking)
    return (
      <Sheet title="Desativar acesso?" close={() => !busy && ask(false)}>
        <T>
          {p.fullName} sai da conta em todos os aparelhos. Lançamentos feitos
          sem internet e ainda não enviados só sobem se você liberar o acesso de
          novo.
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
            run(() => setActive(api, p.id, false), "Acesso desativado.")
          }
        />
      </Sheet>
    );
  return (
    <Sheet title={p.fullName} close={() => !busy && close()}>
      <Note>
        {p.username} · {p.email}
      </Note>
      <Note error>{error}</Note>
      <Note>{done}</Note>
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
            run(() => setActive(api, p.id, true), "Acesso liberado.")
          }
        />
      )}
      <T v="label">Papel</T>
      <Choice
        options={roles.map((r) => roleNames[r])}
        value={roleNames[role]}
        select={(name) => choose(roles.find((r) => roleNames[r] === name)!)}
      />
      <Button
        secondary
        title="Salvar papel"
        disabled={busy || role === p.role}
        onPress={() =>
          run(
            () => setRole(api, p.id, role),
            "Papel salvo. As telas da pessoa mudam quando ela entrar de novo.",
          )
        }
      />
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
    </Sheet>
  );
}
