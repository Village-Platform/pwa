import { arabicNumber } from "../../lib/format";
import { S } from "../../lib/strings";
import type { AreaUnit, DealType, WantedDeal, WantedInput, WantedStatus } from "../../api/types";
import { parseNumber } from "./listingDraft";

// طلبات الشراء والإيجار and نبهني: wording and the form's rules (the paths are in lib/market.ts) (Android WantedHubScreen, WantedFormScreen).

/** «إعلان جديد يناسبك ←», «إعلانين جداد…», «٣ إعلانات جديدة…»; empty for none. */
export function newMatchesText(count: number) {
  if (count <= 0) return "";
  if (count === 1) return S.alerts.newOne;
  if (count === 2) return S.alerts.newTwo;
  return S.alerts.newMany(arabicNumber(count));
}

/** Gold while waiting for review, green when shown, red when refused, grey when over. */
export const WANTED_STATUS_CLASSES: Record<WantedStatus, string> = {
  active: "text-ok bg-ok/10 border-ok/35",
  pending: "text-goldInk bg-goldInk/10 border-goldInk/35",
  rejected: "text-bad bg-bad/10 border-bad/35",
  closed: "text-muted bg-muted/10 border-muted/35",
  expired: "text-muted bg-muted/10 border-muted/35",
};

/**
 * «نبهني» from the market: what the user is looking at now, as POST /me/saved_searches wants it. The
 * category is the section or one sub-type; the deal and the search words ride in the filters.
 */
export function marketSearch({
  categoryId,
  dealType,
  q,
}: {
  categoryId: number;
  dealType?: DealType | null;
  q?: string | null;
}) {
  const filters: Record<string, string> = {};
  if (dealType) filters.deal_type = dealType;
  if (q?.trim()) filters.q = q.trim();
  return { categoryId, filters };
}

export const TITLE_MIN = 5;
export const TITLE_MAX = 80;
export const DETAILS_MAX = 1000;
/** The furnishing choices for a flat or a house (Android FURNISHING). */
export const FURNISHING = ["empty", "furnished", "super_lux", "semi_finished"] as const;
export const ROOMS = [1, 2, 3, 4, 5] as const;

export interface WantedDraft {
  categoryId: number | null;
  /** The picked sub-type's key (flat, house, farm_land…): rooms and furnishing are for homes only. */
  subTypeKey: string | null;
  dealType: WantedDeal;
  title: string;
  details: string;
  budget: string;
  areaMin: string;
  areaMax: string;
  areaUnit: AreaUnit;
  rooms: number | null;
  furnishing: string | null;
}

export const EMPTY_WANTED: WantedDraft = {
  categoryId: null,
  subTypeKey: null,
  dealType: "rent",
  title: "",
  details: "",
  budget: "",
  areaMin: "",
  areaMax: "",
  areaUnit: "m2",
  rooms: null,
  furnishing: null,
};

export const isHome = (d: Pick<WantedDraft, "subTypeKey">) => d.subTypeKey === "flat" || d.subTypeKey === "house";

/** A type is picked and the title is 5 to 80 characters (the server's rule). */
export const wantedComplete = (d: WantedDraft) => {
  const n = d.title.trim().length;
  return d.categoryId != null && n >= TITLE_MIN && n <= TITLE_MAX;
};

/** The draft as POST /wanted_requests takes it; unreadable numbers are left out. */
export function wantedInput(d: WantedDraft): WantedInput {
  const attributes: Record<string, string> = {};
  if (isHome(d)) {
    if (d.rooms != null) attributes.rooms = String(d.rooms);
    if (d.furnishing) attributes.furnishing = d.furnishing;
  }
  const budget = parseNumber(d.budget);
  return {
    categoryId: d.categoryId as number,
    dealType: d.dealType,
    title: d.title,
    details: d.details,
    budgetMax: budget != null ? Math.round(budget) : null,
    areaMin: parseNumber(d.areaMin),
    areaMax: parseNumber(d.areaMax),
    areaUnit: d.areaUnit,
    attributes,
  };
}
