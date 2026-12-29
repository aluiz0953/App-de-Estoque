import { memo, useMemo } from "react";
import { feed, Cell } from "@/theme/list";
import { useProducts } from "@/data/context";
import { examples, type Product } from "@/data/fixtures";
import { DEMO } from "@/data/config";
import { Link, Redirect } from "expo-router";
import { View, Pressable, StyleSheet } from "react-native";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Page, T, ui, s, useColors } from "@/theme/ui";
function buildEntries(products: Product[]) {
  const { exampleOrders, exampleMovements } = examples(products);
  const sample = products[0].sku,
    empty = products[1]?.sku ?? sample;
  const paths: Record<string, string> = {
    "Leitor de revista": "revista?id=1001",
    "Nova revista": "nova-revista",
    "Entrada de romaneio": "entrada",
    "Dados do lote": "entrada?sku=" + sample,
    "Revisar romaneio": "entrada?etapa=revisao",
    "Editar lote": "entrada?etapa=editar",
    "Retirada por lote": "retirar?sku=" + sample,
    "Novo pedido": "novo-pedido",
    "Item do pedido": "novo-pedido?sku=" + sample,
    "Resumo do pedido": "novo-pedido?exemplo=1",
    "Detalhe do pedido": "pedido?exemplo=1&id=" + exampleOrders[0].id,
    Histórico: "historico",
    "Minha conta": "conta",
    "Detalhe da movimentação": "movimentacao?exemplo=1",
  };
  const sections: Record<string, Record<string, string>> = {
    Login: {
      Entrar: "",
      "Campos vazios": "?estado=vazio",
      Carregando: "?estado=carregando",
      "Credenciais incorretas": "?estado=erro",
    },
    Hoje: {
      "Ilha flutuante (tema claro)": "?tema=claro",
      "Resumo do dia": "",
      Sincronização: "?sync=detalhes",
      "Sem conexão": "?sync=offline",
      "Somente leitura": "?perfil=auditor",
    },
    Estoque: {
      "Ilha oculta ao tocar na busca": "?tema=claro",
      "Lista de produtos": "",
      Marca: "?painel=0",
      Situação: "?painel=1",
      Ordenação: "?painel=2",
      "Lotes vencidos": "?status=1",
      "Vencem em até 30 dias": "?status=2",
      "Estoque baixo": "?status=3",
      "Sem estoque": "?status=4",
      Disponíveis: "?status=5",
      "Busca sem resultados": "?busca=xyz000",
    },
    Produto: {
      ...Object.fromEntries(
        products.slice(0, 6).map((p) => [p.name, "?sku=" + p.sku]),
      ),
      "Sem lotes": "?sku=" + empty,
      "Não encontrado": "?sku=000",
      "Gerenciar produto": "?acao=menu",
      "Editar produto": "?acao=editar",
      "Arquivar produto": "?sku=" + empty + "&acao=arquivar",
      "Somente leitura": "?perfil=auditor",
    },
    "Entrada de romaneio": { "Buscar ou ler código": "" },
    "Dados do lote": { "Informar lote e custo": "" },
    "Revisar romaneio": { "Conferir dois produtos": "" },
    "Editar lote": { "Corrigir ou remover": "" },
    Retirar: {
      "Escolher produto": "",
      "Estoque insuficiente": "?sku=" + sample + "&estado=insuficiente",
      "Sem saldo": "?sku=" + empty,
    },
    "Retirada por lote": {
      "Selecionar motivo": "",
      "Descarte de vencidos": "?motivo=Vencido",
      "Divisão entre lotes": "?motivo=Venda&quantidade=4",
    },
    Revistas: {
      "Todas as marcas": "",
      Natura: "?marca=1",
      "O Boticário": "?marca=2",
      Jequiti: "?marca=3",
      "Em processamento": "?estado=processando",
      "Excluir revista": "?excluir=1001",
      "Sem conexão": "?sync=offline",
      Operador: "?perfil=operador",
      Auditor: "?perfil=auditor",
    },
    "Leitor de revista": {
      "O Boticário": "",
      Jequiti: "?id=1002",
      "Página 176": "?pagina=176",
      "Ir para página · Jequiti": "?id=1002&painel=pagina",
      "Página 12": "?pagina=12",
      "Ir para página": "?painel=pagina",
      "Sem controles": "?controles=0",
      "Em processamento": "?estado=processando",
      "Sem conexão": "?sync=offline",
      "Página sem conexão": "?sync=offline&pagina=48",
    },
    "Nova revista": {
      "Escolher PDF": "",
      "Processando PDF": "?estado=processando",
      "Sem conexão": "?sync=offline",
      "Somente leitura": "?perfil=auditor",
    },
    Pedidos: {
      "Pedidos por situação": "",
      "Somente leitura": "?perfil=auditor",
    },
    "Novo pedido": {
      "Escolher cliente e produtos": "",
      "Adicionar item": "?sku=" + sample,
      "Conferir total": "?exemplo=1",
    },
    "Item do pedido": { "Adicionar ao pedido": "" },
    "Resumo do pedido": { "Conferir itens": "" },
    "Detalhe do pedido": {
      Pendente: "",
      Confirmado: "?id=" + exampleOrders[1].id,
      Cancelado: "?id=" + exampleOrders[2].id,
    },
    Mais: { "Menu da loja": "" },
    Histórico: {
      "Todas as movimentações": "",
      Filtros: "?filtros=1",
      Entradas: "?tipo=Entradas",
      Vendas: "?motivo=Venda&periodo=7%20dias",
      "Sem resultados": "?tipo=Entradas&motivo=Venda",
    },
    "Detalhe da movimentação": {
      Entrada: "?id=" + exampleMovements[0].id,
      Saída: "?id=" + exampleMovements[1].id,
      "Saída por pedido": "?id=" + exampleMovements[2].id,
    },
  };
  function link(name: string, params: string) {
    if (params.includes("carga=grande")) {
      if (name === "Detalhe da movimentação")
        return "/movimentacao?carga=grande&id=" + exampleMovements[0].id;
      if (name === "Detalhe do pedido")
        return "/pedido?carga=grande&id=" + exampleOrders[0].id;
    }
    const [path, query] = (paths[name] ?? name.toLowerCase()).split("?");
    const values = new URLSearchParams(query);
    new URLSearchParams(params).forEach((v, k) => values.set(k, v));
    return "/" + path + (values.toString() ? "?" + values.toString() : "");
  }
  const entries = Object.entries(sections).flatMap(([name, links]) => {
    const items = Object.entries({
      ...links,
      ...(name === "Login"
        ? {}
        : {
            "Carga grande":
              name === "Leitor de revista"
                ? "?carga=grande&id=1"
                : "?carga=grande",
            Vazio: "?estado=vazio",
            Carregando: "?estado=carregando",
            Erro: "?estado=erro",
          }),
      "Tema escuro": "?tema=escuro",
    });
    return items.map(([label, params], index) => ({
      name,
      label,
      href: link(name, params),
      first: index === 0,
      last: index === items.length - 1,
    }));
  });
  return entries;
}
type Entry = ReturnType<typeof buildEntries>[number];
const key = (item: Entry) => item.name + "-" + item.label;
const EntryRow = memo(function EntryRow({ item }: { item: Entry }) {
  const c = useColors(),
    { name, label, href, first, last } = item;
  return (
    <>
      {first && (
        <View style={{ marginTop: s.section, marginBottom: s.md }}>
          <T v="heading">{name}</T>
        </View>
      )}
      <Cell first={first} last={last}>
        <Link href={href} asChild>
          <Pressable
            style={StyleSheet.flatten([
              ui.target,
              ui.between,
              {
                borderBottomWidth: 1,
                borderColor: c.border,
                paddingVertical: s.md,
              },
            ])}
          >
            <T style={ui.grow}>{label}</T>
            <ChevronRight color={c.secondary} size={s.page} />
          </Pressable>
        </Link>
      </Cell>
    </>
  );
});
const render = ({ item }: { item: Entry }) => <EntryRow item={item} />;
// Galeria para revisão: só na demonstração.
export default function Gallery() {
  return DEMO ? <Screens /> : <Redirect href="/" />;
}
function Screens() {
  const products = useProducts(),
    entries = useMemo(() => buildEntries(products), [products]);
  const c = useColors();
  return (
    <Page body={feed(entries, key, render)}>
      <T v="title">Telas da loja</T>
      <T v="meta" color={c.secondary}>
        Fase 3f · Exemplos usam produtos reais, sem estoque
      </T>
    </Page>
  );
}
