import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { FirmRow } from "@/components/ui.jsx";
import FirmTile from "@/components/FirmTile.jsx";
import { firmCover } from "@/lib/format";

const base = { id: 1, name: "صيدلية", category: { id: 2, name: "صيدليات", icon_url: "/categories/2/icon" } };
const photo = { id: 9, url: "/rails/active_storage/blobs/x/a.jpg", content_type: "image/jpeg" };

describe("firmCover (Android FirmDto.coverUrl)", () => {
  it("prefers cover_url, then the first photo, else null", () => {
    expect(firmCover({ ...base, cover_url: "/c.jpg", attachments: [photo] })).toBe("/c.jpg");
    expect(firmCover({ ...base, attachments: [photo] })).toBe(photo.url);
    expect(firmCover(base)).toBeNull();
  });
});

describe.each([
  ["FirmRow", (firm) => <FirmRow firm={firm} onClick={() => {}} />],
  ["FirmTile", (firm) => <FirmTile firm={firm} onClick={() => {}} />],
])("%s", (_, ui) => {
  const imgs = (firm) =>
    [...render(<MemoryRouter>{ui(firm)}</MemoryRouter>).container.querySelectorAll("img")].map((i) =>
      i.getAttribute("src"),
    );

  it("shows the firm's photo, never the category icon", () => {
    const srcs = imgs({ ...base, attachments: [photo] });
    expect(srcs.some((s) => s.endsWith("a.jpg"))).toBe(true);
    expect(srcs.some((s) => s.includes("/categories/"))).toBe(false);
  });

  it("shows the app mark without a photo (Android PhotoOrMark)", () => {
    const srcs = imgs(base);
    expect(srcs.some((s) => s.includes("brand/mark_"))).toBe(true);
    expect(srcs.some((s) => s.includes("/categories/"))).toBe(false);
  });
});
