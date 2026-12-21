import { useMemo } from "react";
import { selectAlerts } from "@/data/selectors";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import PackageMinus from "lucide-react-native/icons/package-minus";
import CalendarX2 from "lucide-react-native/icons/calendar-x-2";
import ArrowDownLeft from "lucide-react-native/icons/arrow-down-left";
import ArrowUpRight from "lucide-react-native/icons/arrow-up-right";
import { T, Tap, Page, Row, Logo, State, ui, s, useColors } from "@/theme/ui";
import { Sync, Actions, Load } from "@/theme/controls";
import {
  useToday,
  useProducts,
  useMovements,
  useSession,
} from "@/data/context";
import { movementId } from "@/data/inventory";
import type { Movement } from "@/data/fixtures";
export default function Home() {
  const today = useToday();
  const c = useColors(),
    store = { products: useProducts(), movements: useMovements() },
    { canMove } = useSession(),
    { estado } = useLocalSearchParams();
  const totals = useMemo(
      () => selectAlerts(estado === "vazio" ? [] : store.products, today),
      [estado, store.products, today],
    ),
    moves = estado === "vazio" ? [] : store.movements;
  const alerts = [
    {
      text: "Lotes vencidos",
      Icon: CalendarX2,
      tone: c.danger,
      count: totals.expired,
    },
    {
      text: "Vencem em até 30 dias",
      Icon: CalendarClock,
      tone: c.warning,
      count: totals.soon,
    },
    {
      text: "Estoque baixo",
      Icon: PackageMinus,
      tone: c.neutral,
      count: totals.low,
    },
  ];
  function movement(m: Movement, i: number) {
    const incoming = m.qty > 0,
      Icon = incoming ? ArrowDownLeft : ArrowUpRight,
      color = incoming ? c.accent : c.rose,
      p = store.products.find((x) => x.sku === m.sku);
    const d = new Date(m.at),
      time = d.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      });
    return (
      <Row
        key={movementId(m)}
        arrow={false}
        onPress={() =>
          router.push("/movimentacao?id=" + encodeURIComponent(movementId(m)))
        }
        last={i === Math.min(moves.length, 4) - 1}
      >
        <Icon color={color} size={s.xl} />
        <View style={ui.grow}>
          <T v="strong">{p?.name ?? m.sku}</T>
          <T v="meta" color={c.secondary}>
            {m.reason} ·{" "}
            {d.toDateString() === new Date().toDateString()
              ? time
              : d.toLocaleDateString("pt-BR")}
          </T>
        </View>
        <T v="strong" color={color}>
          {incoming ? "+" : "−"}
          {Math.abs(m.qty)} un.
        </T>
      </Row>
    );
  }
  return (
    <Page>
      <View style={ui.between}>
        <Logo />
        <Sync />
      </View>
      <View style={[ui.between, { marginTop: s.xl, marginBottom: s.page }]}>
        <T v="title">Hoje</T>
        <T color={c.secondary} v="meta">
          {new Date().toLocaleDateString("pt-BR", {
            weekday: "short",
            day: "numeric",
            month: "short",
          })}
        </T>
      </View>
      <Load name="o resumo">
        <View style={[ui.panel, { backgroundColor: c.surface }]}>
          {alerts.some((a) => a.count) ? (
            alerts.map(({ text, Icon, tone, count }, i) => (
              <Row
                key={text}
                last={i === alerts.length - 1}
                onPress={() =>
                  router.navigate({
                    pathname: "/estoque",
                    params: {
                      status: String(i + 1),
                      origem: String(Date.now()),
                    },
                  })
                }
              >
                <View style={[ui.icon, { backgroundColor: tone[0] }]}>
                  <Icon size={s.page} color={tone[1]} />
                </View>
                <T v="label" style={ui.grow}>
                  {text}
                </T>
                <T v="metric">{count}</T>
              </Row>
            ))
          ) : (
            <State
              title="Nenhuma pendência"
              body={
                totals.active
                  ? "Validades e quantidades em dia."
                  : "Ainda não há produtos no estoque."
              }
            />
          )}
        </View>
        {canMove && (
          <View style={ui.section}>
            <T v="heading">Ações rápidas</T>
            <Actions />
          </View>
        )}
        <View style={{ marginTop: s.xl }}>
          <View style={ui.between}>
            <T v="heading" style={{ flexShrink: 1 }}>
              Movimentações
            </T>
            {!!moves.length && (
              <TapAll onPress={() => router.push("/historico")} />
            )}
          </View>
          {moves.length ? (
            moves.slice(0, 4).map(movement)
          ) : (
            <State
              title="Nenhuma movimentação"
              body="As entradas e retiradas vão aparecer aqui."
            />
          )}
        </View>
      </Load>
    </Page>
  );
}

function TapAll({ onPress }: { onPress: () => void }) {
  const c = useColors();
  return (
    <Tap onPress={onPress}>
      <T color={c.accent} v="label">
        Ver todas
      </T>
    </Tap>
  );
}
