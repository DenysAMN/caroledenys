import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// PostgreSQL local em memória; nunca usa URL ou credencial do Supabase.
let db: PGlite;
const migration = (name: string) => readFile(join(process.cwd(), "supabase/migrations", name), "utf8");
const REORDER = "20261202000000_gift_reorder.sql";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function currentOrder() {
  const result = await db.query<{ id: string; sort_order: number }>("select id, sort_order from gifts order by sort_order, id");
  return result.rows;
}
const reorder = (ids: (string | null)[], expected: string[]) =>
  db.query<{ total: number }>("select admin_reorder_gifts($1::uuid[], $2::uuid[]) as total", [ids, expected]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const name of ["20260713000000_init.sql", "20261003000000_admin_management.sql", "20261201000000_admin_confirm_pix.sql"]) await db.exec(await migration(name));
  // Base limpa: só os presentes deste teste, um oculto e um reservado, com empate de sort_order.
  await db.exec("delete from gifts");
  await db.exec(`insert into gifts(id,title,type,status,sort_order,min_cents) values
    ('${id(1)}','Um','LIVRE','DISPONIVEL',0,1000), ('${id(2)}','Dois','LIVRE','OCULTO',0,1000),
    ('${id(3)}','Tres','LIVRE','DISPONIVEL',5,1000)`);
  await db.exec(`insert into gifts(id,title,type,status,sort_order,external_url) values ('${id(4)}','Quatro','LINK','RESERVADO',7,'https://example.com')`);
  await db.exec(await migration(REORDER));
  await db.exec(await migration(REORDER)); // idempotente: rodar 2 vezes sem erro
}, 30000);
afterAll(async () => { await db?.close(); });

describe("admin_reorder_gifts em PostgreSQL isolado", () => {
  it("grava sort_order na ordem nova, inclusive oculto e reservado", async () => {
    const before = (await currentOrder()).map(row => row.id);
    expect(before).toEqual([id(1), id(2), id(3), id(4)]);
    const result = await reorder([id(4), id(2), id(1), id(3)], before);
    expect(result.rows[0].total).toBe(4);
    expect(await currentOrder()).toEqual([
      { id: id(4), sort_order: 10 }, { id: id(2), sort_order: 20 }, { id: id(1), sort_order: 30 }, { id: id(3), sort_order: 40 },
    ]);
  });
  it("recusa lista com id repetido, faltando, sobrando ou nulo, sem mudar nada", async () => {
    const before = await currentOrder();
    const expected = before.map(row => row.id);
    await expect(reorder([id(4), id(4), id(1), id(3)], expected)).rejects.toThrow("ENTRADA_INVALIDA");
    await expect(reorder([id(4), id(2), id(1)], expected)).rejects.toThrow("ENTRADA_INVALIDA");
    await expect(reorder([id(4), id(2), id(1), id(9)], expected)).rejects.toThrow("LISTA_INVALIDA");
    await expect(reorder([id(4), id(2), id(1), id(3), id(9)], [...expected, id(9)])).rejects.toThrow("ORDEM_ALTERADA");
    await expect(reorder([id(4), null, id(1), id(3)], expected)).rejects.toThrow("ENTRADA_INVALIDA");
    await expect(db.query("select admin_reorder_gifts(null, null)")).rejects.toThrow("ENTRADA_INVALIDA");
    expect(await currentOrder()).toEqual(before);
  });
  it("recusa ordem vista em outra aba que já mudou", async () => {
    const before = await currentOrder();
    const stale = [id(1), id(2), id(3), id(4)];
    await expect(reorder([id(3), id(2), id(1), id(4)], stale)).rejects.toThrow("ORDEM_ALTERADA");
    expect(await currentOrder()).toEqual(before);
  });
  it("recusa quando um presente novo entrou depois da leitura", async () => {
    const seen = (await currentOrder()).map(row => row.id);
    await db.exec(`insert into gifts(id,title,type,status,sort_order,min_cents) values('${id(5)}','Cinco','LIVRE','DISPONIVEL',99,1000)`);
    try { await expect(reorder([...seen].reverse(), seen)).rejects.toThrow("ORDEM_ALTERADA"); }
    finally { await db.exec(`delete from gifts where id='${id(5)}'`); }
  });
  it("só service_role executa e vê a marca de pronto", async () => {
    const expected = (await currentOrder()).map(row => row.id);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      try {
        await expect(db.query("select admin_gift_reorder_ready()")).rejects.toThrow("permission denied");
        await expect(reorder(expected, expected)).rejects.toThrow("permission denied");
      } finally { await db.exec("reset role"); }
    }
    await db.exec("set role service_role");
    try {
      expect((await db.query<{ ready: boolean }>("select admin_gift_reorder_ready() as ready")).rows[0].ready).toBe(true);
      expect((await reorder(expected, expected)).rows[0].total).toBe(4);
    } finally { await db.exec("reset role"); }
  });
});
