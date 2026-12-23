"use client";

import { useActionState } from "react";
import { uploadSummaries, type UploadState } from "./actions";

export function UploadForm() {
  const [state, action, pending] = useActionState<UploadState, FormData>(
    uploadSummaries,
    null,
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="summaries-file" className="text-sm font-semibold">
        Archivo con los resúmenes (.json)
      </label>
      <input
        id="summaries-file"
        name="file"
        type="file"
        accept="application/json,.json"
        required
        className="text-base file:mr-3 file:h-10 file:rounded-[10px] file:border file:border-line-strong file:bg-surface file:px-3.5 file:text-[13px] file:font-semibold file:text-ink md:text-sm"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          aria-live="polite"
          className={`text-sm ${state?.ok ? "text-mint-ink" : "text-danger"}`}
        >
          {state?.message ?? ""}
        </p>
        <button
          type="submit"
          disabled={pending}
          className="h-10 rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent disabled:opacity-60"
        >
          {pending ? "Cargando…" : "Cargar resúmenes"}
        </button>
      </div>
    </form>
  );
}
