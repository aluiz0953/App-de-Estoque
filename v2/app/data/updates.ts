// Versão nova: a última release do GitHub traz o APK (.github/workflows/android-release.yml).
// ponytail: o Android só deixa a Play Store instalar sem perguntar; aqui a pessoa confirma o download e a instalação.
export const RELEASES =
  "https://api.github.com/repos/aluiz0953/App-de-Estoque/releases/latest";
export type Update = { version: string; url: string };
const parts = (v: string) => v.split(".").map((n) => parseInt(n, 10) || 0);
function newer(a: string, b: string) {
  const x = parts(a),
    y = parts(b);
  const i = [0, 1, 2].find((i) => (x[i] ?? 0) !== (y[i] ?? 0));
  return i !== undefined && (x[i] ?? 0) > (y[i] ?? 0);
}
/** Nunca lança. null: já está na última versão. undefined: não deu para saber (sem internet, limite do GitHub). */
export async function findUpdate(
  current: string,
  get: (
    url: string,
  ) => Promise<{ ok: boolean; json: () => Promise<any> }> = fetch,
): Promise<Update | null | undefined> {
  try {
    const res = await get(RELEASES);
    if (!res.ok) return undefined;
    const release = await res.json();
    const version = release.tag_name.replace(/^v/, "");
    const apk = release.assets.find((a: { name: string }) =>
      a.name.endsWith(".apk"),
    );
    return apk && newer(version, current)
      ? { version, url: apk.browser_download_url }
      : null;
  } catch {
    return undefined;
  }
}
