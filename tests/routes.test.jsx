import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { guarded, routes, TAB_PATHS } from "@/routes.jsx";
import { session } from "@/lib/session";

describe("route registry", () => {
  it("has no duplicate paths", () => {
    const paths = routes.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("derives the tab bar paths from the tab flag", () => {
    expect(new Set(TAB_PATHS)).toEqual(new Set(["/", "/explore", "/news", "/market"]));
  });

  it("only uses known guards", () => {
    for (const r of routes) expect(() => guarded(r)).not.toThrow();
    expect(() => guarded({ element: <p />, guards: ["nope"] })).toThrow(/Unknown route guard/);
  });

  it("sends a guest from a user-only route to login", () => {
    session.clear();
    render(
      <MemoryRouter initialEntries={["/secret"]}>
        <Routes>
          <Route path="/login" element={<p>login page</p>} />
          <Route path="/secret" element={guarded({ element: <p>secret</p>, guards: ["user"] })} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("login page")).toBeInTheDocument();
  });

  it("sends a shared category link to the filtered directory", () => {
    render(
      <MemoryRouter initialEntries={["/categories/12"]}>
        <Routes>
          {routes.map((r) => (
            <Route key={r.path} path={r.path} element={r.path === "/explore" ? <LocationProbe /> : r.element} />
          ))}
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("where")).toHaveTextContent("/explore?category=12");
  });

  it("no longer ships plans or payments screens", () => {
    const paths = routes.map((r) => r.path);
    expect(paths.filter((p) => /plans|pay/.test(p))).toEqual([]);
  });

  it("routes the emergency directory, public and without the tab bar", () => {
    const r = routes.find((x) => x.path === "/emergency");
    expect(r).toBeDefined();
    expect(r.guards).toBeUndefined();
    expect(TAB_PATHS).not.toContain("/emergency");
  });

  it("keeps the order list for accounts, and one order for accounts and ordering guests", () => {
    expect(routes.find((r) => r.path === "/food/orders").guards).toEqual(["foodOrdering", "user"]);
    expect(routes.find((r) => r.path === "/food/orders/:token").guards).toEqual(["foodOrdering", "orderer"]);
  });

  it("opens only food, stories, Home, حسابي and signing in to guests who may order (backend#372)", () => {
    const open = routes.filter((r) => r.guest).map((r) => r.path);
    expect(new Set(open)).toEqual(
      new Set([
        "/",
        "/account",
        "/login",
        "/register",
        "/food",
        "/food/restaurants/:slug",
        "/food/cart",
        "/food/checkout",
        "/food/orders/:token",
        "/stories/:authorId",
      ]),
    );
  });

  it("keeps reviewer screens behind the reviewer guard", () => {
    expect(routes.find((r) => r.path === "/review").guards).toEqual(["reviewer"]);
  });

  it("keeps selling for signed-in users", () => {
    for (const path of ["/market/new", "/market/:id/edit", "/my-listings"])
      expect(routes.find((r) => r.path === path).guards).toEqual(["user"]);
  });

  it("keeps settings for signed-in users", () => {
    expect(routes.find((r) => r.path === "/settings").guards).toEqual(["user"]);
  });

  it("sends a guest opening the story page to login, and hides the tab bar there", () => {
    session.clear();
    const route = routes.find((r) => r.path === "/stories/new");
    expect(route.guards).toEqual(["user"]);
    expect(TAB_PATHS).not.toContain("/stories/new");
    render(
      <MemoryRouter initialEntries={["/stories/new"]}>
        <Routes>
          <Route path="/login" element={<p>login page</p>} />
          <Route path={route.path} element={guarded(route)} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("login page")).toBeInTheDocument();
  });

  it("routes the story viewer, public and without the tab bar", () => {
    const r = routes.find((x) => x.path === "/stories/:authorId");
    expect(r).toBeDefined();
    expect(r.guards).toBeUndefined();
    expect(TAB_PATHS).not.toContain("/stories/:authorId");
  });

  it("keeps favorites for signed-in users", () => {
    expect(routes.find((r) => r.path === "/favorites").guards).toEqual(["user"]);
  });
});

function LocationProbe() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
