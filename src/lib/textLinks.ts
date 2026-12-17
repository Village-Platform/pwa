// Web links and Egyptian mobile numbers in text people wrote (Android ui/components/LinkifiedText.kt).

/** A tappable part of user text: `start` until `end` (exclusive) opens `target` (`https://…` or `tel:…`). */
export interface TextLink {
  start: number;
  end: number;
  target: string;
}

// http(s):// or www., up to whitespace or a quote / angle bracket / guillemet.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"'«»]+/gi;

// Egyptian mobiles (010 / 011 / 012 / 015 + 8 digits), local or with +20 / 0020 / 20, with spaces or
// dashes between digits. Not inside a longer run of digits. Runs on text whose digits are Western.
const MOBILE_RE = /(?<![\d+])(?:(?:\+|00)20[\s-]?0?|20|0)1[0125](?:[\s-]?\d){8}(?!\d)/g;

// Left off the end of a link: sentence punctuation (Latin and Arabic) and closing brackets.
const TRAILING = ".,!?;:)]}…،؛؟";

/**
 * Web links and Egyptian mobile numbers in `text`, in order and never overlapping (a number inside a
 * link belongs to the link). Arabic-Indic digits are read as Western digits.
 */
export function findTextLinks(text: string): TextLink[] {
  const urls: TextLink[] = [];
  for (const m of text.matchAll(URL_RE)) {
    let span = m[0];
    while (span && TRAILING.includes(span[span.length - 1])) span = span.slice(0, -1);
    if (span.length <= "www.".length) continue;
    const target = /^www\./i.test(span) ? `https://${span}` : span;
    urls.push({ start: m.index, end: m.index + span.length, target });
  }

  // One char per digit either way, so indexes in the Western copy match the original text.
  const western = text.replace(/[٠-٩۰-۹]/g, (ch) => {
    const c = ch.charCodeAt(0);
    return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660);
  });
  const phones: TextLink[] = [];
  for (const m of western.matchAll(MOBILE_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    if (urls.some((u) => start < u.end && end > u.start)) continue;
    phones.push({ start, end, target: `tel:${dialable(m[0])}` });
  }

  return [...urls, ...phones].sort((a, b) => a.start - b.start);
}

/** 01xxxxxxxxx stays local; a number written with the country code dials as +201xxxxxxxxx. */
function dialable(match: string): string {
  const digits = match.replace(/\D/g, "");
  let national: string;
  if (digits.startsWith("0020")) national = digits.slice(4);
  else if (digits.startsWith("20")) national = digits.slice(2);
  else return digits;
  return "+20" + national.replace(/^0/, "");
}
