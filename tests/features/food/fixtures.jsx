import { act, render } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { __setAppConfigForTest } from "@/lib/appConfig";
import { routes, guarded } from "@/routes.jsx";

export const restaurant = (over = {}) => ({
  slug: "pizza",
  name: "بيتزا حوا",
  name_ar: null,
  logo_url: null,
  address: "أجهور الكبرى",
  open_now: true,
  accepting_orders: true,
  delivery_fee_cents: 1000,
  service_fee_cents: 0,
  opening_hours: null,
  ...over,
});

export const item = (over = {}) => ({
  id: 1,
  name: "مارجريتا",
  description: "صلصة وجبنة",
  price_cents: 5500,
  photo_url: null,
  variants: [],
  option_groups: [],
  ...over,
});

/** Food flags as the server would send them. `guests`: guests may order (food_guest_ordering). */
export const setFood = ({ browsing = true, ordering = false, guests = false, url = "https://api.dorfsys.test" } = {}) =>
  act(() =>
    __setAppConfigForTest({
      features: { food_browsing: browsing, food_ordering: ordering, food_guest_ordering: guests },
      dorfsys_api_url: url,
    }),
  );

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

/** The app's real routes and guards at `entry`. */
export const openAt = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        {routes.map((r) => (
          <Route key={r.path} path={r.path} element={guarded(r)} />
        ))}
      </Routes>
      <Where />
    </MemoryRouter>,
  );
