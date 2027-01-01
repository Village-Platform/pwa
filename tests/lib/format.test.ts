import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  arabicDigits,
  arabicNumber,
  firstName,
  fullName,
  phoneDigits,
  clockTime,
  displayTitle,
  egp,
  formatDate,
  kindLabel,
  kindTone,
  notificationAction,
  notificationIcon,
  normalizeDigits,
  parseCoordinates,
  relativeTime,
  validCoordinates,
  validPhone,
  unreadBadge,
  whatsappUrl,
} from "@/lib/format";
import type { AppNotification } from "@/api/types";
import { S } from "@/lib/strings";

describe("relativeTime", () => {
  const NOW = new Date("2026-11-27T12:00:00Z");
  const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
  const MIN = 60_000;
  const H = 60 * MIN;
  const D = 24 * H;

  beforeEach(() => vi.useFakeTimers().setSystemTime(NOW));
  afterEach(() => vi.useRealTimers());

  it.each([
    [10_000, "دلوقتي"],
    [MIN, "من دقيقة"],
    [2 * MIN, "من دقيقتين"],
    [5 * MIN, "من 5 دقايق"],
    [15 * MIN, "من 15 دقيقة"],
    [H, "من ساعة"],
    [2 * H, "من ساعتين"],
    [5 * H, "من 5 ساعات"],
    [12 * H, "من 12 ساعة"],
    [D, "من يوم"],
    [2 * D, "من يومين"],
    [4 * D, "من 4 أيام"],
    [8 * D, "من أسبوع"],
    [21 * D, "من 3 أسابيع"],
  ])("%i ms ago", (ms, text) => expect(relativeTime(ago(ms))).toBe(text));

  it("falls back to the date after a month, and for the future or junk", () => {
    expect(relativeTime(ago(40 * D))).toBe("2026/10/18");
    expect(relativeTime(new Date(NOW.getTime() + H).toISOString())).toBe("2026/11/27");
    expect(relativeTime(null)).toBe("");
  });
});

describe("format helpers", () => {
  it("formats dates with Latin digits", () => expect(formatDate("2026-03-05T10:00:00")).toBe("2026/03/05"));
  it("formats piasters as pounds", () => {
    expect(egp(24900)).toBe("249 ج.م");
    expect(egp(24950)).toBe("249.50 ج.م");
  });
  it("makes wa.me links from local numbers", () =>
    expect(whatsappUrl("01012345678")).toBe("https://wa.me/201012345678"));
  it("validates Egyptian mobile numbers", () => {
    expect(validPhone("01012345678")).toBe(true);
    expect(validPhone("1012345678")).toBe(false);
  });
});

describe("post kinds", () => {
  it("labels deaths as وفاة and everything else as news", () => {
    expect(kindLabel("deaths")).toBe(S.kind.deaths);
    for (const k of ["news", "article", "announcement", ""]) expect(kindLabel(k)).toBe(S.kind.news);
  });
  it("tones deaths gray and everything else green", () => {
    expect(kindTone("deaths")).toBe("gray");
    for (const k of ["news", "article", "announcement"]) expect(kindTone(k)).toBe("green");
  });
});

describe("arabicNumber / arabicDigits (Android Common.kt)", () => {
  it("writes numbers in Arabic-Indic digits with the Arabic thousands separator", () => {
    expect(arabicNumber(0)).toBe("٠");
    expect(arabicNumber(42)).toBe("٤٢");
    expect(arabicNumber(1234567)).toBe("١٬٢٣٤٬٥٦٧");
  });

  it("swaps only the digits in a text", () => {
    expect(arabicDigits("من 5 دقايق")).toBe("من ٥ دقايق");
    expect(arabicDigits("2026/01/05")).toBe("٢٠٢٦/٠١/٠٥");
    expect(arabicDigits("دلوقتي")).toBe("دلوقتي");
  });

  it("caps the unread badge at «٩+»", () => {
    expect(unreadBadge(3)).toBe("٣");
    expect(unreadBadge(9)).toBe("٩");
    expect(unreadBadge(10)).toBe("٩+");
    expect(unreadBadge(120)).toBe("٩+");
  });
});

