import { NavLink } from "react-router-dom";
import Icon from "./Icon.jsx";
import { openAddSheet } from "./AddSheet.jsx";
import { S } from "../lib/strings";
import { useFoodFlags } from "../lib/food/flags";

/**
 * The tabs, in DOM order (RTL puts the first at the right): Home, (Food), Explore, +, Market, News.
 * `when` names a condition that must hold for the tab to show; ADD marks the slot of the + action.
 */
const ADD = "add";
const TABS = [
  { to: "/", icon: "home", iconOn: "homeFilled", label: S.tabHome, end: true },
  // Food sits after Home while the server lets this user browse restaurants (Android foodTabOn).
  { to: "/food", icon: "restaurant", iconOn: "restaurantFilled", label: S.tabFood, when: "foodTab" },
  { to: "/explore", icon: "explore", iconOn: "exploreFilled", label: S.tabExplore },
  ADD,
  { to: "/market", icon: "shoppingBag", iconOn: "shoppingBagFilled", label: S.tabMarket },
  { to: "/news", icon: "news", iconOn: "newsFilled", label: S.tabNews },
];

/**
 * The bottom bar (Android MainBottomBar): tabs around a + in the middle, on surface with a hairline on
 * top. The selected tab carries a soft primary pill behind its filled icon; the + is an action, never
 * the selected tab, and opens the add sheet.
 */
export default function TabBar() {
  const on = { foodTab: useFoodFlags().tab === true };
  const slots = TABS.filter((t) => t === ADD || !t.when || on[t.when]);
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line pb-safe">
      <div
        className="max-w-xl mx-auto grid h-[68px] px-1.5"
        style={{ gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))` }}
      >
        {slots.map((t) => (t === ADD ? <AddButton key={ADD} /> : <Tab key={t.to} tab={t} />))}
      </div>
    </nav>
  );
}

function Tab({ tab }) {
  return (
    <NavLink
      to={tab.to}
      end={tab.end}
      replace
      className={({ isActive }) =>
        `flex flex-col items-center justify-center gap-[3px] min-w-0 text-[11px] font-bold ${
          isActive ? "text-brand" : "text-muted"
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span className="relative grid place-items-center w-14 max-w-full h-[30px]">
            <span
              aria-hidden="true"
              className={`absolute inset-0 rounded-full bg-primary/12 transition duration-200 ease-out ${
                isActive ? "scale-100 opacity-100" : "scale-x-60 opacity-0"
              }`}
            />
            <Icon name={isActive ? tab.iconOn : tab.icon} size={22} className="relative" />
          </span>
          <span className="max-w-full truncate">{tab.label}</span>
        </>
      )}
    </NavLink>
  );
}

/** The + action: a 52 x 44 primary button with a radius of 16, centred in its slot. */
function AddButton() {
  return (
    <div className="grid place-items-center min-w-0">
      <button
        type="button"
        onClick={openAddSheet}
        aria-label={S.tabAddDescription}
        className="w-[52px] max-w-full h-11 rounded-2xl bg-primary text-onPrimary grid place-items-center shadow-md active:opacity-80"
      >
        <Icon name="plus" size={26} />
      </button>
    </div>
  );
}
