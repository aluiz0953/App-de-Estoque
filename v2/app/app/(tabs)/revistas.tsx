import { Presence } from "@/theme/ui";
import { memo, useMemo, useCallback } from "react";
import { feed, Cell } from "@/theme/list";
import { processamento, type Revista } from "@/data/revistas";
const key = (item: Revista) => String(item.id);
const MagazineRow = memo(function MagazineRow({
  item,
  first,
  last,
  params,
  setRemove,
}: {
  item: Revista;
  first: boolean;
  last: boolean;
  params: Record<string, string | string[]>;
  setRemove: (id: number) => void;
}) {
  const { canEdit } = useSession(),
    { offline } = useNetwork(),
    c = useColors();
  const pending = item.status === "PROCESSANDO",
    saved = item.salvas.filter((n) => n > 0),
    blocked = pending || (offline && !saved.length);
  const content = (
    <>
      <Paper item={item} />
      <View style={[ui.grow, { gap: s.x }]}>
        <T v="label" color={c.secondary}>
          {item.marcaNome}
        </T>
        <T v="strong">{item.titulo}</T>
        <Note>{count(item.totalPaginas)}</Note>
        {pending ? (
          <Pill tone="warning">Processando</Pill>
        ) : offline &&
          (DEMO || item.oficial || item.remota) && // as antigas, só locais, não têm imagem
          (saved.length ||
            item.salvas.includes(0) ||
            !(item.oficial || item.remota)) ? (
          <T v="label" color={saved.length ? c.accent : c.secondary}>
            {saved.length
              ? saved.length + " de " + item.totalPaginas + " salvas"
              : "Precisa de conexão"}
          </T>
        ) : null}
      </View>
    </>
  );
  return (
    <Cell first={first} last={last}>
      <View
        style={[
          ui.row,
          {
            gap: s.x,
            paddingVertical: s.lg,
            borderColor: c.border,
            borderBottomWidth: last ? 0 : 1,
          },
        ]}
      >
        {blocked ? (
          <View style={[ui.grow, ui.row]}>{content}</View>
        ) : (
          <Tap
            style={[ui.grow, ui.row]}
            label={
              "Abrir " +
              item.titulo +
              ", " +
              item.marcaNome +
              ", " +
              count(item.totalPaginas)
            }
            onPress={() =>
              router.push({
                pathname: "/revista",
                params: {
                  ...params,
                  id: item.id,
                  pagina: offline ? saved[0] : 1,
                },
              })
            }
          >
            {content}
          </Tap>
        )}
        {canEdit && !offline && !pending && (
          <Tap
            label={"Excluir " + item.titulo}
            style={ui.center}
            onPress={() => setRemove(item.id)}
          >
            <Trash2 color={c.secondary} size={s.page} />
          </Tap>
        )}
      </View>
    </Cell>
  );
});
import { useState } from "react";
import { Linking, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import ExternalLink from "lucide-react-native/icons/external-link";
import Plus from "lucide-react-native/icons/plus";
import Trash2 from "lucide-react-native/icons/trash-2";
import { brandNames } from "@/data/products";
import {
  useCatalogs,
  useNetwork,
  useProducts,
  useSession,
} from "@/data/context";
import { DEMO } from "@/data/config";
import { Screen, Choice, Panel, Note } from "@/theme/flows";
import {
  Tap,
  T,
  Button,
  State,
  Sheet,
  ui,
  s,
  useColors,
  Pill,
} from "@/theme/ui";
import { Paper, count } from "@/theme/catalog";

export default function Revistas() {
  const catalogs = useCatalogs(),
    { offline, manage, syncMagazines } = useNetwork(),
    { canEdit } = useSession(),
    c = useColors(),
    products = useProducts(),
    brands = useMemo(
      () =>
        brandNames([
          ...products,
          ...catalogs.map((r) => ({ brand: r.marcaNome })),
        ]),
      [products, catalogs],
    );
  const [stale, setStale] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (offline) return;
      setStale(false);
      syncMagazines().catch(() => setStale(true));
    }, [offline, syncMagazines]),
  );
  const { marca, estado, excluir, tema, perfil } = useLocalSearchParams();
  const [brand, select] = useState<string>(
    brands[Number(marca) - 1] ?? "Todas",
  );
  const [remove, setRemove] = useState(Number(excluir)),
    [error, fail] = useState(false),
    [busy, setBusy] = useState(false);
  const selected = catalogs.find((r) => r.id === remove);
  const rows = useMemo(
    () =>
      DEMO && estado === "processando"
        ? [processamento]
        : catalogs.filter((r) => brand === "Todas" || brand === r.marcaNome),
    [brand, catalogs, estado],
  );
  const empty =
    brand === "Natura"
      ? "Natura: revista ainda não adicionada"
      : catalogs.length
        ? "Nenhuma revista nesta seleção"
        : "Nenhuma revista cadastrada";
  function close() {
    if (!busy) {
      setRemove(0);
      fail(false);
    }
  }
  async function confirm() {
    setBusy(true);
    try {
      await manage(remove);
      setRemove(0);
    } catch {
      fail(true);
    } finally {
      setBusy(false);
    }
  }
  const params = useMemo(
    () => ({
      ...(offline ? { sync: "offline" } : {}),
      ...(tema ? { tema } : {}),
      ...(perfil ? { perfil } : {}),
    }),
    [offline, tema, perfil],
  );
  const render = useCallback(
    ({ item, index }: { item: Revista; index: number }) => (
      <MagazineRow
        item={item}
        first={index === 0}
        last={index === rows.length - 1}
        params={params}
        setRemove={setRemove}
      />
    ),
    [params, rows.length],
  );
  const add = canEdit && !offline && (
    <Button
      icon={Plus}
      title="Nova revista"
      onPress={() => router.push({ pathname: "/nova-revista", params })}
    />
  );
  return (
    <Screen
      body={feed(rows, key, render)}
      tab
      title="Revistas"
      empty={brand === "Natura" ? empty : "Nenhuma revista cadastrada"}
      emptyAction={add}
    >
      {offline && (
        <Note>
          Só as páginas salvas abrem agora. Conecte-se para consultar as demais.
        </Note>
      )}
      <Note error>
        {stale && "Não foi possível atualizar a lista de revistas."}
      </Note>
      {add}
      {!!catalogs.length && estado !== "processando" && (
        <Choice options={["Todas", ...brands]} value={brand} select={select} />
      )}
      {!offline && (brand === "Todas" || brand === "O Boticário") && (
        <Button
          secondary
          icon={ExternalLink}
          title="Revista oficial O Boticário"
          onPress={() =>
            void Linking.openURL("https://catalogoloja.boticario.com.br/ssp/")
          }
        />
      )}
      {!rows.length && <State title={empty} />}
      <Presence>
        {canEdit && !offline && selected && (
          <Sheet title="Excluir revista?" close={close}>
            <T v="strong">
              {selected.marcaNome} · {selected.titulo}
            </T>
            <T>
              {selected.remota
                ? "A revista e todas as páginas serão removidas para todas as pessoas."
                : "A revista e todas as páginas salvas serão removidas deste aparelho."}
            </T>
            <Note error>
              {error && "Não foi possível excluir. Tente de novo."}
            </Note>
            <Tap
              disabled={busy}
              style={[ui.center, { backgroundColor: c.danger[0] }]}
              onPress={confirm}
            >
              <T color={c.danger[1]} v="strong">
                Excluir revista
              </T>
            </Tap>
            <Button secondary title="Cancelar" onPress={close} />
          </Sheet>
        )}
      </Presence>
    </Screen>
  );
}
