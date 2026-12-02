import { describe, expect, it } from "vitest";
import { MIN_LIVRE_CENTS, isLivreAmountValid } from "./livre-amount";

describe("valor livre a partir de R$ 10", () => {
  it("fixa o mínimo em 1000 centavos", () => {
    expect(MIN_LIVRE_CENTS).toBe(1000);
  });
  it("recusa 999 e aceita 1000 ou mais", () => {
    expect(isLivreAmountValid(999)).toBe(false);
    expect(isLivreAmountValid(1000)).toBe(true);
    expect(isLivreAmountValid(1001)).toBe(true);
  });
  it("recusa valores que não são centavos inteiros", () => {
    for (const value of [Number.NaN, 1000.5, -1000, Infinity]) expect(isLivreAmountValid(value)).toBe(false);
  });
});
