import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { dataIso, inteiro, oneOf, texto } from "../src/lib/erros";
import { montarHtml } from "../src/servicos/email";
import { rotinaDiaria } from "../src/servicos/notificacoes";
import { criarProduto, limparBanco, req, tokenDe } from "./util";

beforeEach(limparBanco);

const fontes: Record<string, string> = (import.meta as any).glob("../src/**/*.ts", { query: "?raw", import: "default", eager: true });
const codigo = Object.entries(fontes)
  .filter(([arquivo]) => !arquivo.endsWith("lib/erros.ts"))
  .map(([, t]) => t)
  .join("\n");

/** Argumentos (texto cru) de cada chamada a uma das funções, respeitando parênteses, colchetes e chaves aninhados. */
function chamadas(funcoes: string): { fn: string; args: string[] }[] {
  return [...codigo.matchAll(new RegExp(`(?<![\\w.])(${funcoes})\\(`, "g"))].map((m) => {
    const args = [""];
    for (let i = m.index + m[0].length, nivel = 0; i < codigo.length; i++) {
      const ch = codigo[i];
      if (nivel === 0 && ch === ")") break;
      if ("([{".includes(ch)) nivel++;
      if (")]}".includes(ch)) nivel--;
      if (nivel === 0 && ch === ",") args.push("");
      else args[args.length - 1] += ch;
    }
    return { fn: m[1], args: args.map((a) => a.trim()) };
  });
}
const CAMEL = /[a-z][A-Z]/;
const mensagem = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("deveria ter recusado o valor");
};

describe("mensagens de validação em português, sem nome técnico de campo", () => {
  it("todo campo validado no código tem rótulo", () => {
    const usos = chamadas("texto|inteiro|dataIso|oneOf");
    expect(usos.length).toBeGreaterThan(50);
    for (const { fn, args } of usos) {
      const literal = /^"(\w+)"$/.exec(args[fn === "oneOf" ? 2 : 1]);
      expect(literal, `${fn}(${args.join(", ")}): o campo precisa ser um texto literal`).not.toBeNull();
      const campo = literal![1] as any;
      const msgs = [
        mensagem(() => texto("", campo, 1)),
        mensagem(() => texto(1, campo, 1)),
        mensagem(() => texto("abc", campo, 1)),
        mensagem(() => inteiro("x", campo)),
        mensagem(() => dataIso("x", campo)),
        mensagem(() => dataIso("2026-02-31", campo)),
        mensagem(() => oneOf("x", ["y"], campo)),
      ];
      for (const m of msgs) {
        expect(m).not.toMatch(CAMEL);
        expect(m).not.toContain("undefined");
      }
    }
  });

  it("as mensagens fixas também não citam nome técnico", () => {
    const fixas = chamadas("invalido|conflito|naoEncontrado|Erro").flatMap(({ args }) => args.filter((a) => /^["`].*\s/.test(a)));
    expect(fixas.length).toBeGreaterThan(40);
    for (const m of fixas) expect(m.replace(/\$\{[^}]*\}/g, "")).not.toMatch(CAMEL);
  });

  it("a API responde com o rótulo", async () => {
    const r = await req(null, "POST", "/auth/register", { username: "nova", email: "nova@exemplo.test", password: "uma-senha-longa" });
    expect(r.json).toEqual({ message: "Campo obrigatório: nome completo", codigo: "VALIDACAO" });
    const { token } = await tokenDe("ADMIN");
    const p = await criarProduto();
    const linhaId = (await env.DB.prepare("SELECT linha_id FROM produtos WHERE id = ?").bind(p).first<{ linha_id: number }>())!.linha_id;
    expect((await req(token, "POST", "/produtos", { linhaId, sku: "X", nome: "X" })).json.message).toBe("Campo obrigatório: preço de custo");
    expect((await req(token, "GET", "/estoque/movimentacoes/historico?dataInicio=ontem")).json.message).toBe("Data inválida: data inicial (use AAAA-MM-DD)");
  });
});

it("alerta e e-mail dizem 'Estoque baixo', como o app; o tipo no banco continua ESTOQUE_CRITICO", async () => {
  await criarProduto({ minimo: 10 });
  await rotinaDiaria(env.DB, "2026-12-17");
  const n = (await env.DB.prepare("SELECT id, tipo, titulo, mensagem FROM notificacoes").all<any>()).results;
  expect(n).toHaveLength(1);
  expect(n[0].tipo).toBe("ESTOQUE_CRITICO");
  expect(n[0].titulo).toMatch(/^Estoque baixo: /);
  expect(n[0].mensagem).toContain("está com estoque baixo.");
  const html = montarHtml("Ana", n);
  expect(html).toContain(">Estoque baixo</h3>");
  expect(html).not.toMatch(/cr[ií]tico/i);
});
