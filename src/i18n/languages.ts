export type TextDirection = "ltr" | "rtl";

export interface LanguageDefinition {
  code: string;
  /** Native endonym shown in the language picker */
  nativeLabel: string;
  dir: TextDirection;
}

/** Locales shipped with the app. English is the source of truth. */
export const SUPPORTED_LANGUAGES: LanguageDefinition[] = [
  { code: "en", nativeLabel: "English", dir: "ltr" },
  { code: "es", nativeLabel: "Español", dir: "ltr" },
  { code: "fr", nativeLabel: "Français", dir: "ltr" },
  { code: "de", nativeLabel: "Deutsch", dir: "ltr" },
  { code: "ja", nativeLabel: "日本語", dir: "ltr" },
];

export const DEFAULT_LANGUAGE = "en";

export const LANGUAGE_STORAGE_KEY = "video-tools.language";

/** Sentinel value meaning "follow the OS / browser language". */
export const SYSTEM_LANGUAGE = "system";

export function isSupportedLanguage(code: string): boolean {
  return SUPPORTED_LANGUAGES.some((lang) => lang.code === code);
}

export function resolveSystemLanguage(
  navigatorLanguage = typeof navigator !== "undefined"
    ? navigator.language
    : DEFAULT_LANGUAGE,
): string {
  const normalized = navigatorLanguage.trim().toLowerCase();
  if (!normalized) return DEFAULT_LANGUAGE;

  const exact = SUPPORTED_LANGUAGES.find(
    (lang) => lang.code.toLowerCase() === normalized,
  );
  if (exact) return exact.code;

  const base = normalized.split("-")[0];
  const baseMatch = SUPPORTED_LANGUAGES.find(
    (lang) => lang.code.toLowerCase() === base,
  );
  return baseMatch?.code ?? DEFAULT_LANGUAGE;
}

export function getLanguageDirection(code: string): TextDirection {
  return (
    SUPPORTED_LANGUAGES.find((lang) => lang.code === code)?.dir ?? "ltr"
  );
}
