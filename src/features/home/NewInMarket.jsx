import { useNavigate } from "react-router-dom";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { SectionHeader } from "../../components/ui.jsx";
import ListingCard from "../market/ListingCard.jsx";

const NEW_LISTING = "/market/new";
// Android MARKET_CARD_WIDTH (160dp).
const CARD = "w-40 shrink-0";

/**
 * «جديد في السوق» on Home (Android HomeScreen NewInMarket): the newest listings (GET /home's
 * new_in_market), then a card that starts a new listing. Shown even with no listings, so the market is
 * found from Home; while Home loads, the placeholder cards of Android's MarketSkeleton.
 */
export default function NewInMarket({ listings, loading = false }) {
  const nav = useNavigate();
  const { user } = useSession();
  const onSell = () => (user ? nav(NEW_LISTING) : nav("/login", { state: { from: NEW_LISTING } }));

  if (loading) {
    return (
      <div className="flex gap-2.5 overflow-hidden px-4 mt-[22px]" aria-label={S.loading}>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="w-[146px] shrink-0 rounded-2xl bg-surface border border-line overflow-hidden">
            <div className="h-[120px] bg-surface2 animate-pulse" />
            <div className="p-3 space-y-2">
              <div className="h-3.5 rounded-md bg-surface2 animate-pulse" />
              <div className="h-3.5 w-[70px] rounded-md bg-surface2 animate-pulse" />
              <div className="h-2.5 w-[50px] rounded-md bg-surface2 animate-pulse" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <section className="mt-[22px] space-y-3">
      <SectionHeader title={S.marketNewInMarket} onSeeAll={() => nav("/market")} className="px-4" />
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4">
        {listings.map((l) => (
          <div key={l.id} className={`${CARD} flex`}>
            <ListingCard listing={l} hideCondition onClick={() => nav(`/market/${l.id}`)} />
          </div>
        ))}
        <button
          type="button"
          onClick={onSell}
          className={`${CARD} min-h-[214px] flex flex-col items-center justify-center gap-2.5 p-3.5 rounded-2xl bg-primary/6 border border-primary/25 text-center active:bg-primary/10`}
        >
          <span className="w-12 h-12 rounded-full bg-primary text-onPrimary grid place-items-center">
            <Icon name="addShoppingCart" size={24} />
          </span>
          <span className="text-sm font-bold text-ink">{S.marketSellSomething}</span>
          <span className="text-xs text-muted">{S.marketSellHint}</span>
        </button>
      </div>
    </section>
  );
}
