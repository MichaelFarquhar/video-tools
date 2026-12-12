import type { TFunction } from "i18next";
import type { CombineReason, ProgressUpdate } from "../lib/ffmpeg";

/** Keys from the backend are runtime strings, outside the typed key union. */
type DynamicKeyT = (key: string, options?: Record<string, unknown>) => string;

/**
 * Translates a backend `Result<_, String>` error.
 * Structured validation errors are encoded as `i18n:<key>` or
 * `i18n:<key>|{jsonParams}`; raw FFmpeg/OS errors pass through unchanged.
 */
export function translateBackendError(t: TFunction, raw: unknown): string {
  const msg = String(raw);
  if (!msg.startsWith("i18n:")) return msg;

  const tr = t as unknown as DynamicKeyT;
  const body = msg.slice("i18n:".length);
  const pipe = body.indexOf("|");
  if (pipe === -1) {
    return tr(body);
  }

  const key = body.slice(0, pipe);
  try {
    const params = JSON.parse(body.slice(pipe + 1)) as Record<string, unknown>;
    return tr(key, params);
  } catch {
    return tr(key);
  }
}

/** Localize a structured progress update from Rust. */
export function translateProgress(
  t: TFunction,
  update: ProgressUpdate,
): { label: string; detail: string | null } {
  const label = (t as unknown as DynamicKeyT)(
    update.code,
    update.params ?? undefined,
  );
  const detail = update.speed
    ? t("progress.detail.speed", { speed: update.speed })
    : null;
  return { label, detail };
}

/** Localize a structured combine-plan reason. */
export function translateCombineReason(
  t: TFunction,
  reason: CombineReason,
): string {
  switch (reason.type) {
    case "need_two":
      return t("combinePlan.reason.needTwo");
    case "same_container":
      return t("combinePlan.reason.sameContainer", { ext: reason.ext });
    case "mixed_containers":
      return t("combinePlan.reason.mixedContainers", { ext: reason.ext });
    case "all_match":
      return t("combinePlan.reason.allMatch", {
        ext: reason.ext,
        codecs:
          reason.codecs || t("combinePlan.codecs.matchingStreams"),
      });
    case "mixed_match":
      return t("combinePlan.reason.mixedMatch", {
        ext: reason.ext,
        codecs:
          reason.codecs || t("combinePlan.codecs.matchingStreams"),
      });
    case "normalized_timebase":
      return t("combinePlan.reason.normalizedTimebase", {
        ext: reason.ext,
        codecs:
          reason.codecs || t("combinePlan.codecs.matchingStreams"),
      });
    case "reencode": {
      const tr = t as unknown as DynamicKeyT;
      const diffList = reason.diffs
        .map((diff) => tr(`combinePlan.mismatch.${diff}`))
        .join(", ");
      return t("combinePlan.reason.reencode", { diffList });
    }
    default: {
      const _exhaustive: never = reason;
      return _exhaustive;
    }
  }
}
