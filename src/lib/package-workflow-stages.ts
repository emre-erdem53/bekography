import type { ScheduleType, ShootTypeData } from "@/lib/package-types";
import {
  TRACKING_WORKFLOW_STAGE_ORDER,
  type TrackingWorkflowStageId,
} from "@/lib/tracking-workflow";

export type PackageWorkflowBuiltinKey = TrackingWorkflowStageId;

export type PackageWorkflowStageDefinition = {
  id: string;
  label: string;
  kind: "builtin" | "custom";
  builtinKey?: PackageWorkflowBuiltinKey;
  daysAfterPrevious?: number;
};

const BUILTIN_LABELS: Record<PackageWorkflowBuiltinKey, string> = {
  rezervasyon: "Rezervasyon",
  cekim: "Çekim",
  dijital: "Çekilen Dijitaller",
  secim: "Seçim",
  duzenleme: "Düzenleme",
  baski: "Baskı",
};

export function slugifyWorkflowStageId(label: string) {
  return label
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/[^a-z0-9ğüşıöç]+/gi, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function defaultBuiltinStageDefinitions(
  scheduleType: ScheduleType = "indoor",
): PackageWorkflowStageDefinition[] {
  const order = TRACKING_WORKFLOW_STAGE_ORDER.filter(
    (id) => id !== "baski" || scheduleType === "outdoor",
  );

  return order.map((builtinKey) => ({
    id: builtinKey,
    label: BUILTIN_LABELS[builtinKey],
    kind: "builtin" as const,
    builtinKey,
  }));
}

/** Çekim türünün süreç aşamaları; tanımlı değilse hizmet alanının takvim tipine göre varsayılan. */
export function resolveWorkflowStages(
  shootType: Pick<ShootTypeData, "content"> | undefined,
  scheduleType: ScheduleType = "indoor",
): PackageWorkflowStageDefinition[] {
  const stages = shootType?.content?.workflowStages;
  if (stages?.length) return stages;
  return defaultBuiltinStageDefinitions(scheduleType);
}

/**
 * Rezervasyon bazında süreç aşaması özelleştirmesi. Paket aşamalarından farklı
 * olarak (ör. salon paketine baskı eklemek veya baskıyı kaldırmak) bu kalemin
 * etiket kaydında `__stages` anahtarı altında tutulur.
 * Girdi biçimi: yerleşik aşama anahtarı ("baski") veya "custom:<id>:<başlık>".
 */
export const ITEM_STAGES_OVERRIDE_KEY = "__stages";

export function encodeStageDefinition(
  stage: PackageWorkflowStageDefinition,
): string {
  if (stage.kind === "builtin" && stage.builtinKey) return stage.builtinKey;
  return `custom:${stage.id}:${stage.label}`;
}

function decodeStageEntry(
  entry: string,
  base: PackageWorkflowStageDefinition[],
): PackageWorkflowStageDefinition | null {
  if (entry.startsWith("custom:")) {
    const rest = entry.slice("custom:".length);
    const separator = rest.indexOf(":");
    if (separator <= 0) return null;
    const id = rest.slice(0, separator);
    const label = rest.slice(separator + 1).trim();
    if (!label) return null;
    const existing = base.find((stage) => stage.id === id);
    return existing ?? { id, label, kind: "custom" };
  }
  const builtinKey = entry as PackageWorkflowBuiltinKey;
  if (!(builtinKey in BUILTIN_LABELS)) return null;
  const existing = base.find((stage) => stage.builtinKey === builtinKey);
  return (
    existing ?? {
      id: builtinKey,
      label: BUILTIN_LABELS[builtinKey],
      kind: "builtin",
      builtinKey,
    }
  );
}

export function applyItemStageOverride(
  base: PackageWorkflowStageDefinition[],
  itemStageTags?: Record<string, string[]> | null,
): PackageWorkflowStageDefinition[] {
  const entries = itemStageTags?.[ITEM_STAGES_OVERRIDE_KEY];
  if (!entries?.length) return base;
  const decoded = entries
    .map((entry) => decodeStageEntry(entry, base))
    .filter((stage): stage is PackageWorkflowStageDefinition => Boolean(stage));
  return decoded.length > 0 ? decoded : base;
}

/** Yerleşik aşamaları standart sıraya, özel aşamaları sona yerleştirir. */
export function sortStageDefinitions(
  stages: PackageWorkflowStageDefinition[],
): PackageWorkflowStageDefinition[] {
  const builtin = TRACKING_WORKFLOW_STAGE_ORDER.flatMap((key) =>
    stages.filter((stage) => stage.builtinKey === key),
  );
  const custom = stages.filter((stage) => stage.kind === "custom");
  return [...builtin, ...custom];
}

// Bu modül tracking-workflow ile döngüsel import içinde: ondan gelen değerler
// yalnızca fonksiyon içinde okunmalı. Modül seviyesinde okumak, yükleme
// sırasına göre "before initialization" hatasıyla sayfayı çökertir.
export { BUILTIN_LABELS as BUILTIN_STAGE_LABELS };

export function packageHasPrintingStage(
  stages: PackageWorkflowStageDefinition[],
): boolean {
  return stages.some((stage) => stage.builtinKey === "baski");
}

export function getStageDefinitionById(
  stages: PackageWorkflowStageDefinition[],
  stageId: string,
): PackageWorkflowStageDefinition | undefined {
  return stages.find((stage) => stage.id === stageId);
}

export function createCustomWorkflowStage(
  label: string,
): PackageWorkflowStageDefinition {
  const trimmed = label.trim();
  const baseId = slugifyWorkflowStageId(trimmed) || "ozel-asama";
  return {
    id: baseId,
    label: trimmed,
    kind: "custom",
    daysAfterPrevious: undefined,
  };
}

export function ensureUniqueCustomStageId(
  stages: PackageWorkflowStageDefinition[],
  label: string,
): PackageWorkflowStageDefinition {
  const stage = createCustomWorkflowStage(label);
  if (!stages.some((entry) => entry.id === stage.id)) {
    return stage;
  }
  let suffix = 2;
  while (stages.some((entry) => entry.id === `${stage.id}-${suffix}`)) {
    suffix += 1;
  }
  return { ...stage, id: `${stage.id}-${suffix}` };
}

export function adminOptionsFromStageDefinitions(
  stages: PackageWorkflowStageDefinition[],
): Array<{ id: string; label: string }> {
  return stages.map((stage) => ({
    id: stage.id,
    label:
      stage.kind === "builtin" && stage.builtinKey
        ? BUILTIN_LABELS[stage.builtinKey] ?? stage.label
        : stage.label,
  }));
}

export function resolveStageTagsForDefinition(
  tagsByStage: Record<string, string[]> | undefined,
  stageId: string,
  builtinKey?: PackageWorkflowBuiltinKey,
): string[] {
  if (!tagsByStage) return [];
  const direct = tagsByStage[stageId];
  if (direct?.length) return direct;
  if (builtinKey) {
    const legacy = tagsByStage[builtinKey];
    if (legacy?.length) return legacy;
  }
  return [];
}
