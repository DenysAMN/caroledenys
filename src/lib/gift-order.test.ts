import { describe, expect, it } from "vitest";
import { GIFT_REORDER_MIGRATION, giftOrderChanged, giftOrderError, moveGiftId, moveGiftIdBy, parseGiftOrder } from "./gift-order";

const a = "00000000-0000-4000-8000-00000000000a";
const b = "00000000-0000-4000-8000-00000000000b";
const c = "00000000-0000-4000-8000-00000000000c";
const d = "00000000-0000-4000-8000-00000000000d";
const ids = [a, b, c, d];

describe("nova ordem dos presentes", () => {
  it("insere no destino e desloca os do meio, sem trocar", () => {
    expect(moveGiftId(ids, d, a)).toEqual([d, a, b, c]);
    expect(moveGiftId(ids, a, c)).toEqual([b, c, a, d]);
  });
  it("mantém todos os ids e ignora movimento vazio ou estranho", () => {
    const moved = moveGiftId(ids, b, d);
    expect([...moved].sort()).toEqual([...ids].sort());
    expect(moveGiftId(ids, a, a)).toBe(ids);
    expect(moveGiftId(ids, a, "x")).toBe(ids);
    expect(moveGiftId(ids, "x", a)).toBe(ids);
  });
  it("sobe e desce uma posição pelos botões, parando nas pontas", () => {
    expect(moveGiftIdBy(ids, c, -1)).toEqual([a, c, b, d]);
    expect(moveGiftIdBy(ids, b, 1)).toEqual([a, c, b, d]);
    expect(moveGiftIdBy(ids, a, -1)).toBe(ids);
    expect(moveGiftIdBy(ids, d, 1)).toBe(ids);
  });
  it("sabe se a ordem mudou", () => {
    expect(giftOrderChanged(ids, [...ids])).toBe(false);
    expect(giftOrderChanged(ids, [b, a, c, d])).toBe(true);
  });
});

describe("validação da ordem no servidor", () => {
  it("aceita a lista completa e normaliza para minúsculas", () => {
    expect(parseGiftOrder([d.toUpperCase(), a, b, c], ids)).toEqual({ ids: [d, a, b, c], expected: ids });
  });
  it("recusa id repetido, inválido, lista vazia ou conjuntos diferentes", () => {
    expect(parseGiftOrder([a, a, b, c], ids)).toBeNull();
    expect(parseGiftOrder([a, b, c, "x"], ids)).toBeNull();
    expect(parseGiftOrder([], [])).toBeNull();
    expect(parseGiftOrder([a, b, c], ids)).toBeNull();
    expect(parseGiftOrder([a, b, c, d], [a, b, c])).toBeNull();
    expect(parseGiftOrder([a, b, c, d], [a, b, c, c])).toBeNull();
    expect(parseGiftOrder("abc", ids)).toBeNull();
    expect(parseGiftOrder(ids, null)).toBeNull();
  });
  it("recusa lista grande demais", () => {
    const many = Array.from({ length: 1001 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(parseGiftOrder(many, many)).toBeNull();
  });
  it("traduz os erros do banco", () => {
    expect(giftOrderError({ code: "PGRST202" })).toContain(GIFT_REORDER_MIGRATION);
    expect(giftOrderError({ message: "ORDEM_ALTERADA" })).toContain("outra aba");
    expect(giftOrderError({ message: "LISTA_INVALIDA" })).toContain("Atualize");
    expect(giftOrderError({ message: "boom" })).toContain("Tente novamente");
  });
});

describe("nextGiftSortOrder", () => {
  it("puts a new gift after the last one, even when the list is empty or has negative orders", async () => {
    const { nextGiftSortOrder } = await import("./gift-order");
    expect(nextGiftSortOrder([10, 30, 20])).toBe(40);
    expect(nextGiftSortOrder([])).toBe(10);
    expect(nextGiftSortOrder([-50, -20])).toBe(10);
  });
});
