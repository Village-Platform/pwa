import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { guarded, routes } from "@/routes.jsx";
import type { SupportConfig, SupporterPlan, SupporterRequest, User } from "@/api/types";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { track } from "@/lib/analytics";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { FakeXhr, json, sent, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver;
URL.createObjectURL ??= () => "blob:x";
URL.revokeObjectURL ??= () => {};

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
// jsdom cannot decode or draw pictures: every picked file "decodes" to a small WebP.
vi.mock("@/lib/images", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/images")>()),
  loadImage: vi.fn(async (file: Blob) => (file.type.startsWith("image/") ? { width: 9, height: 9, close() {} } : null)),
  encodeImage: vi.fn(async () => new Blob(["webp"], { type: "image/webp" })),
}));

const PLANS: SupporterPlan[] = [
  { id: 1, name: "شهر", price: 50, days: 30 },
  { id: 2, name: "٣ شهور", price: 100, days: 90 },
];
const SUPPORT: SupportConfig = {
  instapay: "village@instapay",
  instapay_link: "https://ipn.eg/S/village",
  vodafone_cash: "01012345678",
  message: null,
};
const request = (over: Partial<SupporterRequest> = {}): SupporterRequest => ({
  id: 9,
  status: "pending",
  plan: PLANS[1],
  payment_method: "instapay",
  transaction_number: "123456",
  rejection_reason: null,
  reviewed_at: null,
  ended_at: null,
  end_reason: null,
  created_at: "2026-12-31T12:00:00+02:00",
  ...over,
});
const until = new Date(Date.now() + 90 * 86_400_000 - 1000).toISOString();
const SUPPORTER = { since: "2026-12-31T12:00:00+02:00", until, hidden: false };

let plans: SupporterPlan[];
let requests: SupporterRequest[];
let me: User;
let offline: boolean;
let spy: MockInstance<typeof fetch>;

beforeEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  FakeXhr.install();
  offline = false;
  plans = PLANS;
  requests = [];
  me = testUser();
  session.signIn({ token: "t", user: me });
  __setAppConfigForTest({ features: {}, support: SUPPORT });
  spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (offline) throw new TypeError("offline");
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/supporter_plans")) return json(200, { data: plans });
    if (path.endsWith("/me/supporter_requests")) return json(200, { data: requests, meta: { total_pages: 1 } });
    if (path.endsWith("/me")) {
      if (init?.method === "PATCH") {
        const { user } = JSON.parse(String(init.body));
        me = { ...me, supporter: { ...me.supporter!, hidden: user.supporter_hidden } };
      }
      return json(200, { data: me });
    }
    throw new Error(`unexpected ${path}`);
  });
});

function Where() {
  const { pathname, search, state } = useLocation();
  return <p data-testid="where">{pathname + search + (state?.from ? ` from ${state.from}` : "")}</p>;
}
const where = () => screen.getByTestId("where").textContent;

const open = (entry: string) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Where />
      <Routes>
        {routes
          .filter((r) => r.path.startsWith("/support"))
          .map((r) => (
            <Route key={r.path} path={r.path} element={guarded(r)} />
          ))}
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );

const pickFile = (type = "image/png") =>
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [new File(["x"], "s", { type })] },
  });
const number = () => screen.findByLabelText(S.supporter.number);

/** Fills the proof and sends it; answers with the request. */
async function send(text = "١٢٣٤٥٦") {
  fireEvent.change(await number(), { target: { value: text } });
  pickFile();
  await screen.findByRole("img", { name: S.supporter.screenshot });
  fireEvent.click(screen.getByRole("button", { name: S.supporter.send }));
  await waitFor(() => expect(FakeXhr.last).toBeDefined());
  return FakeXhr.last!;
}

describe("the old support link", () => {
  it("opens the plans, after a guest signs in", async () => {
    const { unmount } = open("/support");
    expect(where()).toBe("/support/plans");
    expect(await screen.findByRole("radio", { name: /^شهر/ })).toBeInTheDocument();
    unmount();
    session.clear();
    open("/support");
    expect(where()).toBe("/login from /support/plans");
  });

  it("opens a supporter's own status", async () => {
    me = testUser({ supporter: SUPPORTER });
    session.signIn({ token: "t", user: me });
    open("/support");
    expect(where()).toBe("/support/status");
    expect(await screen.findByText(S.supporter.active)).toBeInTheDocument();
  });
});

