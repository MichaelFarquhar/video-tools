import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localesDir = path.resolve(__dirname, "../src/i18n/locales");
const sourceLocale = "en";

function flatten(obj, prefix = "", out = new Map()) {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) {
    out.set(prefix, obj);
    return out;
  }
  for (const [key, value] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      flatten(value, next, out);
    } else {
      out.set(next, value);
    }
  }
  return out;
}

function placeholders(value) {
  if (typeof value !== "string") return [];
  return [...value.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)].map((m) =>
    m[1].trim(),
  );
}

function sortedUnique(arr) {
  return [...new Set(arr)].sort();
}

async function loadLocale(code) {
  const filePath = path.join(localesDir, `${code}.json`);
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw);
}

async function main() {
  const files = (await readdir(localesDir)).filter((f) => f.endsWith(".json"));
  const codes = files.map((f) => f.replace(/\.json$/, "")).sort();

  if (!codes.includes(sourceLocale)) {
    console.error(`Missing source locale: ${sourceLocale}.json`);
    process.exit(1);
  }

  const source = flatten(await loadLocale(sourceLocale));
  let failed = false;

  for (const code of codes) {
    if (code === sourceLocale) continue;
    const localePath = `${code}.json`;
    let data;
    try {
      data = await loadLocale(code);
    } catch (err) {
      console.error(`[${localePath}] invalid JSON: ${err.message}`);
      failed = true;
      continue;
    }

    const flat = flatten(data);
    const missing = [];
    const extra = [];
    const empty = [];
    const placeholderMismatch = [];

    for (const [key, sourceValue] of source.entries()) {
      if (!flat.has(key)) {
        missing.push(key);
        continue;
      }
      const value = flat.get(key);
      if (typeof value === "string" && value.trim() === "") {
        empty.push(key);
      }
      const sourcePh = sortedUnique(placeholders(sourceValue));
      const targetPh = sortedUnique(placeholders(value));
      if (sourcePh.join(",") !== targetPh.join(",")) {
        placeholderMismatch.push(
          `${key} (en: ${sourcePh.join("|") || "(none)"} → ${code}: ${targetPh.join("|") || "(none)"})`,
        );
      }
    }

    for (const key of flat.keys()) {
      if (!source.has(key)) extra.push(key);
    }

    if (
      missing.length ||
      extra.length ||
      empty.length ||
      placeholderMismatch.length
    ) {
      failed = true;
      console.error(`\n[${localePath}] failed checks:`);
      if (missing.length) {
        console.error(`  missing (${missing.length}):`);
        for (const key of missing) console.error(`    - ${key}`);
      }
      if (extra.length) {
        console.error(`  extra (${extra.length}):`);
        for (const key of extra) console.error(`    - ${key}`);
      }
      if (empty.length) {
        console.error(`  empty (${empty.length}):`);
        for (const key of empty) console.error(`    - ${key}`);
      }
      if (placeholderMismatch.length) {
        console.error(`  placeholder mismatch (${placeholderMismatch.length}):`);
        for (const row of placeholderMismatch) console.error(`    - ${row}`);
      }
    } else {
      console.log(`[${localePath}] OK (${flat.size} keys)`);
    }
  }

  if (failed) {
    process.exit(1);
  }
  console.log(`\ni18n check passed for ${codes.length - 1} locale(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
