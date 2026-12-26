import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Listing from "@/features/market/Listing.jsx";
import ToastHost from "@/components/Toast.jsx";
import { engagement } from "@/lib/engagement";
import { session } from "@/lib/session";
import { shareUrl } from "@/lib/shareTexts";
import { S } from "@/lib/strings";
import { json, sent, testUser } from "../../helpers";

const DETAILS = {
  id: 7,
  title: "غسالة توشيبا",
  price: 4500,
  price_type: "negotiable",
  condition: "used",
  cover_thumb_url: null,
  category: { id: 2, name: "أجهزة", icon: "appliances" },
  location_note: "جنب المدرسة",
  created_at: new Date().toISOString(),
  is_favorite: false,
  description: "حالتها كويسة https://example.com/x",
  status: "active",
  expires_at: null,
  images: [
    { id: 1, position: 0, url: "/rails/active_storage/representations/a", thumb_url: "/t/a" },
    { id: 2, position: 1, url: "/rails/active_storage/representations/b", thumb_url: "/t/b" },
  ],
  mine: false,
  can: { update: false, destroy: false, favorite: true, report: true, review: false },
  seller: { id: 4, first_name: "محمود", verified: true, member_since: "2026-01-05", active_listings_count: 3 },
  contact: { phone: "01012345678", whatsapp_link: "https://wa.me/201012345678" },
};

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname}</p>;
}

/** Answers GET listings/7 with `details`; other calls go to `other`. */
function mockApi(details = DETAILS, other = async () => json(200, { data: {} })) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/listings/7") && (init?.method ?? "GET") === "GET") return json(200, { data: details });
    return other(url, init);
  });
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/market/7"]}>
      <Routes>
        <Route path="/market/:id" element={<Listing />} />
        <Route path="*" element={<Where />} />
      </Routes>
      <ToastHost />
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.restoreAllMocks();
  engagement.reset();
  session.signIn({ token: "t", user: testUser({ id: 1 }) });
});