describe("choosing a plan", () => {
  it("says what each plan allows, without what is not in it", async () => {
    plans = [
      { ...PLANS[0], max_promotions: 1, max_home_banners: 0, max_firm_banners: 2 },
      { ...PLANS[1], max_promotions: 4, max_home_banners: 3, max_firm_banners: 2 },
    ];
    open("/support/plans");
    const month = (await screen.findByRole("radio", { name: /^شهر/ })).closest("label")!;
    expect(month).toHaveTextContent(S.supporter.maxPromotions("١"));
    expect(month).toHaveTextContent(S.supporter.maxFirmBanners("٢"));
    expect(month).not.toHaveTextContent("بانرات في الرئيسية");
    expect(screen.getByText(S.supporter.maxHomeBanners("٣"))).toBeInTheDocument();
    expect(screen.getByText(S.supporter.canBanners)).toBeInTheDocument();
    expect(track).toHaveBeenCalledWith("support_opened");
  });

  it("says nothing about maximums an older server does not send", async () => {
    open("/support/plans");
    await screen.findByRole("radio", { name: /^شهر/ });
    expect(screen.queryByText(/في نفس الوقت|بانر/)).toBeNull();
  });

  it("sends a guest to sign in, then back", () => {
    session.clear();
    open("/support/plans");
    expect(where()).toBe("/login from /support/plans");
  });

  it("lists the plans and goes on to pay for the picked one", async () => {
    open("/support/plans");
    expect(await screen.findByRole("radio", { name: /^شهر/ })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /٣ شهور.*٩٠ يوم.*١٠٠ جنيه/ }));
    fireEvent.click(screen.getByRole("button", { name: S.supporter.toPay }));
    expect(where()).toBe("/support/pay?plan=2");
    expect(await screen.findByText("١٠٠ جنيه")).toBeInTheDocument();
  });

  it("shows the request under review instead", async () => {
    requests = [request()];
    open("/support/plans");
    expect(await screen.findByRole("heading", { name: S.supporter.waitingTitle })).toBeInTheDocument();
    expect(where()).toBe("/support/status");
  });

  it("has a way out without plans, and without a method", async () => {
    plans = [];
    const { unmount } = open("/support/plans");
    expect(await screen.findByText(/مفيش خطط/)).toBeInTheDocument();
    unmount();
    plans = PLANS;
    __setAppConfigForTest({ features: {}, support: { ...SUPPORT, instapay: null, vodafone_cash: null } });
    open("/support/plans");
    expect(await screen.findByText(/الدفع مش متاح/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.backToHome }));
    expect(where()).toBe("/");
  });

  it("offers a retry when the plans do not load", async () => {
    offline = true;
    open("/support/plans");
    const retry = await screen.findByRole("button", { name: S.retry });
    offline = false;
    fireEvent.click(retry);
    expect(await screen.findByRole("radio", { name: /^شهر/ })).toBeInTheDocument();
  });
});

