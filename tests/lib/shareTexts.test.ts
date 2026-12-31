import { describe, expect, it } from "vitest";
import { API_BASE } from "@/api/client";
import { articleShareText, firmShareText, shareSignature, shareUrl, withSignature } from "@/lib/shareTexts";

// Ported from Android ShareTextsTest.kt.
const signature = "من تطبيق أجهور الكبرى\nhttps://example.test/news/1";

describe("share texts", () => {
  it("builds the signature from the item's link", () => {
    expect(shareSignature("https://x.test/firms/3")).toBe("من تطبيق أجهور الكبرى\nhttps://x.test/firms/3");
  });

  it("makes share links on the API's server", () => {
    const server = new URL(API_BASE).origin;
    expect(shareUrl("news/5")).toBe(`${server}/s/news/5`);
    expect(shareUrl("firms/2")).toBe(`${server}/s/firms/2`);
    expect(shareUrl("market/7")).toBe(`${server}/s/market/7`);
  });

  it("puts the signature after a blank line", () => {
    expect(withSignature("نص  \n", signature)).toBe(`نص\n\n${signature}`);
  });

  it("shares a short post whole", () => {
    const text = articleShareText("", "خبر قصير", signature);
    expect(text).toBe(`خبر قصير\n\n${signature}`);
    expect(text).not.toContain("…");
  });

  it("leads a titled post with the title", () => {
    expect(articleShareText("العنوان", "النص", signature)).toBe(`العنوان\n\nالنص\n\n${signature}`);
  });

  it("cuts a long post at a word", () => {
    const body = Array.from({ length: 100 }, (_, i) => `كلمة${i + 1}`).join(" ");
    const excerpt = articleShareText("", body, signature).split("\n\n")[0];
    expect(excerpt.endsWith("…")).toBe(true);
    expect(excerpt.length).toBeLessThanOrEqual(301);
    expect(body.startsWith(excerpt.slice(0, -1))).toBe(true);
    expect(body[excerpt.length - 1]).toBe(" ");
  });

  it("cuts at the limit when there is no space late enough", () => {
    const body = "a".repeat(400);
    expect(articleShareText("", body, signature).split("\n\n")[0]).toBe("a".repeat(300) + "…");
  });

  it("leaves missing firm parts out", () => {
    const text = firmShareText(
      { name: "صيدلية الشفاء", category: "صيدليات", address: " ", phone: "01012345678" },
      signature,
    );
    expect(text).toBe(`صيدلية الشفاء\nصيدليات\n01012345678\n\n${signature}`);
  });
});
