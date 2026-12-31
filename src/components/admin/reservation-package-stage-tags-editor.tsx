"use client";

import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import type { ItemWorkflowStageTags } from "@/lib/item-workflow-stage-tags";
import type { ServiceAreaData } from "@/lib/package-types";
import { findShootTypeContext } from "@/lib/shoot-type-context";
import {
  adminOptionsFromStageDefinitions,
  applyItemStageOverride,
  BUILTIN_STAGE_LABELS,
  encodeStageDefinition,
  ensureUniqueCustomStageId,
  ITEM_STAGES_OVERRIDE_KEY,
  resolveWorkflowStages,
  sortStageDefinitions,
  type PackageWorkflowStageDefinition,
} from "@/lib/package-workflow-stages";
import { TRACKING_WORKFLOW_STAGE_ORDER } from "@/lib/tracking-workflow";
import { PostShootTagsEditor } from "@/components/admin/post-shoot-section-editor";

/** Rezervasyon ve çekim aşamaları her pakette zorunludur. */
const LOCKED_STAGE_KEYS = new Set(["rezervasyon", "cekim"]);
const CUSTOM_OPTION = "__custom__";

type ReservationPackageStageTagsEditorProps = {
  serviceAreaTitle: string;
  packageTitle?: string;
  shootTypeLabel: string;
  shootTypeId: string;
  serviceAreas: ServiceAreaData[];
  accentColor?: string;
  stageTags: ItemWorkflowStageTags;
  onChange: (stageTags: ItemWorkflowStageTags) => void;
  footer?: ReactNode;
};

export function ReservationPackageStageTagsEditor({
  serviceAreaTitle,
  packageTitle,
  shootTypeLabel,
  shootTypeId,
  serviceAreas,
  accentColor,
  stageTags,
  onChange,
  footer,
}: ReservationPackageStageTagsEditorProps) {
  const [customLabel, setCustomLabel] = useState("");
  const [addingCustom, setAddingCustom] = useState(false);
  const context = findShootTypeContext(serviceAreas, shootTypeId);
  const baseStages = resolveWorkflowStages(
    context?.shootType,
    context?.serviceArea.scheduleType,
  );
  const definitions = applyItemStageOverride(baseStages, stageTags);
  const stages = adminOptionsFromStageDefinitions(definitions);

  const missingBuiltins = TRACKING_WORKFLOW_STAGE_ORDER.filter(
    (key) => !definitions.some((stage) => stage.builtinKey === key),
  );

  function updateStageTags(stageId: string, tags: string[]) {
    onChange({
      ...stageTags,
      [stageId]: tags,
    });
  }

  function commitStages(next: PackageWorkflowStageDefinition[]) {
    onChange({
      ...stageTags,
      [ITEM_STAGES_OVERRIDE_KEY]: sortStageDefinitions(next).map(
        encodeStageDefinition,
      ),
    });
  }

  function removeStage(stageId: string) {
    const stage = definitions.find((entry) => entry.id === stageId);
    if (!stage) return;
    if (
      !window.confirm(
        `"${stages.find((s) => s.id === stageId)?.label ?? stage.label}" aşaması bu sipariş için kaldırılsın mı?`,
      )
    ) {
      return;
    }
    const nextTags = { ...stageTags };
    delete nextTags[stageId];
    onChange({
      ...nextTags,
      [ITEM_STAGES_OVERRIDE_KEY]: sortStageDefinitions(
        definitions.filter((entry) => entry.id !== stageId),
      ).map(encodeStageDefinition),
    });
  }

  function addStage(value: string) {
    if (!value) return;
    if (value === CUSTOM_OPTION) {
      setAddingCustom(true);
      return;
    }
    const builtinKey = value as (typeof TRACKING_WORKFLOW_STAGE_ORDER)[number];
    commitStages([
      ...definitions,
      {
        id: builtinKey,
        label: BUILTIN_STAGE_LABELS[builtinKey],
        kind: "builtin",
        builtinKey,
      },
    ]);
  }

  function addCustomStage() {
    const label = customLabel.trim();
    if (!label) return;
    commitStages([...definitions, ensureUniqueCustomStageId(definitions, label)]);
    setCustomLabel("");
    setAddingCustom(false);
  }

  return (
    <div
      className="rounded-xl border p-4"
      style={{
        borderColor: accentColor ? `${accentColor}55` : "rgba(255,255,255,0.1)",
        backgroundColor: accentColor ? `${accentColor}08` : "rgba(255,255,255,0.03)",
      }}
    >
      <h3
        className="text-sm font-semibold"
        style={{ color: accentColor ?? "#ffffff" }}
      >
        {serviceAreaTitle}
        {packageTitle ? ` · ${packageTitle}` : ""} · {shootTypeLabel}
      </h3>
      <div className="mt-4 space-y-4">
        {stages.map((stage) => {
          const definition = definitions.find((entry) => entry.id === stage.id);
          const locked = LOCKED_STAGE_KEYS.has(definition?.builtinKey ?? "");
          return (
            <div key={stage.id} className="relative">
              <PostShootTagsEditor
                title={stage.label}
                tags={stageTags[stage.id] ?? []}
                onChange={(tags) => updateStageTags(stage.id, tags)}
              />
              {locked ? null : (
                <button
                  type="button"
                  onClick={() => removeStage(stage.id)}
                  className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-red-500/10 hover:text-red-400"
                  aria-label={`${stage.label} aşamasını kaldır`}
                >
                  <X className="h-3.5 w-3.5" />
                  Bölümü kaldır
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <select
          value=""
          onChange={(event) => addStage(event.target.value)}
          className="w-full rounded-lg border border-white/10 bg-[#141414] px-3 py-2 text-sm text-white sm:max-w-xs"
        >
          <option value="">+ Süreç bölümü ekle...</option>
          {missingBuiltins.map((key) => (
            <option key={key} value={key}>
              {BUILTIN_STAGE_LABELS[key]}
            </option>
          ))}
          <option value={CUSTOM_OPTION}>Özel başlık…</option>
        </select>
        {addingCustom ? (
          <div className="flex min-w-0 flex-1 gap-2">
            <input
              autoFocus
              value={customLabel}
              onChange={(event) => setCustomLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addCustomStage();
                }
              }}
              placeholder="Bölüm başlığı"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#141414] px-3 py-2 text-sm text-white"
            />
            <button
              type="button"
              onClick={addCustomStage}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-black"
            >
              <Plus className="h-4 w-4" />
              Ekle
            </button>
          </div>
        ) : null}
      </div>
      {footer}
    </div>
  );
}
