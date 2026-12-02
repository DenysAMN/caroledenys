import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// PostgreSQL local em memória; nunca usa URL ou credencial do Supabase.
let db: PGlite;
const actor = randomUUID();
let guest: string;
const migration = (name: string) => readFile(join(process.cwd(), "supabase/migrations", name), "utf8");

async function fixture(type: "COTAS" | "LIVRE" | "LINK", status: string, opts: { taken?: number; shares?: number; total?: number; hidden?: boolean } = {}) {
  const gift = randomUUID(); const claim = randomUUID();
  const total = opts.total ?? 10;
  await db.query(`insert into gifts(id, title, type, status, external_url, total_cents, share_cents, total_shares, shares_taken)
    values($1, 'Presente teste', $2::gift_type, $3::gift_status, 'https://example.com', 10000, 1000, $4, $5)`,
    [gift, type, opts.hidden ? "OCULTO" : type === "LINK" ? "RESERVADO" : "DISPONIVEL", type === "COTAS" ? total : null, type === "COTAS" ? opts.taken ?? 5 : 0]);
  await db.query(`insert into claims(id, gift_id, guest_id, status, shares, amount_cents)
    values($1,$2,$3,$4::claim_status,$5,3000)`, [claim, gift, guest, status, type === "COTAS" ? opts.shares ?? 3 : null]);
  return { gift, claim };
}
const confirm = (claim: string) => db.query("select admin_manage_reservation($1,'CONFIRM_PIX','PIX conferido no extrato',$2)", [claim, actor]);
async function state(gift: string, claim: string) {
  const result = await db.query<{ status: string; shares_taken: number; claim_status: string; paid_at: string | null }>(
    "select g.status,g.shares_taken,c.status as claim_status,c.paid_at from gifts g join claims c on c.gift_id=g.id where g.id=$1 and c.id=$2", [gift, claim]);
  return result.rows[0];
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec("create role anon; create role authenticated; create role service_role;");
  for (const name of ["20260713000000_init.sql", "20261003000000_admin_management.sql"]) await db.exec(await migration(name));
  // Presentes que já existiam antes da migração nova.
  await db.exec(`insert into gifts(id,title,type,status,min_cents) values('00000000-0000-4000-8000-000000000001','Livre antigo','LIVRE','DISPONIVEL',15000);
    insert into gifts(id,title,type,status,share_cents,total_shares,min_cents) values('00000000-0000-4000-8000-000000000002','Cotas antigo','COTAS','DISPONIVEL',1000,10,2000);`);
  await db.exec(await migration("20261201000000_admin_confirm_pix.sql"));
  guest = randomUUID();
  await db.query("insert into guests(id,name,phone) values($1,'Convidado teste','+5522999999999')", [guest]);
}, 30000);
afterAll(async () => { await db?.close(); });

describe("CONFIRM_PIX on isolated PostgreSQL", () => {
  it("marks LIVRE and COTAS awaiting payment as paid without a receipt", async () => {
    const livre = await fixture("LIVRE", "AGUARDANDO_PAGAMENTO"); await confirm(livre.claim);
    const paidLivre = await state(livre.gift, livre.claim);
    expect(paidLivre).toMatchObject({ claim_status: "PAGO", status: "DISPONIVEL" });
    expect(paidLivre.paid_at).not.toBeNull();
    const cotas = await fixture("COTAS", "EM_ANALISE"); await confirm(cotas.claim);
    expect(await state(cotas.gift, cotas.claim)).toMatchObject({ claim_status: "PAGO", shares_taken: 5 });
  });
  it("records the action with reason in admin_activity", async () => {
    const { claim } = await fixture("LIVRE", "AGUARDANDO_PAGAMENTO"); await confirm(claim);
    const result = await db.query<{ action: string; reason: string; before_data: { status: string }; after_data: { status: string } }>(
      "select action,reason,before_data,after_data from admin_activity where entity_id=$1", [claim]);
    expect(result.rows[0]).toMatchObject({ action: "CONFIRM_PIX", reason: "PIX conferido no extrato", before_data: { status: "AGUARDANDO_PAGAMENTO" }, after_data: { status: "PAGO" } });
  });
  it("revives an expired COTAS claim when the shares still fit and completes the gift when full", async () => {
    const fits = await fixture("COTAS", "EXPIRADO", { taken: 2, shares: 3 }); await confirm(fits.claim);
    expect(await state(fits.gift, fits.claim)).toMatchObject({ claim_status: "PAGO", shares_taken: 5, status: "DISPONIVEL" });
    const full = await fixture("COTAS", "EXPIRADO", { taken: 7, shares: 3 }); await confirm(full.claim);
    expect(await state(full.gift, full.claim)).toMatchObject({ claim_status: "PAGO", shares_taken: 10, status: "CONCLUIDO" });
    const hidden = await fixture("COTAS", "EXPIRADO", { taken: 7, shares: 3, hidden: true }); await confirm(hidden.claim);
    expect(await state(hidden.gift, hidden.claim)).toMatchObject({ status: "OCULTO", shares_taken: 10 });
  });
  it("refuses an expired COTAS claim whose shares were taken, without changing anything", async () => {
    const { gift, claim } = await fixture("COTAS", "EXPIRADO", { taken: 8, shares: 3 });
    await expect(confirm(claim)).rejects.toThrow("COTAS_INDISPONIVEIS");
    expect(await state(gift, claim)).toMatchObject({ claim_status: "EXPIRADO", shares_taken: 8 });
  });
  it("accepts an expired LIVRE claim", async () => {
    const { gift, claim } = await fixture("LIVRE", "EXPIRADO"); await confirm(claim);
    expect((await state(gift, claim)).claim_status).toBe("PAGO");
  });
  it("refuses LINK, paid and canceled claims", async () => {
    const link = await fixture("LINK", "RESERVADO"); await expect(confirm(link.claim)).rejects.toThrow("STATUS_INVALIDO");
    for (const status of ["PAGO", "CANCELADO"]) {
      const row = await fixture("LIVRE", status); await expect(confirm(row.claim)).rejects.toThrow("STATUS_INVALIDO");
    }
  });
  it("keeps the old actions and exposes readiness only to service_role", async () => {
    const { gift, claim } = await fixture("COTAS", "AGUARDANDO_PAGAMENTO");
    await db.query("select admin_manage_reservation($1,'CANCEL','Pedido do convidado',$2)", [claim, actor]);
    expect(await state(gift, claim)).toMatchObject({ claim_status: "CANCELADO", shares_taken: 2 });
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      try {
        await expect(db.query("select admin_confirm_pix_ready()")).rejects.toThrow("permission denied");
        await expect(confirm(claim)).rejects.toThrow("permission denied");
      } finally { await db.exec("reset role"); }
    }
    await db.exec("set role service_role");
    try { expect((await db.query<{ ready: boolean }>("select admin_confirm_pix_ready() as ready")).rows[0].ready).toBe(true); }
    finally { await db.exec("reset role"); }
  });
  it("sets the free-value minimum to R$ 10 for new and existing LIVRE gifts only", async () => {
    const result = await db.query<{ type: string; min_cents: number }>(
      "insert into gifts(title,type,status) values('Livre novo','LIVRE','DISPONIVEL') returning type,min_cents");
    expect(result.rows[0].min_cents).toBe(1000);
    const old = await db.query<{ type: string; min_cents: number }>("select type,min_cents from gifts where id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002') order by id");
    expect(old.rows).toEqual([{ type: "LIVRE", min_cents: 1000 }, { type: "COTAS", min_cents: 2000 }]);
  });
});
