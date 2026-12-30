// Situação do pedido no servidor e contato do cliente (só com conexão). Puro.
import type { Api } from "./api.ts";
export type Contact = { telefone: string; email: string; endereco: string };
export type OrderDetails = {
  status: string;
  cliente: { id: number } & { [K in keyof Contact]: string | null };
};
const steps: Record<string, { to: string; title: string; done: string }> = {
  CONFIRMADO: {
    to: "ENVIADO",
    title: "Marcar como enviado",
    done: "Pedido marcado como enviado.",
  },
  ENVIADO: {
    to: "ENTREGUE",
    title: "Marcar como entregue",
    done: "Pedido marcado como entregue.",
  },
};
export const nextStep = (status: string) => steps[status];
export const orderDetails = (api: Api, sid: number) =>
  api.get<OrderDetails>(`/api/pedidos/${sid}`);
export const advance = (api: Api, sid: number, status: string) =>
  api.put(`/api/pedidos/${sid}/status`, { status });
export const contactProblem = ({ email }: Pick<Contact, "email">) =>
  !email.trim() || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
    ? ""
    : "Confira o e-mail.";
export const saveContact = (api: Api, id: number, c: Contact) =>
  api.put(`/api/clientes/${id}`, {
    telefone: c.telefone.trim(),
    email: c.email.trim(),
    endereco: c.endereco.trim(),
  });
