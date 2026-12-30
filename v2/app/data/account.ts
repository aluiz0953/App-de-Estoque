// Minha conta e Equipe. Puro: recebe o cliente do servidor, testável com fetch simulado.
// Quem pode o quê é decidido no servidor; aqui só se evita mandar o que ele recusaria.
import { ApiError, type Api, type Login } from "./api.ts";
import type { Role } from "./fixtures.ts";
export const PASSWORD_MIN = 10; // SENHA_MIN em v2/api/src/rotas/auth.ts
export const roleNames: Record<Role, string> = {
  ADMIN: "Administração",
  MANAGER: "Gerência",
  OPERATOR: "Operação",
  AUDITOR: "Auditoria",
};
export type Person = {
  id: number;
  username: string;
  email: string;
  fullName: string;
  role: Role;
  active: boolean;
  createdAt: string;
  lastLogin: string | null;
};
/** A fila deste aparelho é de outra conta: entrar apagaria lançamentos que o servidor ainda não tem. */
export class QueueHeld extends Error {
  waiting: number;
  ownerName?: string | null;
  constructor(waiting: number, ownerName?: string | null) {
    super(
      `Há ${waiting} ${waiting === 1 ? "lançamento" : "lançamentos"} de ${ownerName || "outra conta"} ` +
        `${waiting === 1 ? "guardado" : "guardados"} neste aparelho, ainda fora do servidor.`,
    );
    this.waiting = waiting;
    this.ownerName = ownerName;
  }
}
/** Entra no servidor. `reset`: outra pessoa assumiu o aparelho; os dados locais precisam ser apagados. */
export async function openSession(
  api: Api,
  credentials: Parameters<Api["login"]>,
  device: {
    owner: string | null;
    ownerName?: string | null;
    /** lançamentos na fila, pendentes ou recusados */
    waiting: number;
    /** a pessoa viu o aviso e escolheu apagar a fila */
    discard?: boolean;
  },
): Promise<{ session: Login; reset: boolean }> {
  const session = await api.login(...credentials);
  const reset = !!device.owner && device.owner !== String(session.id);
  if (reset && device.waiting && !device.discard) {
    await api.logout(session.token);
    throw new QueueHeld(device.waiting, device.ownerName);
  }
  return { session, reset };
}
/** "" quando a senha serve; senão, o que dizer à pessoa. */
export function passwordProblem(next: string, again = next, current?: string) {
  if (next.length < PASSWORD_MIN)
    return `A senha nova precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (next !== again) return "As duas senhas novas não estão iguais.";
  if (next === current) return "A senha nova precisa ser diferente da atual.";
  return "";
}
export const profile = (api: Api) => api.get<Person>("/api/auth/profile");
export async function changePassword(api: Api, current: string, next: string) {
  try {
    await api.put("/api/auth/senha", { senhaAtual: current, novaSenha: next });
  } catch (e) {
    // Sem resposta não dá para saber se gravou; repetir com a senha antiga daria "atual incorreta".
    if (e instanceof ApiError && e.transient && e.kind !== "ratelimit")
      throw Error(
        "O servidor não respondeu. A senha nova pode já estar valendo: se a atual for recusada, use a nova.",
      );
    throw e;
  }
}
/** waiting = conta criada que nunca entrou; off = desativada depois de usar. */
export const standing = (p: Person) =>
  p.active ? "active" : p.lastLogin ? "off" : "waiting";
const order = { waiting: 0, active: 1, off: 2 };
export const team = async (api: Api) =>
  (await api.get<Person[]>("/api/usuarios")).sort(
    (a, b) => order[standing(a)] - order[standing(b)],
  );
export const setActive = (api: Api, id: number, active: boolean) =>
  api.put<Person>(`/api/usuarios/${id}/${active ? "activate" : "deactivate"}`);
export const setRole = (api: Api, id: number, role: Role) =>
  api.put<Person>(`/api/usuarios/${id}/role`, { role });
export const resetPassword = (api: Api, id: number, next: string) =>
  api.put(`/api/usuarios/${id}/senha`, { novaSenha: next });
export type Signup = {
  fullName: string;
  username: string;
  email: string;
  password: string;
  again: string;
};
/** "" quando dá para enviar; senão, o que dizer à pessoa. */
export function signupProblem(d: Signup) {
  if (!d.fullName.trim()) return "Informe seu nome.";
  if (!d.username.trim()) return "Escolha um nome de usuário.";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email.trim()))
    return "Confira o e-mail.";
  if (d.password.length < PASSWORD_MIN)
    return `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (d.password !== d.again) return "As duas senhas não estão iguais.";
  return "";
}
/** Conta nova entra sem acesso: alguém da administração precisa liberar. */
export async function register(api: Api, d: Signup) {
  try {
    await api.request("POST", "/api/auth/register", {
      anonymous: true,
      body: {
        fullName: d.fullName.trim(),
        username: d.username.trim(),
        email: d.email.trim(),
        password: d.password,
      },
    });
  } catch (e) {
    if (e instanceof ApiError && e.transient && e.kind !== "ratelimit")
      throw Error(
        "O servidor não respondeu. A conta pode ter sido criada: se ao tentar de novo o usuário já existir, peça a liberação à administração.",
      );
    throw e;
  }
}
