export const readPref = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
export const writePref = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
