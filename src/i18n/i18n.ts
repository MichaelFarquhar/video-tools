import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  SYSTEM_LANGUAGE,
  getLanguageDirection,
  isSupportedLanguage,
  resolveSystemLanguage,
} from "./languages";
import de from "./locales/de.json";
import en from "./locales/en.json";
import es from "./locales/es.json";
import fr from "./locales/fr.json";
import ja from "./locales/ja.json";

export type LanguagePreference = typeof SYSTEM_LANGUAGE | string;

function readStoredPreference(): LanguagePreference {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (!stored || stored === SYSTEM_LANGUAGE) return SYSTEM_LANGUAGE;
    if (isSupportedLanguage(stored)) return stored;
  } catch {
    // Ignore storage access errors (private mode, etc.)
  }
  return SYSTEM_LANGUAGE;
}

export function getLanguagePreference(): LanguagePreference {
  return readStoredPreference();
}

export function resolveActiveLanguage(
  preference: LanguagePreference = readStoredPreference(),
): string {
  if (preference === SYSTEM_LANGUAGE) {
    return resolveSystemLanguage();
  }
  return isSupportedLanguage(preference) ? preference : DEFAULT_LANGUAGE;
}

export function applyDocumentLanguage(code: string): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = code;
  document.documentElement.dir = getLanguageDirection(code);
}

async function syncWindowTitle(title: string): Promise<void> {
  if (typeof document !== "undefined") {
    document.title = title;
  }
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    await getCurrentWindow().setTitle(title);
  } catch {
    // Not running inside Tauri, or window API unavailable.
  }
}

export async function setLanguagePreference(
  preference: LanguagePreference,
): Promise<void> {
  try {
    if (preference === SYSTEM_LANGUAGE) {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, SYSTEM_LANGUAGE);
    } else {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, preference);
    }
  } catch {
    // Ignore persistence failures.
  }

  const active = resolveActiveLanguage(preference);
  await i18n.changeLanguage(active);
  applyDocumentLanguage(active);
  await syncWindowTitle(i18n.t("app.windowTitle"));
}

const initialLanguage = resolveActiveLanguage();

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    es: { translation: es },
    fr: { translation: fr },
    de: { translation: de },
    ja: { translation: ja },
  },
  lng: initialLanguage,
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false },
  returnNull: false,
});

applyDocumentLanguage(initialLanguage);
void syncWindowTitle(i18n.t("app.windowTitle"));

i18n.on("languageChanged", (code) => {
  applyDocumentLanguage(code);
  void syncWindowTitle(i18n.t("app.windowTitle"));
});

export default i18n;