describe("Listing", () => {
  it("shares the title, the price and the listing's own link", async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    mockApi();
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.share }));
    const { text } = share.mock.calls[0][0];
    expect(text).toMatch(/^غسالة توشيبا\n/);
    expect(text.endsWith(`${S.shareSignature}\n${shareUrl("market/7")}`)).toBe(true);
    delete navigator.share;
  });

  it("shows the details, the seller and the safety note", async () => {
    mockApi();
    open();
    expect(await screen.findByRole("heading", { name: "غسالة توشيبا" })).toBeInTheDocument();
    expect(screen.getByText("٤٬٥٠٠ ج")).toBeInTheDocument();
    expect(screen.getByText("4500 جنيه، قابل للتفاوض")).toBeInTheDocument();
    expect(screen.getByText(/جنب المدرسة/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "https://example.com/x" })).toHaveAttribute("target", "_blank");
    expect(screen.getByText("محمود")).toBeInTheDocument();
    expect(screen.getByText("عضو من يناير ٢٠٢٦ · ٣ إعلانات")).toBeInTheDocument();
    expect(screen.getByText(S.listingSafetyNote)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.listingPhoto("١", "٢") })).toBeInTheDocument();
  });

  it("opens the seller's profile from the seller card", async () => {
    mockApi();
    open();
    const card = await screen.findByRole("button", { name: /محمود/ });
    expect(card).toHaveTextContent(S.viewProfile);
    fireEvent.click(card);
    expect(screen.getByTestId("where")).toHaveTextContent("/users/4");
  });

  it("opens it for a guest too", async () => {
    session.clear();
    mockApi({ ...DETAILS, contact: null, can: { report: false } });
    open();
    fireEvent.click(await screen.findByRole("button", { name: /محمود/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/users/4");
  });

  it("shows no seller button when the listing has no seller", async () => {
    mockApi({ ...DETAILS, seller: null });
    open();
    await screen.findByRole("heading", { name: "غسالة توشيبا" });
    expect(screen.queryByText(S.viewProfile)).toBeNull();
    expect(screen.queryByRole("button", { name: /محمود/ })).toBeNull();
  });

  it("shows each gallery photo whole", async () => {
    mockApi();
    open();
    const slide = await screen.findByRole("button", { name: S.listingPhoto("١", "٢") });
    expect(slide.querySelector("img")).toHaveClass("object-contain");
    expect(slide.querySelector("img")).not.toHaveClass("object-cover");
  });

  it("opens and closes the photo viewer", async () => {
    mockApi();
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.listingPhoto("٢", "٢") }));
    expect(screen.getByRole("dialog", { name: S.viewPhoto })).toBeInTheDocument();
    expect(screen.getByText(S.imageCounter(2, 2))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("gives a signed-in user the seller's phone and WhatsApp with a greeting", async () => {
    mockApi();
    open();
    const call = await screen.findByRole("link", { name: S.call });
    expect(call).toHaveAttribute("href", "tel:01012345678");
    const wa = screen.getByRole("link", { name: S.whatsapp });
    expect(wa.getAttribute("href")).toBe(
      `https://wa.me/201012345678?text=${encodeURIComponent(S.listingWhatsappMessage("غسالة توشيبا"))}`,
    );
  });

  it("asks a guest to sign in before calling", async () => {
    session.clear();
    mockApi({ ...DETAILS, contact: null, can: { report: false } });
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.call }));
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
    expect(screen.getByText(S.listingLoginToContact)).toBeInTheDocument();
    expect(document.querySelector('a[href^="tel:"]')).toBeNull();
  });

  it("shows the report link to guests, who are asked to sign in", async () => {
    session.clear();
    mockApi({ ...DETAILS, contact: null, can: { report: false } });
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.listingReport }));
    expect(screen.getByTestId("where")).toHaveTextContent("/login");
  });

  it("saves at once and goes back when the server refuses", async () => {
    let answer;
    mockApi(DETAILS, () => new Promise((r) => (answer = r)));
    open();
    const heart = await screen.findByRole("button", { name: S.listingFavoriteAdd });
    fireEvent.click(heart);
    expect(screen.getByRole("button", { name: S.listingFavoriteRemove })).toHaveAttribute("aria-pressed", "true");
    await vi.waitFor(() => expect(answer).toBeTypeOf("function"));
    answer(json(429, { error: { code: "rate_limited", message: "استنى شوية" } }));
    expect(await screen.findByText("استنى شوية")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.listingFavoriteAdd })).toHaveAttribute("aria-pressed", "false");
  });

  it("reports with a reason and shows the server's refusal", async () => {
    const spy = mockApi(DETAILS, async () =>
      json(409, { error: { code: "already_reported", message: "بلّغت عن الإعلان ده قبل كده" } }),
    );
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.listingReport }));
    const send = screen.getByRole("button", { name: S.listingReportSend });
    expect(send).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: S.reportReason.fraud }));
    expect(send).toBeEnabled();
    fireEvent.click(send);
    expect(await screen.findByText("بلّغت عن الإعلان ده قبل كده")).toBeInTheDocument();
    const { url, init } = sent(spy);
    expect(url.pathname).toMatch(/\/listings\/7\/report$/);
    expect(JSON.parse(init.body)).toEqual({ reason: "fraud" });
  });

  it("thanks the user after a report", async () => {
    mockApi(DETAILS, async () => json(201));
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.listingReport }));
    fireEvent.click(screen.getByRole("radio", { name: S.reportReason.other }));
    fireEvent.click(screen.getByRole("button", { name: S.listingReportSend }));
    expect(await screen.findByText(S.listingReportThanks)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("gives the owner «إدارة الإعلان» and the ⋮ menu, without the heart, report or contact", async () => {
    mockApi({
      ...DETAILS,
      mine: true,
      status: "pending",
      can: { update: true, destroy: true, favorite: true, report: false },
    });
    open();
    expect(await screen.findByRole("button", { name: S.listingManage })).toBeInTheDocument();
    expect(screen.getByText(S.listingStatus.pending)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.listingFavoriteAdd })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.listingReport })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: S.call })).not.toBeInTheDocument();
    // Pending: delete only (editing waits for the review).
    fireEvent.click(screen.getByRole("button", { name: S.listingsMore }));
    expect(screen.queryByRole("menuitem", { name: S.edit })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: S.delete })).toBeInTheDocument();
  });

  it("deletes the owner's listing after asking", async () => {
    const spy = mockApi({ ...DETAILS, mine: true, can: { update: true, destroy: true } }, async () => json(204));
    open();
    fireEvent.click(await screen.findByRole("button", { name: S.listingsMore }));
    fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
    expect(screen.getByText(S.listingsDeleteBody("غسالة توشيبا"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.delete }));
    await vi.waitFor(() => expect(sent(spy).init.method).toBe("DELETE"));
    expect(sent(spy).url.pathname).toMatch(/\/me\/listings\/7$/);
    expect(await screen.findByText(S.listingDeleted)).toBeInTheDocument();
  });

  it("shows the error with a retry when the listing cannot be opened", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(404, { error: { code: "not_found", message: "الإعلان ده مش موجود" } }),
    );
    open();
    expect(await screen.findByText("الإعلان ده مش موجود")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: S.retry })).toBeInTheDocument();
  });
});
