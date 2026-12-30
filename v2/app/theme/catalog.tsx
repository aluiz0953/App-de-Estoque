import { useReducedMotion } from "react-native-reanimated";
import { Reveal, Skeleton } from "./Skeleton";
import { Image } from "expo-image";
import { Platform, StyleSheet } from "react-native";
import { useNetwork } from "@/data/context";
import { DEMO } from "@/data/config";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import {
  descricao,
  endereco,
  vizinhas,
  imagem,
  type Revista,
} from "@/data/revistas";
import { s, type, ui, useColors, T } from "./ui";

export function pageRatio(item: Revista) {
  if (!item.oficial) return 3 / 4;
  return item.id === 1002 ? 900 / 1350 : 900 / 1269;
}

function source(id: number, page: number) {
  if (Platform.OS === "web" && !page) return imagem(id) + "-mini.jpg";
  return endereco(
    id,
    page,
    Platform.OS === "web",
    process.env.EXPO_PUBLIC_API_URL ?? process.env.EXPO_PUBLIC_API_BASE_URL,
  );
}

function CatalogImage({
  item,
  page,
  width,
  prefetch,
}: {
  item: Revista;
  page: number;
  width: number;
  prefetch: boolean;
}) {
  const { id, totalPaginas } = item;
  const { offline, cachePage } = useNetwork();
  const c = useColors();
  const reduced = useReducedMotion();
  const uri = source(id, page);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  useEffect(() => {
    if (!prefetch || !page || status !== "ready") return;
    for (const n of vizinhas(page, totalPaginas)) {
      const url = source(id, n);
      if (url)
        void Image.prefetch(url, "disk")
          .then((ok) => {
            if (ok) cachePage(id, n);
          })
          .catch(() => {});
    }
  }, [prefetch, page, totalPaginas, id, status, cachePage]);
  const failed =
    !uri || status === "error" || (offline && !item.salvas.includes(page));
  const reason = offline ? "Precisa de conexão" : "Imagem indisponível";
  return (
    <View
      accessible={failed}
      accessibilityRole={failed ? "image" : undefined}
      accessibilityLabel={
        failed ? descricao(item, page) + ". " + reason : undefined
      }
      style={[
        ui.center,
        {
          width,
          aspectRatio: pageRatio(item),
          backgroundColor: status === "ready" ? c.surface : c.border,
        },
      ]}
    >
      {failed ? (
        <T
          v={page ? "strong" : "small"}
          style={{ textAlign: "center", padding: s.sm }}
        >
          {reason}
        </T>
      ) : (
        <>
          {status === "loading" && (
            <Reveal busy style={StyleSheet.absoluteFill}>
              <Skeleton h="100%" />
            </Reveal>
          )}
          <Image
            testID={imagem(id, page)}
            accessibilityLabel={descricao(item, page)}
            source={{ uri }}
            transition={reduced ? 0 : 130}
            recyclingKey={uri}
            cachePolicy="disk"
            priority={page ? "high" : "normal"}
            allowDownscaling
            contentFit="contain"
            onLoad={() => {
              setStatus("ready");
              cachePage(id, page);
            }}
            onError={() => setStatus("error")}
            style={StyleSheet.absoluteFill}
          />
        </>
      )}
    </View>
  );
}
export function Paper({
  item,
  prefetch = false,
  page = 0,
  width = s.portrait,
}: {
  item: Revista;
  prefetch?: boolean;
  page?: number;
  width?: number;
}) {
  const c = useColors(),
    compact = width < s.art,
    pad = compact ? s.sm : s.page;
  const color =
    item.marcaId === 1 ? c.accent : item.marcaId === 2 ? c.ink : c.rose;
  if (item.oficial)
    return (
      <CatalogImage
        key={item.id + "-" + page}
        item={item}
        page={page}
        width={width}
        prefetch={prefetch}
      />
    );
  // O app ainda não guarda as imagens das revistas adicionadas nele.
  const note = DEMO ? "Exemplo" : "Sem imagem";
  return (
    <View
      testID={imagem(item.id, page)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={descricao(item, page) + ". " + note}
      style={{
        width,
        aspectRatio: 3 / 4,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.border,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          backgroundColor: color,
          height: "38%",
          justifyContent: "flex-end",
          padding: pad,
        }}
      >
        <Text
          numberOfLines={2}
          style={[compact ? type.badge : type.heading, { color: c.surface }]}
        >
          {item.marcaNome}
        </Text>
      </View>
      <View
        style={[ui.grow, { padding: pad, justifyContent: "space-between" }]}
      >
        <Text
          numberOfLines={compact ? 2 : 3}
          style={[
            compact ? type.badge : type.title,
            { color: c.ink, flexShrink: 1 },
          ]}
        >
          {item.titulo}
        </Text>
        <View style={ui.between}>
          <T v={compact ? "small" : "strong"} color={c.secondary}>
            {note}
          </T>
          {!!page && <T v={compact ? "label" : "metric"}>{page}</T>}
        </View>
      </View>
    </View>
  );
}
export function count(n: number) {
  return n + (n === 1 ? " página" : " páginas");
}
