// Configuração de ambiente. Sem credenciais: só endereço do servidor e o interruptor da demonstração.
// Atenção: o Expo só troca `process.env.EXPO_PUBLIC_*` quando escrito por extenso (não use alias).
declare const __DEV__: boolean | undefined;

export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  "https://estoque-tico-tica-api.aluiz0953.workers.dev"
).replace(/\/+$/, "");

// Demonstração (contas ana/1234 etc., fixtures, rotas ?estado=): só em desenvolvimento ou com EXPO_PUBLIC_DEMO=1.
// EXPO_PUBLIC_DEMO=0 força o servidor real mesmo em desenvolvimento. O build de produção usa o servidor.
export const DEMO =
  process.env.EXPO_PUBLIC_DEMO === "1" ||
  (process.env.EXPO_PUBLIC_DEMO !== "0" &&
    typeof __DEV__ !== "undefined" &&
    __DEV__ === true);
