import { z } from "zod";
import type { ItemWorkflowStageTags } from "@/lib/item-workflow-stage-tags";

/**
 * Yeni rezervasyon formu için çekim türüne (paket · tür) özel varsayılanlar.
 * Fiyat ve çekim günü bilinçli olarak kapsam dışı: fiyat her zaman paketin
 * güncel liste fiyatından gelir.
 */
const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Geçersiz saat")
  .or(z.literal(""));

export const itemPresetSchema = z.object({
  paymentType: z.enum(["pesin", "taksitli", "vadeli"]),
  readyTime: timeSchema,
  location: z.string().max(300),
  departureTime: timeSchema,
  arrivalTime: timeSchema,
  startTime: timeSchema,
  endTime: timeSchema,
});

export const stageTagsPresetSchema = z.record(
  z.string().max(200),
  z.array(z.string().max(300)).max(100),
);

export type ReservationItemPreset = z.infer<typeof itemPresetSchema>;
export type ReservationPresetSection = "item" | "tags";

export type ReservationPreset = {
  item?: ReservationItemPreset;
  tags?: ItemWorkflowStageTags;
};

/** shootTypeId → kayıtlı varsayılanlar */
export type ReservationPresetMap = Record<string, ReservationPreset>;

export const presetKeySchema = z.object({
  shootTypeId: z.string().min(1).max(100),
  section: z.enum(["item", "tags"]),
});

export const savePresetSchema = z.discriminatedUnion("section", [
  z.object({
    shootTypeId: z.string().min(1).max(100),
    section: z.literal("item"),
    data: itemPresetSchema,
  }),
  z.object({
    shootTypeId: z.string().min(1).max(100),
    section: z.literal("tags"),
    data: stageTagsPresetSchema,
  }),
]);

/** Formdaki kalemden yalnızca kaydedilecek alanları seçer (fiyat/tarih hariç). */
export function pickItemPreset(
  item: ReservationItemPreset,
): ReservationItemPreset {
  return {
    paymentType: item.paymentType,
    readyTime: item.readyTime,
    location: item.location,
    departureTime: item.departureTime,
    arrivalTime: item.arrivalTime,
    startTime: item.startTime,
    endTime: item.endTime,
  };
}
