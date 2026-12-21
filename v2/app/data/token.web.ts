// Web: localStorage (não há cofre no navegador). O token vale só para este navegador e expira no servidor.
const KEY = "estoque-token";
export const readToken = async () => localStorage.getItem(KEY);
export const saveToken = async (t: string) => localStorage.setItem(KEY, t);
export const clearToken = async () => localStorage.removeItem(KEY);
