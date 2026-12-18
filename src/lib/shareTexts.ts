import { S } from "./strings";

// What the app puts in the share sheet (Android ui/components/ShareTexts.kt). Every text ends with the
// app's signature, «من تطبيق أجهور الكبرى» and a link, so a shared post or place brings people to the app.
// Web deviation: the link is the item's own page in the PWA, not the Play Store (iPhone users can't use it).

const POST_EXCERPT = 300;

/** The full web address of an in-app path such as `news/5` (works under any BASE_URL). */
export const deepLink = (path: string) =>
  new URL(path.replace(/^\//, ""), location.origin + import.meta.env.BASE_URL).href;

/** «من تطبيق أجهور الكبرى» and the link, for the end of every shared text. */
export const shareSignature = (url: string) => `${S.shareSignature}\n${url}`;

export const withSignature = (text: string, signature: string) => text.trimEnd() + "\n\n" + signature;

/** The title (when there is one), then the text, cut at a word after about `maxBody` characters. */
export function articleShareText(title: string, body: string, signature: string, maxBody = POST_EXCERPT): string {
  const text = body.trim();
  let excerpt = text;
  if (text.length > maxBody) {
    const space = text.lastIndexOf(" ", maxBody);
    const cut = space > maxBody / 2 ? space : maxBody;
    excerpt = text.slice(0, cut).trimEnd() + "…";
  }
  const parts = [title.trim(), excerpt].filter(Boolean);
  return withSignature(parts.join("\n\n"), signature);
}

export interface FirmShare {
  name: string;
  category?: string | null;
  address?: string | null;
  phone?: string | null;
  /** A maps link for the firm's location, if it has one. */
  mapsLink?: string | null;
}

/** Name, category, address, phone and a maps link, one per line; missing parts left out. */
export function firmShareText(f: FirmShare, signature: string): string {
  const lines = [f.name, f.category, f.address, f.phone, f.mapsLink].map((x) => x?.trim()).filter(Boolean);
  return withSignature(lines.join("\n"), signature);
}
