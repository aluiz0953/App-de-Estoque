import { useEffect, useState } from "react";
import { router } from "expo-router";
import { useNetwork, useSession } from "@/data/context";
import { DEMO } from "@/data/config";
import { api } from "@/data/server";
import {
  createProduct,
  marginPct,
  productProblem,
  toCents,
  type ProductForm,
} from "@/data/products";
import { Choice, Note, Screen } from "@/theme/flows";
import { Button, Input, State } from "@/theme/ui";
const empty: ProductForm = {
  brand: "",
  line: "",
  sku: "",
  name: "",
  type: "",
  fragrance: "",
  cost: "",
  price: "",
  min: "",
};
type Brand = { id: number; nome: string };
type Line = { nome: string; marca: Brand };
export default function NewProduct() {
  const { canEdit } = useSession(),
    { offline, refresh } = useNetwork();
  const allowed = canEdit && !DEMO;
  const [data, set] = useState(empty),
    [existing, load] = useState<{ brands: Brand[]; lines: Line[] }>({
      brands: [],
      lines: [],
    }),
    [error, fail] = useState(""),
    [done, finish] = useState(""),
    [busy, work] = useState(false);
  useEffect(() => {
    if (!allowed || offline) return;
    let on = true;
    Promise.all([
      api.get<Brand[]>("/api/marcas"),
      api.get<Line[]>("/api/linhas"),
    ]).then(
      ([brands, lines]) => on && load({ brands, lines }),
      () => {}, // sem a lista dá para digitar o nome: o envio confere de novo no servidor
    );
    return () => {
      on = false;
    };
  }, [allowed, offline]);
  const field = (name: keyof ProductForm) => ({
    value: data[name],
    onChangeText: (v: string) => set((d) => ({ ...d, [name]: v })),
  });
  const pick = (name: "brand" | "line") => (v: string) =>
    set((d) => ({ ...d, [name]: v }));
  const lines = existing.lines
    .filter(
      (l) => l.marca.nome.toLowerCase() === data.brand.trim().toLowerCase(),
    )
    .map((l) => l.nome);
  const margin = marginPct(
    (toCents(data.cost) ?? 0) / 100,
    (toCents(data.price) ?? 0) / 100,
  );
  async function save() {
    if (busy) return;
    finish("");
    const problem = productProblem(data);
    fail(problem);
    if (problem) return;
    work(true);
    try {
      const sku = await createProduct(api, data);
      if (await refresh())
        router.replace({ pathname: "/produto", params: { sku } });
      else {
        set(empty);
        finish(
          "Produto cadastrado. Ele aparece no estoque quando os dados forem atualizados.",
        );
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <Screen title="Novo produto" empty="Nenhum produto">
      {!allowed ? (
        <State
          title={
            DEMO
              ? "Indisponível na demonstração"
              : "Só a administração e a gerência cadastram produtos"
          }
        />
      ) : offline ? (
        <State
          title="Sem conexão"
          body="Conecte-se para cadastrar um produto."
        />
      ) : (
        <>
          <Input label="Marca" maxLength={100} {...field("brand")} />
          <Choice
            options={existing.brands.map((b) => b.nome)}
            value={data.brand}
            select={pick("brand")}
          />
          <Input label="Linha" maxLength={100} {...field("line")} />
          <Choice options={lines} value={data.line} select={pick("line")} />
          <Input
            label="SKU"
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={50}
            {...field("sku")}
          />
          <Input label="Nome do produto" maxLength={200} {...field("name")} />
          <Input label="Tipo (opcional)" maxLength={50} {...field("type")} />
          <Input
            label="Fragrância (opcional)"
            maxLength={100}
            {...field("fragrance")}
          />
          <Input
            label="Custo em reais (opcional)"
            inputMode="decimal"
            {...field("cost")}
          />
          <Input
            label="Preço de venda em reais"
            inputMode="decimal"
            {...field("price")}
          />
          {margin !== null && (
            <Note>Margem de {margin.toLocaleString("pt-BR")}%</Note>
          )}
          <Input
            label="Estoque mínimo (opcional)"
            inputMode="numeric"
            maxLength={6}
            {...field("min")}
          />
          <Note error>{error}</Note>
          <Note live>{done}</Note>
          <Button
            title={busy ? "Salvando…" : "Cadastrar produto"}
            disabled={busy}
            onPress={save}
          />
        </>
      )}
    </Screen>
  );
}
