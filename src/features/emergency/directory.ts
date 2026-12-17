import type { EmergencyDirectoryDto } from "../../api/types";

// The emergency directory as the screens use it. Same rules as Android's data/emergency/EmergencyDirectory.kt.

/** The icons drawn for emergency numbers, by the server's key (EmergencyNumber::ICONS). */
export const EMERGENCY_ICONS = [
  "phone",
  "ambulance",
  "police",
  "fire",
  "hospital",
  "station",
  "electricity",
  "government",
  "water",
  "gas",
  "sewage",
  "traffic",
  "highway",
  "child",
  "health",
  "support",
  "complaints",
  "telecom",
] as const;
export type EmergencyIconKey = (typeof EMERGENCY_ICONS)[number];

/** A key this version does not know is a phone, so the dashboard can add icons later. */
export function iconKey(raw: string | null | undefined): EmergencyIconKey {
  const key = (raw ?? "").toLowerCase();
  return (EMERGENCY_ICONS as readonly string[]).includes(key) ? (key as EmergencyIconKey) : "phone";
}

/** The server's key for the first section, drawn in the error colour. */
export const CRITICAL = "critical";

export interface EmergencyContact {
  id: string;
  name: string;
  number: string;
  alternative: string | null;
  icon: EmergencyIconKey;
  categoryKey: string;
  /** The server's tag keys (the filters). */
  tags: string[];
  showOnHome: boolean;
  /** The Home shortcut's text. */
  homeLabel: string;
  critical: boolean;
}

export interface EmergencyCategory {
  key: string;
  name: string;
  critical: boolean;
  contacts: EmergencyContact[];
}

/** A filter chip: the server's tag key and its Arabic name. "All" is the screen's own chip. */
export interface EmergencyFilter {
  key: string;
  label: string;
}

export interface EmergencyDirectory {
  categories: EmergencyCategory[];
  filters: EmergencyFilter[];
}

const blank = (s: string | null | undefined) => !s || s.trim() === "";

/**
 * The server's answer (or the bundled copy) as the screens use it: numbers without a number and
 * sections left empty are dropped, unknown icons become a phone, a blank Home label becomes the name.
 */
export function toDirectory(dto: EmergencyDirectoryDto): EmergencyDirectory {
  const categories: EmergencyCategory[] = [];
  for (const c of dto.categories ?? []) {
    const critical = c.key === CRITICAL;
    const contacts = (c.numbers ?? [])
      .filter((n) => !blank(n.number))
      .map((n): EmergencyContact => ({
        id: String(n.id),
        name: n.name,
        number: n.number,
        alternative: blank(n.alternative_number) ? null : n.alternative_number,
        icon: iconKey(n.icon),
        categoryKey: c.key,
        tags: n.tags ?? [],
        showOnHome: n.show_on_home === true,
        homeLabel: blank(n.home_label) ? n.name : (n.home_label as string),
        critical,
      }));
    if (contacts.length) categories.push({ key: c.key, name: c.name, critical, contacts });
  }
  return { categories, filters: (dto.filters ?? []).map((f) => ({ key: f.key, label: f.name })) };
}

export const isEmpty = (dir: EmergencyDirectory) => dir.categories.length === 0;

/** The numbers marked for Home, in directory order. */
export const homeShortcuts = (dir: EmergencyDirectory) =>
  dir.categories.flatMap((c) => c.contacts).filter((c) => c.showOnHome);

const digitsOf = (s: string) => s.replace(/\D/g, "");

/**
 * The sections with only the numbers that carry `filterKey` (null = every number) and match `query`:
 * part of the name, Arabic spelling differences ignored, or part of either number, in Western or
 * Arabic digits. Numbers whose id is in `exclude` are left out (shown elsewhere on the screen).
 * Empty sections are dropped.
 */
export function categoriesFor(
  dir: EmergencyDirectory,
  filterKey: string | null,
  query = "",
  exclude: ReadonlySet<string> = new Set(),
): EmergencyCategory[] {
  const text = foldArabic(query);
  const digits = digitsOf(text);
  const matches = (c: EmergencyContact) =>
    foldArabic(c.name).includes(text) ||
    (digits !== "" && [c.number, c.alternative].some((n) => n != null && digitsOf(n).includes(digits)));
  return dir.categories
    .map((cat) => ({
      ...cat,
      contacts: cat.contacts.filter(
        (c) => !exclude.has(c.id) && (filterKey == null || c.tags.includes(filterKey)) && (text === "" || matches(c)),
      ),
    }))
    .filter((cat) => cat.contacts.length > 0);
}

const FOLD: Record<string, string> = { أ: "ا", إ: "ا", آ: "ا", ٱ: "ا", ة: "ه", ى: "ي" };

/**
 * Search text without the spelling differences people type: alef forms, taa marbuta / haa, alef
 * maqsura / yaa, diacritics and tatweel; Arabic-Indic and Persian digits as Western digits;
 * trimmed and lowercased, with single spaces.
 */
export function foldArabic(value: string): string {
  let out = "";
  for (const ch of value.trim().toLowerCase()) {
    const code = ch.charCodeAt(0);
    if (FOLD[ch]) out += FOLD[ch];
    else if (code >= 0x0660 && code <= 0x0669) out += String(code - 0x0660);
    else if (code >= 0x06f0 && code <= 0x06f9) out += String(code - 0x06f0);
    else if (ch === "ـ" || (code >= 0x064b && code <= 0x0652)) continue;
    else out += ch;
  }
  return out.replace(/\s+/g, " ");
}
