import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useNetwork, useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import { api } from "@/data/server";
import {
  markRead,
  minimumProblem,
  notices,
  setMissingMinimum,
  type Notice,
} from "@/data/notices";
import { Screen, Panel, Note } from "@/theme/flows";
import { Button, Input, Pill, Row, State, T, s, ui } from "@/theme/ui";
export default function Notices() {
  const { role, canEdit } = useSession(),
    { offline } = useNetwork();
  const allowed = role !== "OPERATOR" && !DEMO;
  const [list, show] = useState<Notice[]>(),
    [error, fail] = useState(""),
    [failed, failMark] = useState(""),
    [busy, work] = useState(false);
  const load = useCallback(async () => {
    fail("");
    try {
      show(await notices(api));
    } catch (e) {
      fail((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (allowed && !offline) void load();
  }, [allowed, offline, load]);
  async function read(id: number) {
    work(true);
    failMark("");
    try {
      await markRead(api, id);
      show((all) => all?.map((n) => (n.id === id ? { ...n, lida: true } : n)));
    } catch (e) {
      failMark((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <Screen title="Avisos" empty="Nenhum aviso">
      {!allowed ? (
        <State
          title={
            DEMO
              ? "Indisponível na demonstração"
              : "Seu perfil não vê os avisos"
          }
        />
      ) : offline ? (
        <State title="Sem conexão" body="Conecte-se para ver os avisos." />
      ) : (
        <>
          {canEdit && <Minimum />}
          <Note error>{failed}</Note>
          {error ? (
            <State
              title="Não foi possível carregar os avisos"
              body={error}
              retry={load}
            />
          ) : !list ? (
            <Note live>Carregando…</Note>
          ) : !list.length ? (
            <State
              title="Nenhum aviso"
              body="Estoque baixo e validade são conferidos uma vez por dia."
            />
          ) : (
            <Panel>
              {list.map((n, i) => (
                <Row key={n.id} last={i === list.length - 1}>
                  <View style={[ui.grow, { gap: s.sm }]}>
                    {!n.lida && <Pill tone="warning">Novo</Pill>}
                    <T v="strong">{n.titulo}</T>
                    {!!n.mensagem && <T v="meta">{n.mensagem}</T>}
                    <Note>
                      {new Date(n.dataCriacao).toLocaleDateString("pt-BR")}
                    </Note>
                    {!n.lida && (
                      <Button
                        secondary
                        title="Marcar como lido"
                        label={"Marcar como lido: " + n.titulo}
                        disabled={busy}
                        onPress={() => read(n.id)}
                      />
                    )}
                  </View>
                </Row>
              ))}
            </Panel>
          )}
        </>
      )}
    </Screen>
  );
}
function Minimum() {
  const { refresh } = useNetwork();
  const [value, type] = useState(""),
    [error, fail] = useState(""),
    [done, finish] = useState(""),
    [busy, work] = useState(false);
  async function save() {
    if (busy) return;
    finish("");
    const problem = minimumProblem(value);
    fail(problem);
    if (problem) return;
    work(true);
    try {
      const n = await setMissingMinimum(api, value);
      type("");
      finish(
        n
          ? `Mínimo definido em ${n} ${n === 1 ? "produto" : "produtos"}. Os avisos de estoque baixo chegam na próxima conferência diária.`
          : "Nenhum produto com estoque estava sem mínimo.",
      );
      void refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <View style={{ gap: s.sm }}>
      <T v="heading">Estoque mínimo</T>
      <Note>
        Vale para os produtos ativos que já tiveram estoque e ainda estão sem
        mínimo. Os que já têm mínimo não mudam.
      </Note>
      <Input
        label="Mínimo em unidades"
        inputMode="numeric"
        keyboardType="number-pad"
        maxLength={6}
        value={value}
        onChangeText={type}
      />
      <Note error>{error}</Note>
      <Note live>{done}</Note>
      <Button
        title={busy ? "Salvando…" : "Definir mínimo"}
        disabled={busy}
        onPress={save}
      />
    </View>
  );
}
