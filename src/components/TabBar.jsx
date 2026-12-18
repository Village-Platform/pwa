import { NavLink } from "react-router-dom";
import Icon from "./Icon.jsx";
import { S } from "../lib/strings";
import { useFoodFlags } from "../lib/food/flags";

const HOME = { to: "/", icon: "home", label: S.tabHome, end: true };
const FOOD = { to: "/food", icon: "restaurant", label: S.tabFood };
const REST = [
  { to: "/explore", icon: "explore", label: S.tabExplore },
  // TODO(feat/bottom-nav-add-sheet): the new bar (Home, Explore, +, Market, News) replaces this one.
  { to: "/market", icon: "shoppingBag", label: S.tabMarket },
  { to: "/news", icon: "news", label: S.tabNews },
  { to: "/account", icon: "person", label: S.tabAccount },
];

export default function TabBar() {
  // Food sits after Home while the server lets this user browse restaurants (Android foodTabOn).
  const foodTab = useFoodFlags().tab === true;
  const tabs = foodTab ? [HOME, FOOD, ...REST] : [HOME, ...REST];
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-line pb-safe">
      <div className="max-w-xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((t) => (
          <NavLink
            key={t.to}
            to={t.to}
            end={t.end}
            replace
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-xs font-semibold ${
                isActive ? "text-brand" : "text-muted"
              }`
            }
          >
            <Icon name={t.icon} size={24} />
            {t.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
