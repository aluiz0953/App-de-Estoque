import { useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { getDocumentAsync } from "expo-document-picker";
import { pages as countPages } from "@/data/pdf";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import FileText from "lucide-react-native/icons/file-text";
import { brands } from "@/data/fixtures";
import { criar, enviar, finalizar } from "@/data/revistas";
import { useNetwork, useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import { Choice, Note, Screen } from "@/theme/flows";
import { count } from "@/theme/catalog";
import { Button, Input, T, State, ui, s, useColors } from "@/theme/ui";

export default function NewMagazine() {
  const { offline, manage } = useNetwork(),
    { role, canEdit } = useSession(),
    c = useColors();
  const { estado } = useLocalSearchParams();
  const [brand, select] = useState(""),
    [title, setTitle] = useState(""),
    [pdf, setPdf] = useState<{ name: string; pages: number }>(),
    [error, fail] = useState(""),
    [reading, read] = useState(false);
  // O andamento só existe na demonstração: o app de verdade não processa as páginas.
  const [progress, setProgress] = useState<number | null>(
    DEMO && estado === "processando" ? 12 : null,
  );
  const active = useRef(true),
    saving = useRef(false),
    allowed = useRef(false);
  allowed.current = canEdit && !offline;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  function back() {
    router.canGoBack() ? router.back() : router.replace("/revistas");
  }
  async function pick() {
    fail("");
    try {
      const result = await getDocumentAsync({
        type: "application/pdf",
        base64: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      read(true);
      setPdf(undefined);
      const asset = result.assets[0];
      const pages = await countPages(asset);
      if (pages < 1 || pages > 200)
        return fail("Escolha um PDF com 1 a 200 páginas.");
      setPdf({ name: asset.name, pages });
    } catch (e) {
      if (e instanceof RangeError && Platform.OS !== "web")
        return fail("Para PDFs acima de 2 MB, use o computador.");
      fail("Não foi possível ler o arquivo. Escolha um PDF válido, sem senha.");
    } finally {
      read(false);
    }
  }
  async function submit() {
    if (!pdf || saving.current) return;
    saving.current = true;
    fail("");
    try {
      let item = criar(
        {
          marcaId: brands.findIndex((b) => b === brand) + 1,
          titulo: title,
          totalPaginas: pdf.pages,
        },
        role,
      );
      if (DEMO) setProgress(0);
      for (let n = 0; n <= pdf.pages; n++) {
        if (DEMO)
          await new Promise((resolve) =>
            setTimeout(resolve, Math.max(20, 1200 / pdf.pages)),
          );
        if (!active.current) return;
        if (!allowed.current) throw Error();
        item = enviar(item, n, role);
        if (DEMO) setProgress(n);
      }
      await manage(finalizar(item, role));
      if (active.current) router.replace("/revistas");
    } catch {
      setProgress(null);
      fail(
        "Não foi possível salvar a revista. Confira a conexão e tente de novo.",
      );
    } finally {
      saving.current = false;
    }
  }
  const total = pdf?.pages ?? 48;
  const ratio = useSharedValue(0),
    reduced = useReducedMotion();
  useEffect(() => {
    const target = (progress ?? 0) / total;
    ratio.set(reduced ? target : withTiming(target, { duration: 80 }));
  }, [progress, total, reduced, ratio]);
  const bar = useAnimatedStyle(() => ({
    transform: [{ scaleX: ratio.get() }],
  }));
  return (
    <Screen title="Nova revista" empty="Nenhum PDF selecionado" back={back}>
      <View
        style={[
          ui.column,
          { width: "100%", maxWidth: s.form, alignSelf: "center" },
        ]}
      >
        {!canEdit ? (
          <State
            title="Somente leitura"
            body="Só a administração e a gerência podem adicionar revistas."
          />
        ) : offline ? (
          <State
            title="Sem conexão"
            body="Conecte-se para adicionar uma revista."
          />
        ) : progress !== null ? (
          <View style={ui.section}>
            <T v="heading">{title || "Ciclo 12"}</T>
            <T>
              Processando · {progress} de {total} páginas
            </T>
            <View
              style={{ height: s.sm, backgroundColor: c.border }}
              accessibilityRole="progressbar"
              aria-label="Páginas processadas"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={progress}
            >
              <Animated.View
                style={[
                  {
                    height: s.sm,
                    transformOrigin: "left",
                    backgroundColor: c.accent,
                  },
                  bar,
                ]}
              />
            </View>
            <Note>
              Simulação local. Ao sair, o processamento será interrompido.
            </Note>
          </View>
        ) : (
          <>
            <T v="label">Marca</T>
            <Choice options={[...brands]} value={brand} select={select} />
            <Input
              label="Título da revista"
              value={title}
              onChangeText={setTitle}
              maxLength={150}
              placeholder="Ex.: Ciclo 12"
            />
            <View style={ui.column}>
              <T v="label">PDF da revista</T>
              {Platform.OS !== "web" && (
                <Note>
                  No celular, até 2 MB. Para arquivos maiores, use o computador.
                </Note>
              )}
              {pdf && (
                <T>
                  {pdf.name} · {count(pdf.pages)}
                </T>
              )}
              <Button
                secondary
                icon={FileText}
                title={
                  reading ? "Lendo PDF…" : pdf ? "Trocar PDF" : "Escolher PDF"
                }
                disabled={reading}
                onPress={pick}
              />
              <Note>
                {DEMO
                  ? "Até 200 páginas. A demonstração lê a quantidade de páginas e usa imagens de exemplo. O PDF fica no aparelho."
                  : "Até 200 páginas. Por enquanto, o app guarda só o título e a quantidade de páginas, e só neste aparelho. As imagens das páginas não aparecem."}
              </Note>
            </View>
            <Note error>{error}</Note>
            <Button
              title="Adicionar revista"
              disabled={!pdf || !brand || !title.trim() || reading}
              onPress={submit}
            />
          </>
        )}
      </View>
    </Screen>
  );
}
