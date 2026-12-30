import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { CRON_ROTINA, executarCron } from "../src/cron";
import { hojeSP, somaDias } from "../src/lib/tempo";
import { margemBps } from "../src/servicos/catalogo";
import { rotinaDiaria } from "../src/servicos/notificacoes";
import { criarLote, criarProduto, criarUsuario, limparBanco, qtds } from "./util";

beforeEach(limparBanco);

describe("processamento de vencimentos e notificações", () => {
  it("marca VENCIDO quem vence hoje ou antes, avisa só lotes com saldo e não repete no dia seguinte", async () => {
    const u = await criarUsuario("ADMIN");
    const p = await criarProduto({ minimo: 0 });
    const hoje = "2026-12-17";
    const venceHoje = await criarLote(p, { quantidade: 4, validade: hoje }, u.id);
    const passou = await criarLote(p, { quantidade: 1, validade: "2026-12-01" }, u.id);
    const esgotado = await criarLote(p, { quantidade: 0, validade: "2026-12-01", status: "BLOQUEADO" }, u.id);
    const proximo = await criarLote(p, { quantidade: 3, validade: somaDias(hoje, 10) }, u.id);
    const longe = await criarLote(p, { quantidade: 3, validade: somaDias(hoje, 40) }, u.id);

    const r = await rotinaDiaria(env.DB, hoje);
    expect(r.lotesVencidos).toBe(3);
    const st = Object.fromEntries((await qtds(p)).map((l) => [l.id, l.status]));
    expect(st).toMatchObject({ [venceHoje]: "VENCIDO", [passou]: "VENCIDO", [esgotado]: "VENCIDO", [proximo]: "ATIVO", [longe]: "ATIVO" });

    const n = (await env.DB.prepare("SELECT tipo, lote_id, status FROM notificacoes ORDER BY id").all<any>()).results;
    expect(n.filter((x) => x.tipo === "VENCIDO").map((x) => x.lote_id).sort()).toEqual([venceHoje, passou].sort());
    expect(n.filter((x) => x.tipo === "VENCIMENTO_PROXIMO").map((x) => x.lote_id)).toEqual([proximo]);
    expect(n.every((x) => x.status === "PROCESSADO")).toBe(true);

    // idempotente: segunda execução não cria nada nem muda lote
    const r2 = await rotinaDiaria(env.DB, hoje);
    expect(r2).toEqual({ lotesVencidos: 0, notificacoes: 0 });
  });

  it("estoque crítico: soma dos lotes ATIVO abaixo do mínimo (estrito); mínimo 0 nunca alerta", async () => {
    const u = await criarUsuario("ADMIN");
    const baixo = await criarProduto({ minimo: 10 });
    const igual = await criarProduto({ minimo: 5 });
    const zero = await criarProduto({ minimo: 0 });
    await criarLote(baixo, { quantidade: 9, validade: "2030-01-01" }, u.id);
    await criarLote(igual, { quantidade: 5, validade: "2030-01-01" }, u.id);
    await rotinaDiaria(env.DB, "2026-12-17");
    const n = (await env.DB.prepare("SELECT produto_id FROM notificacoes WHERE tipo='ESTOQUE_CRITICO'").all<any>()).results;
    expect(n.map((x) => x.produto_id)).toEqual([baixo]);
    expect(zero).toBeGreaterThan(0);
  });

  it("o Cron das 10:00 UTC dispara a rotina e 'hoje' é o dia de São Paulo", async () => {
    const u = await criarUsuario("ADMIN");
    const p = await criarProduto();
    const l = await criarLote(p, { quantidade: 2, validade: "2026-12-16" }, u.id);
    // 02:00 UTC de 18/12 ainda é 17/12 em São Paulo
    expect(hojeSP(new Date("2026-12-18T02:00:00Z"))).toBe("2026-12-17");
    expect(hojeSP(new Date("2026-12-18T03:00:00Z"))).toBe("2026-12-18");
    await executarCron(CRON_ROTINA, env, new Date("2026-12-17T10:00:00Z"));
    expect((await qtds(p)).find((x) => x.id === l)!.status).toBe("VENCIDO");
  });
});

describe("margem", () => {
  it("usa inteiros e arredonda half-up", () => {
    expect(margemBps(2500, 6000)).toBe(5833);
    expect(margemBps(100, 0)).toBe(0);
    expect(margemBps(7000, 6000)).toBe(-1667);
  });
});
