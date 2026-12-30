import { useMemo } from "react";
import { View } from "react-native";
import { useProducts, useToday } from "@/data/context";
import { money } from "@/data/inventory";
import { stockReport } from "@/data/report";
import { Screen, Panel, Note } from "@/theme/flows";
import { Row, T, ui } from "@/theme/ui";

const count = (n: number) =>
  n === 1 ? "1 produto" : n.toLocaleString("pt-BR") + " produtos";

export default function Report() {
  const today = useToday(),
    products = useProducts();
  const r = useMemo(() => stockReport(products), [products, today]);
  return (
    <Screen title="Relatório" empty="Nenhum dado para o relatório">
      <Note>
        Estoque que ainda pode ser vendido, conforme os dados deste aparelho.
        Lotes vencidos não entram nos valores.
      </Note>
      <Panel>
        <Line label="Valor de custo" value={money(r.cost)} />
        <Line label="Valor de venda" value={money(r.sale)} />
        <Line label="Lucro possível" value={money(r.profit)} last />
      </Panel>
      <Panel>
        <Line label="Lotes dentro da validade" value={String(r.activeLots)} />
        <Line label="Lotes vencidos" value={String(r.expiredLots)} last />
      </Panel>
      <Note>
        {!!r.withoutCost &&
          `Sem custo informado: ${count(r.withoutCost)}, fora do valor de custo e do lucro.`}
      </Note>
      <Note>
        {!!r.withoutPrice &&
          `Sem preço de venda: ${count(r.withoutPrice)}, fora do valor de venda e do lucro.`}
      </Note>
      <Note>
        {!!r.provisionalPrice &&
          `Com preço de venda provisório: ${count(r.provisionalPrice)}. Confira antes de usar os valores.`}
      </Note>
    </Screen>
  );
}
function Line({
  label,
  value,
  last,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <Row last={last}>
      <View style={ui.grow}>
        <T v="strong">{label}</T>
      </View>
      <T v="heading">{value}</T>
    </Row>
  );
}
