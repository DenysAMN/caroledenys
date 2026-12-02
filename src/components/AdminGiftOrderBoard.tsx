"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { reordenarPresentes } from "@/app/admin/actions/gifts";
import { giftOrderChanged, moveGiftId, moveGiftIdBy } from "@/lib/gift-order";
import { giftAvailable, type AdminCatalogGift } from "@/lib/gift-filters";

type Props = { gifts: AdminCatalogGift[]; onClose: () => void };
const typeLabel = (type: string) => type === "LINK" ? "Loja" : type === "COTAS" ? "Cotas" : "Valor livre";
const situation = (gift: AdminCatalogGift) => gift.status === "OCULTO" ? "Oculto" : giftAvailable(gift) ? "Disponível" : "Reservado";

function Row({ gift, position, total, disabled, onMove }: { gift: AdminCatalogGift; position: number; total: number; disabled: boolean; onMove: (delta: -1 | 1) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: gift.id, disabled });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`admin-order-row${isDragging ? " is-dragging" : ""}${gift.status === "OCULTO" ? " is-hidden" : ""}`}>
    <button ref={setActivatorNodeRef} type="button" className="admin-order-handle" {...attributes} {...listeners} aria-label={`Arrastar ${gift.title}, posição ${position}`} disabled={disabled}>⠿</button>
    <span className="admin-order-number">{position}</span>
    <div className="admin-gift-miniature">{gift.image_url ? <Image src={gift.image_url} alt="" fill sizes="56px" draggable={false} /> : <span>C&amp;D</span>}</div>
    <div className="admin-order-name"><strong>{gift.title}</strong><small>{typeLabel(gift.type)} · {situation(gift)}</small></div>
    <div className="admin-order-arrows">
      <button type="button" onClick={() => onMove(-1)} disabled={disabled || position === 1} aria-label={`Subir ${gift.title}`}>↑</button>
      <button type="button" onClick={() => onMove(1)} disabled={disabled || position === total} aria-label={`Descer ${gift.title}`}>↓</button>
    </div>
  </li>;
}

export default function AdminGiftOrderBoard({ gifts, onClose }: Props) {
  const router = useRouter();
  const byId = new Map(gifts.map(gift => [gift.id, gift]));
  const [saved, setSaved] = useState(() => gifts.map(gift => gift.id));
  const [order, setOrder] = useState(saved);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const locked = useRef(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 7 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const changed = giftOrderChanged(saved, order);
  const active = activeId ? byId.get(activeId) : undefined;

  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  function update(next: string[]) { if (next !== order) { setOrder(next); setMessage(null); } }
  function finish({ active: dragged, over }: DragEndEvent) {
    setActiveId(null);
    if (over && !saving) update(moveGiftId(order, String(dragged.id), String(over.id)));
  }
  async function save() {
    if (!changed || locked.current) return;
    locked.current = true; setSaving(true); setMessage(null);
    try {
      const result = await reordenarPresentes(order, saved);
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) { setSaved(order); router.refresh(); }
    } catch { setMessage({ ok: false, text: "Não foi possível salvar a ordem. Tente novamente." }); }
    finally { locked.current = false; setSaving(false); }
  }
  function close() {
    if (changed && !window.confirm("Sair sem salvar a ordem nova?")) return;
    onClose();
  }

  return <section className="admin-form-sheet admin-order-board" aria-label="Ordenar presentes">
    <h2>Ordem no site</h2>
    <p>Arraste pela alça ⠿ ou use as setas. A lista tem todos os presentes, inclusive ocultos e reservados. No site, os reservados aparecem no fim, nesta mesma ordem.</p>
    <p className="admin-photo-tip">No celular, arraste pela alça e role pela área ao redor. Pelo teclado: foque a alça, pressione espaço, use as setas e pressione espaço para soltar; Esc cancela.</p>
    <DndContext id="admin-gift-order" sensors={sensors} collisionDetection={closestCenter} onDragStart={event => setActiveId(String(event.active.id))} onDragCancel={() => setActiveId(null)} onDragEnd={finish}
      accessibility={{ screenReaderInstructions: { draggable: "Pressione espaço para pegar o presente, setas para mover, espaço para soltar e Escape para cancelar." }, announcements: {
        onDragStart: () => "Presente selecionado para mover.",
        onDragOver: ({ over }) => over ? `Sobre a posição ${order.indexOf(String(over.id)) + 1}.` : "Fora da lista.",
        onDragEnd: ({ over }) => over ? "Presente solto. Clique em Salvar ordem para gravar." : "Movimento cancelado.",
        onDragCancel: () => "Movimento cancelado.",
      } }}>
      <SortableContext items={order} strategy={verticalListSortingStrategy}>
        <ol className="admin-order-list">{order.map((id, index) => {
          const gift = byId.get(id);
          return gift ? <Row key={id} gift={gift} position={index + 1} total={order.length} disabled={saving} onMove={delta => update(moveGiftIdBy(order, id, delta))} /> : null;
        })}</ol>
      </SortableContext>
      <DragOverlay>{active ? <div className="admin-order-overlay"><strong>{active.title}</strong></div> : null}</DragOverlay>
    </DndContext>
    <div className="admin-order-actions">
      <span role="status" className={message ? message.ok ? "is-ok" : "is-error" : ""}>{saving ? "Salvando ordem…" : message?.text ?? (changed ? "Ordem alterada, ainda não salva." : "Nenhuma mudança.")}</span>
      <button type="button" className="btn btn-ghost" onClick={() => { setOrder(saved); setMessage(null); }} disabled={!changed || saving}>Desfazer</button>
      <button type="button" className="btn btn-ghost" onClick={close} disabled={saving}>Voltar à lista</button>
      <button type="button" className="btn" onClick={save} disabled={!changed || saving}>Salvar ordem</button>
    </div>
  </section>;
}