describe("Arabic digits and coordinates", () => {
  it("turns Arabic-Indic and Eastern Arabic-Indic digits into 0-9", () => {
    expect(normalizeDigits("٠١٠١٢٣٤٥٦٧٨")).toBe("01012345678");
    expect(normalizeDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
    expect(normalizeDigits("٣٠٫٥")).toBe("30.5");
    expect(normalizeDigits("abc 12")).toBe("abc 12");
  });

  it("accepts a phone typed with Arabic digits", () => {
    expect(validPhone("٠١٠١٢٣٤٥٦٧٨")).toBe(true);
  });

  it("checks coordinate ranges like the server", () => {
    expect(validCoordinates("", "")).toBe(true);
    expect(validCoordinates("30.28", "31.33")).toBe(true);
    expect(validCoordinates("٣٠٫٢٨", "٣١٫٣٣")).toBe(true);
    expect(validCoordinates("200", "31")).toBe(false);
    expect(validCoordinates("30", "181")).toBe(false);
    expect(validCoordinates("30", "")).toBe(false);
    expect(validCoordinates("abc", "31")).toBe(false);
  });

  it("parses pasted coordinates, even with Arabic digits or a stray %", () => {
    expect(parseCoordinates("https://maps.google.com/?q=30.36,31.21")).toEqual({ lat: 30.36, lng: 31.21 });
    expect(parseCoordinates("٣٠٫٣٦, ٣١٫٢١")).toEqual({ lat: 30.36, lng: 31.21 });
    expect(() => parseCoordinates("100% 30.36,31.21")).not.toThrow();
    expect(parseCoordinates("100% 30.36,31.21")).toEqual({ lat: 30.36, lng: 31.21 });
  });
});

describe("notificationAction", () => {
  const n = (data: AppNotification["data"], kind = ""): AppNotification => ({
    id: 1,
    kind,
    title: "",
    body: "",
    read: false,
    read_at: null,
    created_at: "",
    data,
  });

  it("opens the supporter's status page", () => {
    const row = n({ screen: "none", type: "supporter_status" }, "supporter_approved");
    expect(notificationAction(row)).toBe("/support/status");
    expect(notificationIcon(row.kind)).toBe("volunteerActivism");
  });

  it("routes known screens", () => {
    expect(notificationAction(n({ screen: "firm", id: "12" }))).toBe("/firms/12");
    expect(notificationAction(n({ screen: "article", id: "5" }))).toBe("/news/5");
    expect(notificationAction(n({ screen: "category", id: "3" }))).toBe("/explore?category=3");
  });

  it("opens a food order's screen, or the inbox when ordering is off or there is no token", () => {
    const push = n({ screen: "food_order", id: "trk/1" }, "food_order_status");
    expect(notificationAction(push, { foodOrderingOn: true })).toBe("/food/orders/trk%2F1");
    expect(notificationAction(push, { foodOrderingOn: null })).toBe("/food/orders/trk%2F1");
    expect(notificationAction(push, { foodOrderingOn: false })).toBe("/notifications");
    expect(notificationAction(n({ screen: "food_order" }), { foodOrderingOn: true })).toBe("/notifications");
  });

  it("opens the inbox for a screen it does not know", () => {
    expect(notificationAction(n({ screen: "something_new", id: "1" }))).toBe("/notifications");
    expect(notificationAction(n({ screen: "toString" }))).toBe("/notifications");
  });

  it("opens the inbox for the removed subscription screen and payment kinds", () => {
    expect(notificationAction(n({ screen: "subscription" }))).toBe("/notifications");
    expect(notificationAction(n(undefined, "subscription_expiring"))).toBe("/notifications");
    expect(notificationAction(n(undefined, "renewal_reminder"))).toBe("/notifications");
    expect(notificationAction(n(undefined, "payment_approved"))).toBe("/notifications");
  });

  it("guesses from the kind when there is no screen", () => {
    expect(notificationAction(n(undefined, "firm_approved"))).toBe("/my-firms");
    expect(notificationAction(n({ screen: "none" }, "new_article"))).toBe("/news");
    expect(notificationAction(n(undefined, "announcement"))).toBe("/notifications");
  });

  it("routes listing notifications", () => {
    expect(notificationAction(n({ screen: "my_listing", id: "7" }, "listing_approved"))).toBe("/market/7");
    expect(notificationAction(n({ screen: "my_listing", id: "7" }, "listing_rejected"))).toBe("/my-listings");
    expect(notificationAction(n({ screen: "my_listing" }, "listing_approved"))).toBe("/my-listings");
    expect(notificationAction(n(undefined, "listing_expiring"))).toBe("/my-listings");
    expect(notificationIcon("listing_approved")).toBe("shoppingBag");
  });

  it("routes real estate notifications like Android (wanted requests, saved searches)", () => {
    expect(notificationAction(n({ screen: "my_wanted_request", id: "198" }, "wanted_request_approved"))).toBe(
      "/market/wanted?mine=1",
    );
    expect(notificationAction(n({ screen: "saved_search", id: "90" }, "saved_search_match"))).toBe("/market/alerts/90");
    expect(notificationAction(n({ screen: "saved_search" }, "saved_search_matches"))).toBe("/market/wanted?tab=alerts");
    // Before the server sends a screen: the kind decides (wanted_request_* must not fall into "listing").
    expect(notificationAction(n(undefined, "wanted_request_rejected"))).toBe("/market/wanted?mine=1");
    expect(notificationAction(n(undefined, "saved_search_match"))).toBe("/market/wanted?tab=alerts");
    expect(notificationIcon("wanted_request_approved")).toBe("campaign");
    expect(notificationIcon("saved_search_match")).toBe("bell");
  });
});

describe("displayTitle", () => {
  it("keeps a title the author wrote", () => expect(displayTitle("افتتاح المدرسة", "نص الخبر")).toBe("افتتاح المدرسة"));
  it("leads with the text when the title is blank", () => {
    expect(displayTitle("", "اجتماع بكرة")).toBe("اجتماع بكرة");
    expect(displayTitle("   ", "اجتماع بكرة")).toBe("اجتماع بكرة");
    expect(displayTitle(null, null)).toBe("");
  });
  it("collapses whitespace", () => expect(displayTitle("", "  سطر\n\nتاني\t هنا ")).toBe("سطر تاني هنا"));
  it("cuts long text at 60 characters with «…»", () => {
    const out = displayTitle("", "أ".repeat(59) + " " + "ب".repeat(10));
    expect(out).toBe("أ".repeat(59) + "…");
    expect(displayTitle("", "ب".repeat(80), 10)).toBe("ب".repeat(10) + "…");
    expect(displayTitle("", "ب".repeat(60))).toBe("ب".repeat(60));
  });
});

describe("clockTime", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 18, 20, 0) }));
  afterEach(() => vi.useRealTimers());

  it("shows the time of day today, with the day before it otherwise", () => {
    expect(clockTime(new Date(2026, 11, 18, 15, 5).toISOString())).toBe("3:05 م");
    expect(clockTime(new Date(2026, 11, 18, 0, 30).toISOString())).toBe("12:30 ص");
    expect(clockTime(new Date(2026, 11, 17, 11, 59).toISOString())).toBe("17 ديسمبر 11:59 ص");
    expect(clockTime(null)).toBe("");
    expect(clockTime("nope")).toBe("");
  });
});

describe("firstName", () => {
  it("takes the first word, or two for a compound name, as Android", () => {
    expect(firstName("  علي   حسن ")).toBe("علي");
    expect(firstName("عبد الله محمد")).toBe("عبد الله");
    expect(firstName("أبو أحمد")).toBe("أبو أحمد");
    expect(firstName("عبد")).toBe("عبد");
    expect(firstName("  ")).toBeNull();
    expect(firstName(null)).toBeNull();
  });
});

describe("sign-up fields (Android AuthViewModel)", () => {
  it("keeps a phone to 11 plain digits", () => {
    expect(phoneDigits("٠١٠ ١٢٣-٤٥٦٧٨٩٩")).toBe("01012345678");
  });

  it("joins the first and last name, trimmed, without a trailing space when the last is empty", () => {
    expect(fullName("  أحمد ", " محمد ")).toBe("أحمد محمد");
    expect(fullName("أحمد", "  ")).toBe("أحمد");
  });
});
