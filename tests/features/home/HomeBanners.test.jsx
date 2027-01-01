import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import HomeBanners, { SLIDE_MS } from "@/features/home/HomeBanners";
import { __setAppConfigForTest } from "@/lib/appConfig";

function Where() {
  const l = useLocation();
  const nav = useNavigate();
  return (
    <>
      <p data-testid="where">{l.pathname + l.search}</p>
      <p data-testid="go-back" onClick={() => nav(-1)} />
    </>
  );
}

const banner = (over = {}) => ({
  id: 1,
  title: "عرض",
  description: null,
  image_url: "/rails/active_storage/i.jpg",
  video_url: null,
  destination: null,
  ...over,
});

const show = (banners) =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <HomeBanners banners={banners} />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

const currentDot = () => screen.getAllByTestId("banner-dot").findIndex((d) => d.dataset.current === "true");

beforeEach(() => {
  Element.prototype.scrollBy = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => {
  act(() => __setAppConfigForTest(null));
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("HomeBanners", () => {
  it("renders nothing without banners", () => {
    const { container } = show([]);
    expect(container.querySelector("section")).toBeNull();
  });

  it("writes the description over the banner and has no dots for one banner", () => {
    show([banner({ description: "  خصم ٢٠٪ " })]);
    expect(screen.getByText("خصم ٢٠٪")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "عرض، خصم ٢٠٪" })).toBeInTheDocument();
    expect(screen.queryAllByTestId("banner-dot")).toHaveLength(0);
  });

  it("tags a supporter's banner as an ad, and only that one", () => {
    show([banner({ id: 1, title: "افتتاح", sponsored: true }), banner({ id: 2, sponsored: false }), banner({ id: 3 })]);
    expect(screen.getAllByText("إعلان")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "إعلان، افتتاح" })).toHaveTextContent("إعلان");
  });

  it("opens a category banner in Explore", () => {
    show([banner({ destination: "category:3" })]);
    fireEvent.click(screen.getByRole("button", { name: "عرض" }));
    expect(screen.getByTestId("where").textContent).toBe("/explore?category=3");
  });

  it("opens a web banner in a new tab", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    show([banner({ destination: "https://a.b/x" })]);
    fireEvent.click(screen.getByRole("button", { name: "عرض" }));
    expect(open).toHaveBeenCalledWith("https://a.b/x", "_blank", "noopener,noreferrer");
  });

  it("leaves invalid destinations untappable", () => {
    show([banner({ destination: "javascript:alert(1)" })]);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("opens a listing banner in the market", () => {
    show([banner({ destination: "listing:7" })]);
    fireEvent.click(screen.getByRole("button", { name: "عرض" }));
    expect(screen.getByTestId("where").textContent).toBe("/market/7");
  });

  it.each([
    ["food", "/food"],
    ["food:koshary-tahrir", "/food/restaurants/koshary-tahrir"],
  ])("opens %s, and Back returns to Home", (destination, path) => {
    __setAppConfigForTest({ features: { food_browsing: true }, dorfsys_api_url: "https://api.dorfsys.test" });
    show([banner({ destination })]);
    fireEvent.click(screen.getByRole("button", { name: "عرض" }));
    expect(screen.getByTestId("where").textContent).toBe(path);
    fireEvent.click(screen.getByTestId("go-back"));
    expect(screen.getByTestId("where").textContent).toBe("/");
  });

  it("shows a food banner untappable while food ordering is off or unknown", () => {
    show([banner({ destination: "food" })]);
    expect(screen.getByRole("img", { name: "عرض" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    act(() => __setAppConfigForTest({ features: {}, dorfsys_api_url: "https://api.dorfsys.test" }));
    expect(screen.getByRole("img", { name: "عرض" })).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("moves to the next banner every 5 seconds and wraps around", () => {
    vi.useFakeTimers();
    show([banner(), banner({ id: 2 }), banner({ id: 3 })]);
    expect(currentDot()).toBe(0);
    act(() => vi.advanceTimersByTime(SLIDE_MS));
    expect(currentDot()).toBe(1);
    act(() => vi.advanceTimersByTime(SLIDE_MS));
    act(() => vi.advanceTimersByTime(SLIDE_MS));
    expect(currentDot()).toBe(0);
  });

  it("waits while a finger is on the slider", () => {
    vi.useFakeTimers();
    const { container } = show([banner(), banner({ id: 2 })]);
    const track = container.querySelector("section > div");
    fireEvent.touchStart(track);
    act(() => vi.advanceTimersByTime(SLIDE_MS * 2));
    expect(currentDot()).toBe(0);
    fireEvent.touchEnd(track);
    act(() => vi.advanceTimersByTime(SLIDE_MS));
    expect(currentDot()).toBe(1);
  });

  it("asks before playing a video when the network is unknown, then plays it and stops sliding", () => {
    vi.useFakeTimers();
    const { container } = show([banner({ video_url: "/rails/active_storage/v.mp4" }), banner({ id: 2 })]);
    const video = container.querySelector("video");
    expect(video).toHaveAttribute("preload", "none");
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "شغّل الفيديو" }));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "شغّل الفيديو" })).toBeNull();
    expect(container.querySelector("video")).toHaveAttribute("preload", "auto");

    act(() => vi.advanceTimersByTime(SLIDE_MS * 2));
    expect(currentDot()).toBe(0);
    fireEvent.ended(container.querySelector("video"));
    expect(currentDot()).toBe(1);
  });

  it("falls back to the image and the play button when the video fails", async () => {
    const { container } = show([banner({ video_url: "/v.mp4" })]);
    fireEvent.click(screen.getByRole("button", { name: "شغّل الفيديو" }));
    fireEvent.error(container.querySelector("video"));
    expect(await screen.findByRole("button", { name: "شغّل الفيديو" })).toBeInTheDocument();
  });

  it("plays videos by itself on Wi-Fi", () => {
    Object.defineProperty(navigator, "connection", { value: { type: "wifi" }, configurable: true });
    try {
      const { container } = show([banner({ video_url: "/v.mp4" })]);
      expect(screen.queryByRole("button", { name: "شغّل الفيديو" })).toBeNull();
      expect(container.querySelector("video")).toHaveAttribute("loop");
      expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    } finally {
      delete navigator.connection;
    }
  });

  it("does not slide on its own with reduced motion", () => {
    vi.useFakeTimers();
    const mm = vi
      .spyOn(window, "matchMedia")
      .mockImplementation((q) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
    show([banner(), banner({ id: 2 })]);
    act(() => vi.advanceTimersByTime(SLIDE_MS * 2));
    expect(currentDot()).toBe(0);
    mm.mockRestore();
  });
});

describe("HomeBanners leading slide", () => {
  const showWith = (banners) =>
    render(
      <MemoryRouter>
        <HomeBanners banners={banners} leading={<button type="button">lead</button>} />
      </MemoryRouter>,
    );

  it("shows alone, with no dots, when there are no banners", () => {
    showWith([]);
    expect(screen.getByTestId("home-leading-slide")).toHaveTextContent("lead");
    expect(screen.queryAllByTestId("banner-dot")).toHaveLength(0);
  });

  it("comes first and counts in the dots and the auto-slide", () => {
    vi.useFakeTimers();
    showWith([banner({ id: 1 }), banner({ id: 2 })]);
    expect(screen.getAllByTestId("banner-dot")).toHaveLength(3);
    expect(currentDot()).toBe(0);
    act(() => vi.advanceTimersByTime(SLIDE_MS));
    expect(currentDot()).toBe(1);
  });
});
