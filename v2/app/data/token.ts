// Token da sessão no cofre do aparelho (Keychain/Keystore). Nunca em AsyncStorage nem em arquivo.
import * as SecureStore from "expo-secure-store";
const KEY = "estoque-token";
export const readToken = () => SecureStore.getItemAsync(KEY).catch(() => null);
export const saveToken = (t: string) => SecureStore.setItemAsync(KEY, t);
export const clearToken = () =>
  SecureStore.deleteItemAsync(KEY).catch(() => {});
