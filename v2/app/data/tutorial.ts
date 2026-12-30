// Passos do tutorial de primeiro acesso e regra "mostrar uma vez por usuário". Sem React: testável em node.
export type Step = {
  id: "hoje" | "entrada" | "retirar" | "pedidos" | "revistas";
  title: string;
  text: string;
  needs?: "move" | "orders";
};
const all: Step[] = [
  {
    id: "hoje",
    title: "Veja o que precisa de ação",
    text: "A tela Hoje mostra o que vence e o que está acabando, com atalhos para agir.",
  },
  {
    id: "entrada",
    title: "Dê entrada no romaneio",
    text: "Registre o que chegou, com lote e validade de cada produto.",
    needs: "move",
  },
  {
    id: "retirar",
    title: "Retire sempre com motivo",
    text: "O app escolhe o lote que vence primeiro e pede o motivo da saída.",
    needs: "move",
  },
  {
    id: "pedidos",
    title: "Pedido só baixa ao confirmar",
    text: "O estoque só diminui quando o pedido é confirmado. Cancele antes disso.",
    needs: "orders",
  },
  {
    id: "revistas",
    title: "Revistas e uso sem conexão",
    text: "Veja as revistas das marcas. Sem conexão, o app guarda os lançamentos e envia depois.",
  },
];
export function tutorialSteps(role: string): Step[] {
  const move = role !== "AUDITOR",
    orders = role === "ADMIN" || role === "MANAGER";
  return all.filter(
    (st) => !st.needs || (st.needs === "move" ? move : orders),
  );
}
const key = (account: string) => `tutorial:${account}`;
export const tutorialSeen = (
  read: (k: string) => string | null,
  account: string,
) => read(key(account)) === "1";
export const markTutorialSeen = (
  write: (k: string, v: string) => void,
  account: string,
) => write(key(account), "1");
