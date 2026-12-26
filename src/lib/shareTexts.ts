import { API_BASE } from "../api/client";
import { S } from "./strings";

// What the app puts in the share sheet (Android ui/components/ShareTexts.kt). Every text ends with the
// app's signature, «من تطبيق أجهور الكبرى» and a link, so a shared post or place brings people to the app.
// WhatsApp previews the first link in a message, so no other link may come before the item's own.

const POST_EXCERPT = 300;

/**
 * The link to share for `news/5`, `firms/5` or `market/5`. The API's server answers it: the item in the
 * Android app, or a page with it and a button to this app. (This app's own addresses get no preview in
 * WhatsApp: GitHub Pages answers them with 404.)
 */
export const shareUrl = (path: `${"news" | "firms" | "market"}/${number}`) => new URL(`/s/${path}`, API_BASE).href;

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
}

/** Name, category, address and phone, one per line; missing parts left out. The map is behind the link. */
export function firmShareText(f: FirmShare, signature: string): string {
  const lines = [f.name, f.category, f.address, f.phone].map((x) => x?.trim()).filter(Boolean);
  return withSignature(lines.join("\n"), signature);
}
