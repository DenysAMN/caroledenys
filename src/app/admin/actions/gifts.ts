"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-auth";
import { GIFT_IMAGE_BUCKET } from "@/lib/admin-gifts";
import {
  parseGiftForm,
  validateGiftImageMetadata,
} from "@/lib/gift-validation";
import { createAdminClient } from "@/lib/supabaseAdmin";
import { giftOrderError, nextGiftSortOrder, parseGiftOrder } from "@/lib/gift-order";

export type GiftActionState = { error: string | null };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function imageFrom(formData: FormData): File | null {
  const value = formData.get("image");
  return value instanceof File && value.size > 0 ? value : null;
}

async function uploadGiftImage(giftId: string, file: File) {
  const metadata = validateGiftImageMetadata(file.type, file.size);
  if (!metadata.ok) {
    return { ok: false as const, error: "Use uma imagem JPG, PNG ou WebP de até 4 MB." };
  }

  const admin = createAdminClient();
  const path = `${giftId}/${Date.now()}-${randomUUID()}.${metadata.extension}`;
  const { error } = await admin.storage.from(GIFT_IMAGE_BUCKET).upload(
    path,
    Buffer.from(await file.arrayBuffer()),
    { contentType: file.type, cacheControl: "31536000", upsert: false }
  );
  if (error) return { ok: false as const, error: "Não foi possível enviar a imagem." };

  const { data } = admin.storage.from(GIFT_IMAGE_BUCKET).getPublicUrl(path);
  return { ok: true as const, path, publicUrl: data.publicUrl };
}

function storagePath(publicUrl: string | null): string | null {
  if (!publicUrl) return null;
  const marker = `/storage/v1/object/public/${GIFT_IMAGE_BUCKET}/`;
  const index = publicUrl.indexOf(marker);
  return index >= 0 ? decodeURIComponent(publicUrl.slice(index + marker.length)) : null;
}

function revalidateCatalog(id?: string) {
  revalidatePath("/");
  revalidatePath("/presentes");
  revalidatePath("/admin");
  revalidatePath("/admin/presentes");
  if (id) revalidatePath(`/presentes/${id}`);
}

export async function criarPresente(
  _previousState: GiftActionState,
  formData: FormData
): Promise<GiftActionState> {
  await requireAdmin();
  const parsed = parseGiftForm(formData);
  if (!parsed.ok) return { error: parsed.error };

  const admin = createAdminClient();
  // Presente novo entra no fim da ordem definida em "Ordenar presentes".
  const { data: last } = await admin
    .from("gifts")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1);
  const sortOrder = nextGiftSortOrder((last ?? []).map(row => row.sort_order));
  const { data: created, error } = await admin
    .from("gifts")
    .insert({ ...parsed.gift, sort_order: sortOrder })
    .select("id")
    .single();
  if (error || !created) return { error: error?.message ?? "Não foi possível criar." };

  const image = imageFrom(formData);
  if (image) {
    const uploaded = await uploadGiftImage(created.id, image);
    if (!uploaded.ok) {
      await admin.from("gifts").delete().eq("id", created.id);
      return { error: uploaded.error };
    }
    const { error: imageError } = await admin
      .from("gifts")
      .update({ image_url: uploaded.publicUrl })
      .eq("id", created.id);
    if (imageError) {
      await admin.storage.from(GIFT_IMAGE_BUCKET).remove([uploaded.path]);
      await admin.from("gifts").delete().eq("id", created.id);
      return { error: "Não foi possível salvar a imagem." };
    }
  }

  revalidateCatalog(created.id);
  redirect("/admin/presentes");
}

export async function editarPresente(
  giftId: string,
  _previousState: GiftActionState,
  formData: FormData
): Promise<GiftActionState> {
  await requireAdmin();
  if (!UUID_PATTERN.test(giftId)) return { error: "Presente inválido." };
  const parsed = parseGiftForm(formData);
  if (!parsed.ok) return { error: parsed.error };

  const admin = createAdminClient();
  const { data: current } = await admin
    .from("gifts")
    .select("image_url")
    .eq("id", giftId)
    .maybeSingle();
  if (!current) return { error: "Presente não encontrado." };

  const image = imageFrom(formData);
  const uploaded = image ? await uploadGiftImage(giftId, image) : null;
  if (uploaded && !uploaded.ok) return { error: uploaded.error };

  const payload = uploaded?.ok
    ? { ...parsed.gift, image_url: uploaded.publicUrl }
    : parsed.gift;
  const { error } = await admin.from("gifts").update(payload).eq("id", giftId);
  if (error) {
    if (uploaded?.ok) {
      await admin.storage.from(GIFT_IMAGE_BUCKET).remove([uploaded.path]);
    }
    return { error: error.message };
  }

  if (uploaded?.ok) {
    const oldPath = storagePath(current.image_url);
    if (oldPath) await admin.storage.from(GIFT_IMAGE_BUCKET).remove([oldPath]);
  }

  revalidateCatalog(giftId);
  redirect("/admin/presentes");
}

export async function excluirPresente(giftId: string) {
  await requireAdmin();
  if (!UUID_PATTERN.test(giftId)) return { ok: false, message: "Presente inválido." };

  const admin = createAdminClient();
  const { count, error: countError } = await admin.from("claims").select("id", { count: "exact", head: true }).eq("gift_id", giftId);
  if (countError) return { ok: false, message: "Não foi possível conferir as reservas deste presente." };
  if (count !== 0) return { ok: false, message: "Este presente tem reservas no histórico. Use Oculto para retirá-lo do site." };
  const { data: current } = await admin
    .from("gifts")
    .select("image_url")
    .eq("id", giftId)
    .maybeSingle();
  const { error } = await admin.from("gifts").delete().eq("id", giftId);
  if (error) return { ok: false, message: error.message };

  const oldPath = storagePath(current?.image_url ?? null);
  if (oldPath) await admin.storage.from(GIFT_IMAGE_BUCKET).remove([oldPath]);
  revalidateCatalog(giftId);
  return { ok: true, message: "Presente excluído." };
}

export type GiftOrderResult = { ok: boolean; message: string };

/** Grava a ordem de todos os presentes. `expected` é a ordem que a tela leu (proteção contra outra aba). */
export async function reordenarPresentes(ids: string[], expected: string[]): Promise<GiftOrderResult> {
  await requireAdmin();
  const parsed = parseGiftOrder(ids, expected);
  if (!parsed) return { ok: false, message: "Ordem inválida. Atualize a página e tente de novo." };
  const { error } = await createAdminClient().rpc("admin_reorder_gifts", { p_ids: parsed.ids, p_expected: parsed.expected });
  if (error) return { ok: false, message: giftOrderError(error) };
  revalidatePath("/");
  revalidatePath("/presentes");
  revalidatePath("/admin/presentes");
  return { ok: true, message: "Ordem salva. O site já mostra a lista nesta ordem." };
}
