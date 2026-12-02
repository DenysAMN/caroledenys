// Valor livre: o convidado escolhe qualquer valor a partir de R$ 10.
// Mínimo fixo para todo presente LIVRE; gifts.min_cents não é mais editável.
export const MIN_LIVRE_CENTS = 1000;

export function isLivreAmountValid(cents: number): boolean {
  return Number.isSafeInteger(cents) && cents >= MIN_LIVRE_CENTS;
}
