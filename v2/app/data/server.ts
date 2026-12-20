// Instância única do cliente do servidor + token em memória (rememberMe=false não grava o token).
import { createClient } from "./api";
import { API_URL } from "./config";
let token: string | null = null;
let unauthorized: (() => void) | undefined;
export const setToken = (t: string | null) => {
  token = t;
};
export const onUnauthorized = (f: (() => void) | undefined) => {
  unauthorized = f;
};
export const api = createClient({
  baseUrl: API_URL,
  getToken: () => token,
  onUnauthorized: () => unauthorized?.(),
});
