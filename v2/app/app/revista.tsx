import { Presence } from "@/theme/ui";
import { Reveal, Skeleton } from "@/theme/Skeleton";
import { useEffect, useState } from "react";
import { Platform, View, Text, useWindowDimensions } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { router, useLocalSearchParams, useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import X from "lucide-react-native/icons/x";
import BookOpen from "lucide-react-native/icons/book-open";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  clamp,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useCatalogs, useNetwork } from "@/data/context";
import { DEMO } from "@/data/config";
import { disponivel, processamento, type Revista } from "@/data/revistas";
import { Paper, pageRatio } from "@/theme/catalog";
import { Load } from "@/theme/controls";
import {
  Button,
  Input,
  Note,
  Sheet,
  State,
  T,
  Tap,
  ui,
  s,
  type,
  useColors,
} from "@/theme/ui";

function SheetPage({
  item,
  page,
  width,
  height,
  turn,
  toggle,
}: {
  item: Revista;
  page: number;
  width: number;
  height: number;
  turn: (n: number) => void;
  toggle: () => void;
}) {
  const { offline } = useNetwork(),
    focused = useIsFocused();
  const ratio = pageRatio(item);
  const w = Math.min(width, height * ratio);
  const scale = useSharedValue(1),
    x = useSharedValue(0),
    y = useSharedValue(0);
  const start = useSharedValue({ scale: 1, x: 0, y: 0, fx: 0, fy: 0 });
  function place(z: number, dx: number, dy: number) {
    "worklet";
    const mx = Math.max(0, (w * z - width) / 2),
      my = Math.max(0, ((w / ratio) * z - height) / 2);
    scale.set(z);
    x.set(clamp(dx, -mx, mx));
    y.set(clamp(dy, -my, my));
  }
  const pinch = Gesture.Pinch()
    .onStart((e) => {
      start.set({
        scale: scale.get(),
        x: x.get(),
        y: y.get(),
        fx: e.focalX - width / 2,
        fy: e.focalY - height / 2,
      });
    })
    .onUpdate((e) => {
      const a = start.get(),
        z = clamp(a.scale * e.scale, 1, 5);
      place(
        z,
        e.focalX - width / 2 - ((a.fx - a.x) * z) / a.scale,
        e.focalY - height / 2 - ((a.fy - a.y) * z) / a.scale,
      );
    });
  const pan = Gesture.Pan()
    .maxPointers(1)
    .minDistance(s.md)
    .onStart(() => {
      start.set({ scale: scale.get(), x: x.get(), y: y.get(), fx: 0, fy: 0 });
    })
    .onUpdate((e) => {
      const a = start.get();
      if (a.scale > 1)
        place(a.scale, a.x + e.translationX, a.y + e.translationY);
    })
    .onEnd((e) => {
      if (
        scale.get() === 1 &&
        Math.abs(e.translationX) > Math.abs(e.translationY) &&
        (Math.abs(e.translationX) > width / 6 || Math.abs(e.velocityX) > 500)
      )
        scheduleOnRN(turn, page + (e.translationX < 0 ? 1 : -1));
    });
  const twice = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(260)
    .onEnd((e, ok) => {
      if (ok)
        place(
          scale.get() > 1 ? 1 : 2.5,
          (width / 2 - e.x) * 1.5,
          (height / 2 - e.y) * 1.5,
        );
    });
  const tap = Gesture.Tap().onEnd((_, ok) => {
    if (ok) scheduleOnRN(toggle);
  });
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() },
      { scale: scale.get() },
    ],
  }));
  return (
    <GestureDetector
      gesture={Gesture.Race(pinch, pan, Gesture.Exclusive(twice, tap))}
      touchAction="none"
    >
      <View
        style={[ui.grow, ui.center, { overflow: "hidden" }]}
        collapsable={false}
      >
        <Animated.View pointerEvents="none" style={style}>
          <Paper
            prefetch={focused && !offline}
            item={item}
            page={page}
            width={w}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

export default function Reader() {
  const { id, pagina, painel, estado, controles } = useLocalSearchParams();
  const catalogs = useCatalogs(),
    { offline } = useNetwork(),
    c = useColors();
  const item =
      DEMO && estado === "processando"
        ? processamento
        : catalogs.find((r) => r.id === Number(id)),
    total = item?.totalPaginas ?? 1;
  const [page, setPage] = useState(() =>
    Number.isInteger(Number(pagina)) &&
    Number(pagina) > 0 &&
    Number(pagina) <= total
      ? Number(pagina)
      : 1,
  );
  const [show, setShow] = useState(controles !== "0"),
    [jump, open] = useState(painel === "pagina"),
    [value, enter] = useState("");
  const { width, height } = useWindowDimensions(),
    safe = useSafeAreaInsets();
  const valid = item && estado !== "vazio" && item.status === "PRONTA";
  const visible =
    show ||
    !valid ||
    estado === "erro" ||
    estado === "carregando" ||
    !disponivel(item, page, offline);
  const focused = useIsFocused();
  function close() {
    router.canGoBack() ? router.back() : router.replace("/revistas");
  }
  function turn(n: number) {
    if (n >= 1 && n <= total) setPage(n);
  }
  function submit() {
    if (Number(value) >= 1 && Number(value) <= total) {
      turn(Number(value));
      open(false);
      enter("");
    }
  }
  useEffect(() => {
    if (Platform.OS !== "web" || !focused || jump) return;
    function key(e: KeyboardEvent) {
      if (e.key === "ArrowLeft") turn(page - 1);
      if (e.key === "ArrowRight") turn(page + 1);
      if (e.key === "Escape") close();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [focused, jump, page, total]);
  const bar = visible ? s.touch : 0;
  const ratio = item ? pageRatio(item) : 3 / 4;
  const h = Math.max(1, height - safe.top - safe.bottom - bar * 2);
  return (
    <SafeAreaView style={[ui.grow, { backgroundColor: c.canvas }]}>
      {focused && <StatusBar hidden={!visible} />}
      {visible && (
        <View
          style={[
            ui.between,
            { paddingHorizontal: s.sm, backgroundColor: c.surface },
          ]}
        >
          <Tap label="Fechar revista" onPress={close} style={ui.center}>
            <X color={c.ink} />
          </Tap>
          <Text
            numberOfLines={1}
            style={[ui.grow, type.strong, { color: c.ink }]}
          >
            {item && estado !== "vazio"
              ? item.marcaNome + " · " + item.titulo
              : "Revista"}
          </Text>
          {offline && (
            <T v="badge" color={c.warning[1]}>
              Sem conexão
            </T>
          )}
        </View>
      )}
      <Reveal busy={estado === "carregando"} style={ui.grow}>
        {estado === "carregando" ? (
          <View style={[ui.center, { height: h }]}>
            <Skeleton
              w={Math.min(width - safe.left - safe.right, h * ratio)}
              h={Math.min((width - safe.left - safe.right) / ratio, h)}
            />
          </View>
        ) : (
          <Load name="a revista">
            {!valid ? (
              <State
                title={
                  !item || estado === "vazio"
                    ? "Revista não encontrada"
                    : "Revista em processamento"
                }
                body="Volte à lista para escolher outra revista."
              />
            ) : (
              <>
                {disponivel(item, page, offline) ? (
                  <SheetPage
                    key={item.id + "-" + page + "-" + (width > height)}
                    page={page}
                    item={item}
                    width={width - safe.left - safe.right}
                    height={h}
                    turn={turn}
                    toggle={() => setShow((v) => !v)}
                  />
                ) : (
                  <View style={[ui.grow, ui.center, { padding: s.page }]}>
                    <T v="strong">Página {page} indisponível</T>
                    <T>Conecte-se para abrir esta página.</T>
                    {item.salvas.some((n) => n > 0) && (
                      <Tap
                        onPress={() => turn(item.salvas.find((n) => n > 0)!)}
                      >
                        <T v="label" color={c.accent}>
                          Abrir página salva
                        </T>
                      </Tap>
                    )}
                  </View>
                )}
                {visible && (
                  <View
                    style={[
                      ui.between,
                      { paddingHorizontal: s.sm, backgroundColor: c.surface },
                    ]}
                  >
                    <Tap
                      label="Página anterior"
                      disabled={page === 1}
                      onPress={() => turn(page - 1)}
                      style={ui.center}
                    >
                      <ChevronLeft color={c.accent} />
                    </Tap>
                    <Tap
                      label={page + " de " + total + ". Ir para página"}
                      onPress={() => open(true)}
                      style={ui.row}
                    >
                      <BookOpen color={c.accent} size={s.page} />
                      <T v="strong" color={c.accent}>
                        {page} de {total}
                      </T>
                    </Tap>
                    <Tap
                      label="Próxima página"
                      disabled={page === total}
                      onPress={() => turn(page + 1)}
                      style={ui.center}
                    >
                      <ChevronRight color={c.accent} />
                    </Tap>
                  </View>
                )}
                <Presence>
                  {jump && (
                    <Sheet title="Ir para página" close={() => open(false)}>
                      <Input
                        autoFocus
                        label={"Página de 1 a " + total}
                        value={value}
                        keyboardType="number-pad"
                        onChangeText={(v) => enter(v.replace(/\D/g, ""))}
                        maxLength={3}
                        onSubmitEditing={submit}
                      />
                      {offline && (
                        <T v="meta">
                          Páginas salvas:{" "}
                          {item.salvas
                            .filter((n) => n > 0)
                            .sort((a, b) => a - b)
                            .join(", ") || "nenhuma"}
                        </T>
                      )}
                      <Note error>
                        {!!value &&
                          (+value < 1 || +value > total) &&
                          `Informe um número entre 1 e ${total}.`}
                      </Note>
                      <Button
                        title="Ir para página"
                        disabled={+value < 1 || +value > total}
                        onPress={submit}
                      />
                    </Sheet>
                  )}
                </Presence>
              </>
            )}
          </Load>
        )}
      </Reveal>
    </SafeAreaView>
  );
}
