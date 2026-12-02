import { isUuid } from "./guest-area-rules";
import type { MessageSource } from "./admin-message-rules";

export type ReservationAction = "CANCEL" | "RECEIVE" | "REOPEN" | "CONFIRM_PIX";
const RESERVATION_ACTIONS: readonly string[] = ["CANCEL", "RECEIVE", "REOPEN", "CONFIRM_PIX"];
export const CONFIRM_PIX_DEFAULT_REASON = "PIX conferido no extrato";
export const CONFIRM_PIX_MIGRATION = "20261201000000_admin_confirm_pix.sql";
export const RESERVATION_STATUSES = ["RESERVADO", "AGUARDANDO_PAGAMENTO", "EM_ANALISE", "PAGO", "RECEBIDO", "CANCELADO", "EXPIRADO"] as const;
export const ACTIVE_RESERVATION_STATUSES = ["RESERVADO", "AGUARDANDO_PAGAMENTO", "EM_ANALISE", "PAGO", "RECEBIDO"];

export function parseMessageEdit(id: unknown, source: unknown, text: unknown, expectedText: unknown) {
  if (!isUuid(id) || (source !== "CLAIM" && source !== "RSVP") || typeof text !== "string" || typeof expectedText !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 2000 || expectedText.length > 10000) return null;
  return { id: id.trim().toLowerCase(), source: source as MessageSource, text: trimmed, expectedText };
}

export function parseReservationAction(id: unknown, action: unknown, reason: unknown) {
  if (!isUuid(id) || typeof action !== "string" || !RESERVATION_ACTIONS.includes(action) || typeof reason !== "string") return null;
  const trimmed = reason.trim();
  if (trimmed.length < 3 || trimmed.length > 300) return null;
  return { id: id.trim().toLowerCase(), action: action as ReservationAction, reason: trimmed };
}

// confirmPix: o banco já tem a migração de CONFIRM_PIX (admin_confirm_pix_ready).
export function reservationActions(type: string, status: string, confirmPix = false): ReservationAction[] {
  if (type === "LINK" && status === "RECEBIDO") return ["REOPEN"];
  if (type === "LINK" && status === "RESERVADO") return ["RECEIVE", "CANCEL"];
  if (!["COTAS", "LIVRE"].includes(type)) return [];
  if (["AGUARDANDO_PAGAMENTO", "EM_ANALISE"].includes(status)) return confirmPix ? ["CONFIRM_PIX", "CANCEL"] : ["CANCEL"];
  if (status === "EXPIRADO" && confirmPix) return ["CONFIRM_PIX"];
  return [];
}

// Pedidos PIX (COTAS/LIVRE) esperando pagamento e sem comprovante, mais antigos primeiro.
export function awaitingPixReservations<T extends { type: string; status: string; createdAt: string }>(rows: T[]) {
  return rows.filter(row => ["COTAS", "LIVRE"].includes(row.type) && row.status === "AGUARDANDO_PAGAMENTO")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function managementError(error: { code?: string; message?: string }, action?: ReservationAction) {
  if (error.code === "PGRST202" || error.message?.includes("admin_management_ready")) return "Esta opção precisa da atualização do banco indicada no aviso do painel.";
  // Banco sem a migração nova recusa a ação desconhecida com ENTRADA_INVALIDA.
  if (action === "CONFIRM_PIX" && error.message?.includes("ENTRADA_INVALIDA")) return `Confirmar PIX precisa da atualização do banco (${CONFIRM_PIX_MIGRATION}). Nada foi alterado.`;
  if (error.message?.includes("COTAS_INDISPONIVEIS")) return "As cotas desta reserva expirada já foram tomadas por outra pessoa. Nada foi alterado; combine com o convidado outro presente ou um valor livre.";
  if (error.message?.includes("CONFLITO_EDICAO")) return "Este recado mudou em outra sessão. Atualize a página antes de editar novamente.";
  if (action === "CONFIRM_PIX" && error.message?.includes("STATUS_INVALIDO")) return "A reserva mudou de status ou já foi paga. Atualize a página.";
  if (error.message?.includes("STATUS_INVALIDO")) return "A reserva mudou de status. Atualize a página; pagamentos confirmados não podem ser cancelados aqui.";
  if (error.message?.includes("COTAS_INCONSISTENTES")) return "A contagem de cotas precisa de conferência. Nenhuma alteração foi aplicada.";
  return "Não foi possível salvar. Tente novamente.";
}

export function csvCell(value: string) {
  // Neutraliza fórmulas ao abrir o CSV no Excel, inclusive após espaços.
  const safe = /^\s*[=+@-]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}
