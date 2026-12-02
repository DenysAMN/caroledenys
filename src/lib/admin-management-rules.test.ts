import { describe, expect, it } from "vitest";
import { awaitingPixReservations, csvCell, managementError, parseMessageEdit, parseReservationAction, reservationActions } from "./admin-management-rules";
const id = "08ee4652-8e80-4a3a-b9be-676b7f498d81";

describe("admin management input boundaries", () => {
  it("requires a known source and nonempty message with a bounded length", () => {
    expect(parseMessageEdit(id, "CLAIM", "  Obrigado!  ", "Original")?.text).toBe("Obrigado!");
    for (const text of ["", "   ", "a".repeat(2001), null]) expect(parseMessageEdit(id, "CLAIM", text, "Original")).toBeNull();
    expect(parseMessageEdit(id, "PUBLIC", "Novo", "Original")).toBeNull();
    expect(parseMessageEdit("not-uuid", "RSVP", "Novo", "Original")).toBeNull();
  });
  it("requires a valid reservation action and a reason", () => {
    expect(parseReservationAction(id, "CANCEL", "  Duplicada  ")).toEqual({ id, action: "CANCEL", reason: "Duplicada" });
    for (const reason of ["", "ok", "a".repeat(301), null]) expect(parseReservationAction(id, "CANCEL", reason)).toBeNull();
    expect(parseReservationAction(id, "REFUND", "Pedido do cliente")).toBeNull();
  });
  it("accepts CONFIRM_PIX with a reason", () => {
    expect(parseReservationAction(id, "CONFIRM_PIX", " PIX conferido no extrato ")).toEqual({ id, action: "CONFIRM_PIX", reason: "PIX conferido no extrato" });
    expect(parseReservationAction(id, "CONFIRM_PIX", "ok")).toBeNull();
  });
  it("offers manual PIX confirmation only for COTAS/LIVRE awaiting, in review or expired, when enabled", () => {
    for (const type of ["COTAS", "LIVRE"]) {
      expect(reservationActions(type, "AGUARDANDO_PAGAMENTO", true)).toEqual(["CONFIRM_PIX", "CANCEL"]);
      expect(reservationActions(type, "EM_ANALISE", true)).toEqual(["CONFIRM_PIX", "CANCEL"]);
      expect(reservationActions(type, "EXPIRADO", true)).toEqual(["CONFIRM_PIX"]);
      for (const status of ["PAGO", "CANCELADO"]) expect(reservationActions(type, status, true)).toEqual([]);
    }
    expect(reservationActions("LINK", "RESERVADO", true)).toEqual(["RECEIVE", "CANCEL"]);
    expect(reservationActions("LIVRE", "AGUARDANDO_PAGAMENTO")).toEqual(["CANCEL"]);
  });
  it("lists COTAS/LIVRE awaiting PIX without receipt, oldest first", () => {
    const row = (id: string, type: string, status: string, createdAt: string) => ({ id, type, status, createdAt });
    const rows = [row("a", "LIVRE", "AGUARDANDO_PAGAMENTO", "2026-12-01T10:00:00Z"), row("b", "COTAS", "AGUARDANDO_PAGAMENTO", "2026-11-30T10:00:00Z"),
      row("c", "LINK", "RESERVADO", "2026-11-29T10:00:00Z"), row("d", "LIVRE", "EM_ANALISE", "2026-11-28T10:00:00Z"), row("e", "COTAS", "EXPIRADO", "2026-11-27T10:00:00Z")];
    expect(awaitingPixReservations(rows).map(item => item.id)).toEqual(["b", "a"]);
  });
  it("explains the new manual PIX errors", () => {
    expect(managementError({ message: "COTAS_INDISPONIVEIS" })).toContain("cotas");
    expect(managementError({ message: "ENTRADA_INVALIDA" }, "CONFIRM_PIX")).toContain("atualização do banco");
  });
  it("does not offer cancellation for settled, received or expired contributions", () => {
    expect(reservationActions("LINK", "RESERVADO")).toEqual(["RECEIVE", "CANCEL"]);
    expect(reservationActions("LINK", "RECEBIDO")).toEqual(["REOPEN"]);
    for (const status of ["PAGO", "CANCELADO", "EXPIRADO", "RECEBIDO"]) expect(reservationActions("COTAS", status)).toEqual([]);
    expect(reservationActions("COTAS", "EM_ANALISE")).toEqual(["CANCEL"]);
  });
  it("neutralizes spreadsheet formulas and quotes literal cell contents", () => {
    expect(csvCell('Maria "Silva"')).toBe('"Maria ""Silva"""');
    for (const text of ["=1+1", "+5522999999999", " @SUM(A1)", "\t-42"]) expect(csvCell(text)).toBe(`"'${text}"`);
  });
  it("does not expose database errors and identifies missing migration and concurrent editing", () => {
    expect(managementError({ code: "PGRST202" })).toContain("atualização do banco");
    expect(managementError({ message: "CONFLITO_EDICAO" })).toContain("outra sessão");
    expect(managementError({ message: "secret endpoint detail" })).toBe("Não foi possível salvar. Tente novamente.");
  });
});