describe("paying", () => {
  it("shows each method's account, and only the methods that are on", async () => {
    const { unmount } = open("/support/pay?plan=2");
    expect(await screen.findByText(SUPPORT.instapay!)).toHaveAttribute("dir", "ltr");
    expect(screen.getByRole("link", { name: S.supportOpenInstapay })).toHaveAttribute("href", SUPPORT.instapay_link);
    fireEvent.click(screen.getByRole("button", { name: S.supportVodafoneCash }));
    expect(screen.getByText(SUPPORT.vodafone_cash!)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    unmount();

    __setAppConfigForTest({ features: {}, support: { ...SUPPORT, instapay: null } });
    open("/support/pay?plan=2");
    expect(await screen.findByText(SUPPORT.vodafone_cash!)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.supportInstapay })).not.toBeInTheDocument();
  });

  it("sends the proof, then says it is under review", async () => {
    open("/support/pay?plan=2");
    fireEvent.click(await screen.findByRole("button", { name: S.supportVodafoneCash }));
    const xhr = await send();
    expect(xhr.url).toMatch(/\/me\/supporter_requests$/);
    expect(xhr.body!.get("supporter_request[supporter_plan_id]")).toBe("2");
    expect(xhr.body!.get("supporter_request[payment_method]")).toBe("vodafone_cash");
    expect(xhr.body!.get("supporter_request[transaction_number]")).toBe("١٢٣٤٥٦");
    expect(xhr.body!.get("supporter_request[screenshot]")).toBeInstanceOf(File);
    requests = [request()];
    xhr.respond(201, { data: requests[0] });
    expect(await screen.findByRole("heading", { name: S.supporter.sentTitle })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.supporter.sentView }));
    expect(await screen.findByRole("heading", { name: S.supporter.waitingTitle })).toBeInTheDocument();
  });

  it("asks for what is missing before sending", async () => {
    open("/support/pay?plan=2");
    fireEvent.change(await number(), { target: { value: "12" } });
    fireEvent.click(screen.getByRole("button", { name: S.supporter.send }));
    expect(screen.getByText(S.supporter.errorNumber)).toBeInTheDocument();
    expect(screen.getByText(S.supporter.errorNoScreenshot)).toBeInTheDocument();
    pickFile("application/pdf");
    expect(await screen.findByText(S.errorImageUnreadable)).toBeInTheDocument();
    expect(FakeXhr.all).toHaveLength(0);
  });

  it("names a refused number and keeps what was typed, also after a reload", async () => {
    const { unmount } = open("/support/pay?plan=2");
    const xhr = await send("999999");
    xhr.respond(422, {
      error: { code: "validation_failed", message: "x", details: { transaction_number: ["اتبعت قبل كده"] } },
    });
    await waitFor(() => expect(screen.getByLabelText(S.supporter.number)).toBeInvalid());
    expect(screen.getAllByText(S.supporter.errorNumberRefused)).not.toHaveLength(0);
    expect(screen.getByLabelText(S.supporter.number)).toHaveValue("999999");
    expect(screen.getByRole("img", { name: S.supporter.screenshot })).toBeInTheDocument();
    unmount();
    open("/support/pay?plan=2");
    expect(await number()).toHaveValue("999999");
  });

  it("opens the request that is already under review", async () => {
    open("/support/pay?plan=2");
    const xhr = await send();
    requests = [request()];
    xhr.respond(403, { error: { code: "supporter_request_open", message: "x" } });
    expect(await screen.findByRole("heading", { name: S.supporter.waitingTitle })).toBeInTheDocument();
    expect(where()).toBe("/support/status");
  });

  it("leads back to the plans when this one is gone", async () => {
    open("/support/pay?plan=99");
    fireEvent.click(await screen.findByRole("button", { name: S.supporter.otherPlans }));
    expect(where()).toBe("/support/plans");
  });
});

describe("status", () => {
  it("shows the days left, renewing, and the requests with why one was refused", async () => {
    me = testUser({ supporter: SUPPORTER });
    requests = [
      request({ status: "approved", ended_at: "2027-01-02T12:00:00+02:00", end_reason: "سبب" }),
      request({ id: 8, status: "rejected", plan: PLANS[0], rejection_reason: "الصورة مش واضحة" }),
    ];
    open("/support/status");
    expect(await screen.findByText(/باقي ٩٠ يوم/)).toBeInTheDocument();
    expect(await screen.findByText("٣ شهور · ١٠٠ جنيه")).toBeInTheDocument();
    expect(screen.getByText(S.supporter.requestStatus.approved)).toBeInTheDocument();
    expect(screen.getByText("اتوقف يوم ٢ يناير ٢٠٢٧: سبب")).toBeInTheDocument();
    expect(screen.getByText("الصورة مش واضحة")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: S.supporter.renew }));
    expect(where()).toBe("/support/plans");
    expect(await screen.findByText(/الأيام الجديدة هتتزوّد/)).toBeInTheDocument();
  });

  it("hides and shows the look, with the name as others see it", async () => {
    me = testUser({ supporter: SUPPORTER });
    session.setUser(me);
    open("/support/status");
    expect(screen.getByRole("img", { name: S.supporter.label })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: S.supporter.show }));
    await waitFor(() => expect(screen.queryByRole("img", { name: S.supporter.label })).not.toBeInTheDocument());
    const patch = spy.mock.calls.findIndex(([, i]) => i?.method === "PATCH");
    expect(JSON.parse(String(sent(spy, patch).init.body))).toEqual({ user: { supporter_hidden: true } });
    expect(screen.getByRole("switch")).not.toBeChecked();
    // Still a supporter.
    expect(screen.getByText(S.supporter.active)).toBeInTheDocument();
  });

  it("invites someone without a plan", async () => {
    open("/support/status");
    fireEvent.click(await screen.findByRole("button", { name: S.supporter.start }));
    expect(where()).toBe("/support/plans");
  });
});
