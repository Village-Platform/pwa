// Reading a home banner (GET home_banners): where a tap goes, its description, and whether its
// video may start by itself. Pure, so the rules are tested apart from the carousel
// (Android: bannerTarget in ui/home/HomeBanners.kt, bannerDescription/autoplayBannerVideo in BannerVideo.kt).

export type BannerTarget =
  | { kind: "web"; url: string }
  | { kind: "firm" | "article" | "listing" | "category"; id: number }
  | { kind: "food"; slug: string | null };

const SCREEN = /^(firm|article|listing|category):(\d+)$/;
const FOOD = /^food(?::([a-z0-9]+(?:-[a-z0-9]+)*))?$/;

/**
 * The server's formats (HomeBanner::DESTINATION): an http(s) link, or `firm:12`, `article:5`,
 * `listing:7`, `category:3`, `food` (the restaurants) or `food:<slug>` (one restaurant's menu).
 * Anything else, or nothing, leaves the banner untappable.
 */
export function bannerTarget(destination: string | null | undefined): BannerTarget | null {
  const value = (destination ?? "").trim();
  if (value.startsWith("https://") || value.startsWith("http://")) return { kind: "web", url: value };
  const food = FOOD.exec(value);
  if (food) return { kind: "food", slug: food[1] ?? null };
  const match = SCREEN.exec(value);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id)) return null;
  return { kind: match[1] as "firm" | "article" | "listing" | "category", id };
}

/**
 * The in-app path for a screen target; null for a web link, and for food while `foodOn` (the food tab
 * flag) is false: the banner still shows but isn't tappable.
 */
export function bannerPath(t: BannerTarget, foodOn: boolean): string | null {
  switch (t.kind) {
    case "firm":
      return `/firms/${t.id}`;
    case "article":
      return `/news/${t.id}`;
    case "category":
      return `/explore?category=${t.id}`;
    case "listing":
      return `/market/${t.id}`;
    case "food":
      if (!foodOn) return null;
      return t.slug ? `/food/restaurants/${t.slug}` : "/food";
    default:
      return null;
  }
}

/** Trimmed; blank = no description. */
export function bannerDescription(d: string | null | undefined): string | null {
  const value = (d ?? "").trim();
  return value || null;
}

/** The parts of the Network Information API the autoplay rule reads (Chromium only; Safari has none). */
export interface NetworkInfo {
  type?: string;
  saveData?: boolean;
}

function currentConnection(): NetworkInfo | undefined {
  return typeof navigator === "undefined"
    ? undefined
    : (navigator as Navigator & { connection?: NetworkInfo }).connection;
}

/** The user asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * True when a banner's video may start without being asked: only on Wi-Fi (or a cable) with Data
 * Saver off, and not when the user prefers reduced motion. An unknown network counts as mobile data,
 * as on Android: iOS has no Network Information API, so iPhones always get the play button.
 */
export function mayAutoplayVideo(
  videoUrl: string | null | undefined,
  net: NetworkInfo | null | undefined = currentConnection(),
  reducedMotion: boolean = prefersReducedMotion(),
): boolean {
  if (!videoUrl?.trim() || !net || reducedMotion) return false;
  return net.saveData !== true && (net.type === "wifi" || net.type === "ethernet");
}
