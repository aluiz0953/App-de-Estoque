// Avisos do servidor e estoque mínimo em lote. Puro: recebe o cliente do servidor.
import type { Api } from "./api.ts";

export type Notice = {
  id: number;
  titulo: string;
  mensagem: string | null;
  dataCriacao: string;
  lida: boolean;
};
export const notices = async (api: Api) =>
  (await api.get<Notice[]>("/api/notificacoes")).sort(
    (a, b) => Number(a.lida) - Number(b.lida),
  );
export const markRead = (api: Api, id: number) =>
  api.put<Notice>(`/api/notificacoes/${id}/read`);
export const minimumProblem = (text: string) =>
  /^[1-9]\d{0,5}$/.test(text.trim())
    ? ""
    : "Digite um número inteiro a partir de 1.";
export const setMissingMinimum = async (api: Api, text: string) =>
  (
    await api.put<{ alterados: number }>("/api/produtos/estoque-minimo", {
      estoqueMinimo: Number(text.trim()),
    })
  ).alterados;
