import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MyFirms from "@/features/firms/MyFirms.jsx";
import ToastHost from "@/components/Toast.jsx";
import { session } from "@/lib/session";
import { S } from "@/lib/strings";
import { json, testUser } from "../../helpers";

globalThis.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
};

const FIRM = {
  id: 9,
  name: "ورشة الأمل",
  status: "active",
  rejection_reason: null,
  owner_id: 1,
  category: { id: 2, name: "حرف", icon: null, icon_url: null },
};

function mockApi(deleteResponse) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init = {}) => {
    if (init.method === "DELETE") return deleteResponse;
    return json(200, { data: [FIRM], meta: { total: 1, total_pages: 1 } });
  });
}

const open = () =>
  render(
    <MemoryRouter>
      <MyFirms />
      <ToastHost />
    </MemoryRouter>,
  );

async function deleteFirm() {
  fireEvent.click(await screen.findByRole("button", { name: S.myFirmMore }));
  fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
  fireEvent.click(screen.getByRole("button", { name: S.delete }));
}

beforeEach(() => {
  session.signIn({ token: "t", user: testUser({ id: 1 }) });
  vi.restoreAllMocks();
});

describe("My firms owner menu", () => {
  it("deletes a firm, removes its row and says so", async () => {
    const spy = mockApi(new Response(null, { status: 204 }));
    open();
    await deleteFirm();
    expect(await screen.findByText(S.firmDeleted)).toBeInTheDocument();
    expect(screen.queryByText("ورشة الأمل")).not.toBeInTheDocument();
    const del = spy.mock.calls.find(([, i]) => i?.method === "DELETE");
    expect(new URL(String(del[0])).pathname).toMatch(/\/firms\/9$/);
  });

  it("keeps the row and shows the server's message when the delete fails", async () => {
    mockApi(json(403, { error: { code: "forbidden", message: "مش مسموح" } }));
    open();
    await deleteFirm();
    expect(await screen.findByText("مش مسموح")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: S.myFirmMore })).toBeInTheDocument());
    expect(screen.getByText("ورشة الأمل")).toBeInTheDocument();
  });

  it("hides the menu items the server does not allow", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      json(200, { data: [{ ...FIRM, can: { update: false, destroy: false } }], meta: { total: 1, total_pages: 1 } }),
    );
    open();
    await screen.findByText("ورشة الأمل");
    expect(screen.queryByRole("button", { name: S.myFirmMore })).not.toBeInTheDocument();
  });
});
