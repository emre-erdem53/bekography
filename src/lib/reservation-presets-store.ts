import { prisma } from "@/lib/prisma";
import {
  itemPresetSchema,
  stageTagsPresetSchema,
  type ReservationPresetMap,
  type ReservationPresetSection,
} from "@/lib/reservation-presets";

/**
 * AppSettings tablosunda her paket ve bölüm ayrı satırdır; bir kaydı
 * güncellemek diğer paketleri veya site ayarlarını ("default") etkilemez.
 */
const PREFIX = "reservation-preset";

function rowId(section: ReservationPresetSection, shootTypeId: string) {
  return `${PREFIX}:${section}:${shootTypeId}`;
}

export async function getReservationPresets(): Promise<ReservationPresetMap> {
  const rows = await prisma.appSettings.findMany({
    where: { id: { startsWith: `${PREFIX}:` } },
  });

  const presets: ReservationPresetMap = {};
  for (const row of rows) {
    const [, section, ...rest] = row.id.split(":");
    const shootTypeId = rest.join(":");
    if (!shootTypeId) continue;

    if (section === "item") {
      const parsed = itemPresetSchema.safeParse(row.settings);
      if (parsed.success) {
        presets[shootTypeId] = { ...presets[shootTypeId], item: parsed.data };
      }
    } else if (section === "tags") {
      const parsed = stageTagsPresetSchema.safeParse(row.settings);
      if (parsed.success) {
        presets[shootTypeId] = { ...presets[shootTypeId], tags: parsed.data };
      }
    }
  }
  return presets;
}

export async function saveReservationPreset(
  section: ReservationPresetSection,
  shootTypeId: string,
  settings: Record<string, string | string[]>,
) {
  const id = rowId(section, shootTypeId);
  await prisma.appSettings.upsert({
    where: { id },
    create: { id, settings },
    update: { settings },
  });
}

export async function deleteReservationPreset(
  section: ReservationPresetSection,
  shootTypeId: string,
) {
  await prisma.appSettings.deleteMany({
    where: { id: rowId(section, shootTypeId) },
  });
}
