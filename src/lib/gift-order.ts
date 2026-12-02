import { isUuid } from "./guest-area-rules";

// Reordenar presentes no painel: a lista sempre é a completa (inclui ocultos e reservados).
export const GIFT_REORDER_MIGRATION = "20261202000000_gift_reorder.sql";
const MAX_GIFTS = 1000;

/** Presente novo entra no fim da ordem do painel (maior + 10; 10 se não houver nenhum positivo). */
export function nextGiftSortOrder(existing: number[]): number {
  return Math.max(0, ...existing.filter(Number.isSafeInteger)) + 10;
}

/** Põe `activeId` na posição de `overId` e desloca os do meio (como arrastar). */
export function moveGiftId(ids: string[], activeId: string, overId: string): string[] {
  const from = ids.indexOf(activeId);
  const to = ids.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = [...ids];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** Botões subir (-1) e descer (+1); nas pontas devolve a mesma lista. */
export function moveGiftIdBy(ids: string[], id: string, delta: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  return moveGiftId(ids, id, ids[to]);
}

export function giftOrderChanged(saved: string[], current: string[]) {
  return saved.length !== current.length || saved.some((id, index) => id !== current[index]);
}

function uuidList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_GIFTS || !value.every(isUuid)) return null;
  const ids = value.map(id => (id as string).trim().toLowerCase());
  return new Set(ids).size === ids.length ? ids : null;
}

/** Servidor: `ids` é a ordem nova e `expected` a ordem que a tela leu; os dois têm os mesmos ids. */
export function parseGiftOrder(ids: unknown, expected: unknown) {
  const next = uuidList(ids);
  const seen = uuidList(expected);
  if (!next || !seen || next.length !== seen.length) return null;
  const set = new Set(seen);
  return next.every(id => set.has(id)) ? { ids: next, expected: seen } : null;
}

export function giftOrderError(error: { code?: string; message?: string }) {
  if (error.code === "PGRST202") return `Reordenar precisa da atualização do banco (${GIFT_REORDER_MIGRATION}). Nada foi alterado.`;
  if (error.message?.includes("ORDEM_ALTERADA")) return "A lista mudou em outra aba ou num presente editado. Nada foi alterado. Atualize a página e ordene de novo.";
  if (error.message?.includes("LISTA_INVALIDA") || error.message?.includes("ENTRADA_INVALIDA")) return "A ordem enviada não confere com os presentes. Atualize a página e tente de novo.";
  return "Não foi possível salvar a ordem. Tente novamente.";
}
