import { describe, expect, it } from "vitest";
import { findTextLinks } from "@/lib/textLinks";

// Ported from Android TextLinksTest.kt.
const targets = (text: string) => findTextLinks(text).map((l) => l.target);
const spans = (text: string) => findTextLinks(text).map((l) => text.slice(l.start, l.end));

describe("findTextLinks", () => {
  it("finds web links", () => {
    expect(targets("شوف https://a.com/x هنا")).toEqual(["https://a.com/x"]);
    expect(targets("http://a.com")).toEqual(["http://a.com"]);
    expect(targets("HTTPS://A.com")).toEqual(["HTTPS://A.com"]);
  });

  it("gives www links https", () => {
    expect(targets("www.a.com/page")).toEqual(["https://www.a.com/page"]);
    expect(targets("www.")).toEqual([]);
  });

  it("keeps trailing punctuation out of the link", () => {
    expect(spans("زوروا www.a.com.")).toEqual(["www.a.com"]);
    expect(spans("زوروا www.a.com، وشكرا")).toEqual(["www.a.com"]);
    expect(spans("(https://a.com)")).toEqual(["https://a.com"]);
    expect(spans("https://a.com/x؟")).toEqual(["https://a.com/x"]);
  });

  it("finds local mobile numbers", () => {
    expect(targets("كلمني على 01012345678 بعد العصر")).toEqual(["tel:01012345678"]);
    expect(targets("0151 234 5678")).toEqual(["tel:01512345678"]);
    expect(targets("011-1234-5678")).toEqual(["tel:01112345678"]);
  });

  it("finds international mobile numbers", () => {
    expect(targets("+20 101 234 5678")).toEqual(["tel:+201012345678"]);
    expect(targets("00201012345678")).toEqual(["tel:+201012345678"]);
  });

  it("dials Arabic-Indic digits as Western digits, keeping the original span", () => {
    const text = "رقمي ٠١٢٢٣٤٥٦٧٨٩";
    expect(targets(text)).toEqual(["tel:01223456789"]);
    expect(spans(text)).toEqual(["٠١٢٢٣٤٥٦٧٨٩"]);
  });

  it("treats a number inside a link as part of the link", () => {
    const text = "https://a.com/?p=01012345678";
    expect(spans(text)).toEqual([text]);
  });

  it("ignores numbers that are not mobiles", () => {
    expect(targets("12345678901234")).toEqual([]);
    expect(targets("0133222979")).toEqual([]);
    expect(targets("السعر 1500 جنيه")).toEqual([]);
    expect(targets("010123456789")).toEqual([]);
  });

  it("returns links in text order", () => {
    expect(targets("01012345678 أو www.a.com")).toEqual(["tel:01012345678", "https://www.a.com"]);
  });
});
