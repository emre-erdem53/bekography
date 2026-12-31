"use client";

import { useState } from "react";
import { BookmarkCheck, RotateCcw, Save } from "lucide-react";

type ReservationPresetControlsProps = {
  /** "Dış Çekim · Sahil Prime · Fotoğraf" */
  packageLabel: string;
  /** Kaydın ne içerdiğini anlatan kısa not. */
  hint: string;
  hasPreset: boolean;
  /** Başarısızlıkta kullanıcıya gösterilecek mesajla hata fırlatır. */
  onSave: () => Promise<void>;
  onReset: () => Promise<void>;
};

export function ReservationPresetControls({
  packageLabel,
  hint,
  hasPreset,
  onSave,
  onReset,
}: ReservationPresetControlsProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  async function run(action: () => Promise<void>, successText: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ ok: true, text: successText });
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : "İşlem başarısız",
      });
    } finally {
      setBusy(false);
    }
  }

  function handleReset() {
    if (
      !window.confirm(
        `"${packageLabel}" için kayıtlı ayar silinsin mi? Sonraki rezervasyonlarda paketin standart hali gelir. Bu formdaki bilgiler değişmez.`,
      )
    ) {
      return;
    }
    void run(onReset, "Kayıt silindi, sonraki rezervasyonlarda standart hali gelecek.");
  }

  return (
    <div className="mt-4 border-t border-white/10 pt-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void run(
              onSave,
              "Kaydedildi. Bu paketi eklediğiniz yeni rezervasyonlarda böyle gelecek.",
            )
          }
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-white transition hover:border-white/30 hover:bg-white/10 disabled:opacity-50"
        >
          <Save className="h-4 w-4 shrink-0" aria-hidden />
          {busy ? "Kaydediliyor..." : "Bu paket için varsayılan olarak kaydet"}
        </button>
        {hasPreset ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm text-zinc-400 transition hover:text-white disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden />
            Varsayılana dön
          </button>
        ) : null}
      </div>
      <p
        role="status"
        className={`mt-2 text-xs ${
          message
            ? message.ok
              ? "text-emerald-400"
              : "text-red-400"
            : "text-zinc-500"
        }`}
      >
        {message ? (
          message.text
        ) : (
          <>
            {hasPreset ? (
              <span className="mr-1 inline-flex items-center gap-1 text-emerald-400/90">
                <BookmarkCheck className="h-3.5 w-3.5" aria-hidden />
                Bu paketin kayıtlı ayarı var.
              </span>
            ) : null}
            {hint}
          </>
        )}
      </p>
    </div>
  );
}
