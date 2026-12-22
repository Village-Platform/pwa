import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import FirmCard from "@/components/FirmCard.jsx";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { S } from "@/lib/strings";
import { setFood } from "../features/food/fixtures";

const FIRM = {
  id: 4,
  name: "مخبز الأمل",
  phone: "01011112222",
  whatsapp: "01033334444",
  address: "شارع الجامع",
  working_hours: null,
  latitude: 30.3,
  longitude: 31.2,
  category: { id: 5, name: "مخابز", icon_url: null },
};

const show = (firm, onClick = vi.fn()) =>
  render(
    <MemoryRouter>
      <FirmCard firm={firm} onClick={onClick} />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  act(() => __setAppConfigForTest(null));
});

describe("FirmCard", () => {
  it("opens the firm from the card, not from its actions", () => {
    const open = vi.fn();
    show(FIRM, open);
    fireEvent.click(screen.getByRole("link", { name: S.call }));
    fireEvent.click(screen.getByRole("button", { name: S.favoriteAdd }));
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: FIRM.name }));
    expect(open).toHaveBeenCalledOnce();
  });

  it("shows name, category pill and address with call and WhatsApp", () => {
    show(FIRM);
    expect(screen.getByRole("heading", { name: FIRM.name })).toBeInTheDocument();
    expect(screen.getByText("مخابز")).toBeInTheDocument();
    expect(screen.getByText("شارع الجامع")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: S.call })).toHaveAttribute("href", "tel:01011112222");
    expect(screen.getByRole("link", { name: S.whatsapp })).toHaveAttribute("href", "https://wa.me/201033334444");
    expect(screen.queryByRole("link", { name: S.openMap })).not.toBeInTheDocument();
  });

  it("prefers the working hours to the address", () => {
    show({ ...FIRM, working_hours: "٩ الصبح – ١١ بالليل" });
    expect(screen.getByText("٩ الصبح – ١١ بالليل")).toBeInTheDocument();
    expect(screen.queryByText("شارع الجامع")).not.toBeInTheDocument();
  });

  it("falls back to the map without a number", () => {
    show({ ...FIRM, phone: null, whatsapp: null });
    expect(screen.queryByRole("link", { name: S.call })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: S.openMap })).toHaveAttribute(
      "href",
      "https://www.google.com/maps/search/?api=1&query=30.3,31.2",
    );
  });

  it("has no actions without a number or a location", () => {
    show({ ...FIRM, phone: null, whatsapp: null, latitude: null, longitude: null });
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("shows the first photo with the photo count, or the mark", () => {
    const { unmount } = show({
      ...FIRM,
      attachments: [
        { id: 1, url: "/rails/one.jpg" },
        { id: 2, url: "/rails/two.jpg" },
      ],
    });
    const imgs = [...document.querySelectorAll("img")].map((i) => i.getAttribute("src"));
    expect(imgs.some((s) => s?.endsWith("/rails/one.jpg"))).toBe(true);
    expect(imgs.some((s) => s?.endsWith("/rails/two.jpg"))).toBe(false);
    expect(document.querySelector('img[src$="/rails/one.jpg"]')).toHaveClass("object-cover");
    expect(screen.getByRole("img", { name: S.photosCount(2) })).toBeInTheDocument();
    unmount();
    show(FIRM);
    expect(document.querySelector('img[src*="mark_green"]')).not.toBeNull();
    expect(screen.queryByRole("img", { name: S.photosCount(1) })).not.toBeInTheDocument();
  });
});

describe("FirmCard hours and ads", () => {
  it("shows the status line in place of the free-text hours", () => {
    show({ ...FIRM, working_hours: "من ٩", status_text: "مقفول · بيفتح ٩ ص", is_open_now: false });
    expect(screen.getByText("مقفول · بيفتح ٩ ص")).toHaveClass("text-bad");
    expect(screen.queryByText("من ٩")).not.toBeInTheDocument();
    expect(screen.queryByText(FIRM.address)).not.toBeInTheDocument();
  });

  it("frames an ad in gold with the «إعلان» label", () => {
    const { container } = show({ ...FIRM, advertised: true });
    expect(screen.getByText(S.adTag)).toHaveClass("text-onGold");
    expect(container.firstElementChild.getAttribute("style")).toContain("border-box");
  });
});

describe("FirmCard food delivery (#36)", () => {
  const DELIVERS = { ...FIRM, food_restaurant_slug: "pizza-hawa" };

  it("labels a firm that delivers «توصيل»", () => {
    setFood();
    show(DELIVERS);
    expect(screen.getByText(S.firmDelivers)).toHaveClass("text-brand");
  });

  it("shows no label when the food config is unknown or browsing is off", () => {
    show(DELIVERS);
    expect(screen.queryByText(S.firmDelivers)).not.toBeInTheDocument();
    setFood({ browsing: false });
    expect(screen.queryByText(S.firmDelivers)).not.toBeInTheDocument();
  });

  it.each([
    ["a null slug", { ...FIRM, food_restaurant_slug: null }],
    ["no slug key", FIRM],
  ])("shows no label on a firm without a restaurant (%s)", (_, firm) => {
    setFood({ ordering: true });
    show(firm);
    expect(screen.queryByText(S.firmDelivers)).not.toBeInTheDocument();
  });
});
