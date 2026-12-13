// Texts of the Basket UI: one UTF-8 file per language in translations/ (<code>.json). English is loaded first
// and is the fallback for anything missing. A text with a number can have plural forms, chosen with the
// browser's Intl.PluralRules: {"one": "{n} change", "other": "{n} changes"} (Slovak also "few", Polish "many").
// Adding a language: a new file with the keys of en.json, and its code in LANGUAGES.

export const LANGUAGES = ["en", "cs", "de", "es", "fr", "it", "nl", "pl", "pt", "sk", "uk", "zh-Hans"];

const V = new URL(import.meta.url).search; // the version, so caches cannot mix old and new texts
const TEXTS = {};
const loading = {};

/** The language Basket uses for a Home Assistant or browser language: "de-AT" -> "de", "zh-CN" -> "zh-Hans",
 * "pt-BR" -> "pt"; English when there is no file for it. */
export function pickLanguage(code) {
  const c = String(code || "en");
  if (LANGUAGES.includes(c)) return c;
  const base = c.split(/[-_]/)[0].toLowerCase();
  if (base === "zh") return "zh-Hans";
  return LANGUAGES.includes(base) ? base : "en";
}

/** Load a language's texts (once). Never fails: without the file, English is used. */
export function loadLanguage(lang) {
  if (TEXTS[lang]) return Promise.resolve();
  if (!loading[lang]) {
    loading[lang] = fetch(new URL(`translations/${lang}.json${V}`, import.meta.url))
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((texts) => { TEXTS[lang] = texts; })
      .catch(() => { delete loading[lang]; }); // tried again next time
  }
  return loading[lang];
}

await loadLanguage("en");

const rules = {};
function pluralForm(lang, n) {
  try {
    return (rules[lang] || (rules[lang] = new Intl.PluralRules(lang))).select(Number(n));
  } catch (e) {
    return n === 1 ? "one" : "other";
  }
}

/** The text for key in lang, with {name} filled from vars; vars.n picks the plural form. */
export function translate(lang, key, vars) {
  let from = lang;
  let text = TEXTS[lang] && TEXTS[lang][key];
  if (text === undefined) { from = "en"; text = TEXTS.en && TEXTS.en[key]; }
  if (text === undefined) return key;
  if (typeof text === "object") {
    const n = vars && vars.n !== undefined ? vars.n : 0;
    text = text[pluralForm(from, n)] ?? text.other;
  }
  return vars ? text.replace(/\{(\w+)\}/g, (m, v) => (v in vars ? String(vars[v]) : m)) : text;
}
