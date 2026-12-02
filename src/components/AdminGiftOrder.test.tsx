import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { AdminCatalogGift } from "@/lib/gift-filters";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/admin/actions/gifts", () => ({ reordenarPresentes: vi.fn() }));

import AdminGiftCatalog from "./AdminGiftCatalog";
import AdminGiftOrderBoard from "./AdminGiftOrderBoard";

const gift = (id: string, title: string, patch: Partial<AdminCatalogGift> = {}): AdminCatalogGift => ({ id, title, image_url: null, type: "LIVRE", status: "DISPONIVEL", category: null, sort_order: 0,
  price_cents: null, min_cents: 1000, shares_taken: 0, total_shares: null, reservedBy: [], paidShares: 0, hasReceived: false, hasReservations: false, hasPending: false, ...patch });
const gifts = [gift("a", "Um presente para nós"), gift("b", "Panela", { type: "LINK", status: "OCULTO" }), gift("c", "Jogo de cama", { type: "LINK", status: "RESERVADO", hasReservations: true })];

describe("ordenar presentes no painel", () => {
  it("só oferece Ordenar quando a migração está no banco", () => {
    expect(renderToStaticMarkup(<AdminGiftCatalog gifts={gifts} />)).not.toContain("Ordenar presentes");
    expect(renderToStaticMarkup(<AdminGiftCatalog gifts={gifts} reorderReady />)).toContain("Ordenar presentes");
  });
  it("mostra a lista completa, com oculto e reservado, alça e setas", () => {
    const html = renderToStaticMarkup(<AdminGiftOrderBoard gifts={gifts} onClose={() => {}} />);
    for (const title of ["Um presente para nós", "Panela", "Jogo de cama"]) expect(html).toContain(title);
    expect(html).toContain("Oculto");
    expect(html).toContain("Reservado");
    expect(html.match(/aria-label="Arrastar /g)).toHaveLength(3);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Subir Um presente para nós"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Descer Jogo de cama"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Salvar ordem/);
  });
});
