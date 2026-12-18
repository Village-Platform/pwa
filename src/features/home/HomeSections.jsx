import { useState } from "react";
import { assetUrl } from "../../api/client";
import { arabicNumber, greeting, unreadBadge } from "../../lib/format";
import { S } from "../../lib/strings";
import FirmTile from "../../components/FirmTile.jsx";
import Icon from "../../components/Icon.jsx";
import PostCard from "../../components/PostCard.jsx";
import { ProfileAvatar } from "../../components/UserAvatar.jsx";
import { BrandMark, SectionHeader } from "../../components/ui.jsx";

// Home's sections, one component per Android HomeScreen composable, in the same sizes.

/**
 * Greeting, the first name (30 / 800) and, under it, where the phone is now (the village until that is
 * known); then «ادعم التطبيق» when support is on, the bell and the avatar. A tap on the place asks for
 * the location, or looks again.
 */
export function HomeHeader({ user, firstName, unread, onNotifications, place, onPlace, onSupport }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-muted">{greeting(S)}</p>
        <h1 className="text-[30px] leading-10 font-extrabold text-ink truncate">{firstName ?? S.heyGuest}</h1>
        <button
          type="button"
          onClick={onPlace}
          className="flex items-center gap-1 max-w-full rounded-full text-sm font-semibold text-brand active:opacity-70"
        >
          <Icon name="place" size={16} />
          <span className="truncate">{place || S.appName}</span>
        </button>
      </div>
      {onSupport && <SupportButton onClick={onSupport} />}
      <BellButton unread={unread} onClick={onNotifications} />
      <ProfileAvatar user={user} size={42} />
    </div>
  );
}

/** «ادعم التطبيق»: a 42 circle like the bell, with the gold hand-and-heart. */
function SupportButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={S.supportMenu}
      className="shrink-0 w-[42px] h-[42px] rounded-full bg-surface border border-line grid place-items-center text-gold"
    >
      <Icon name="volunteerActivism" size={22} />
    </button>
  );
}

/** 42 circle on surface; the unread count in a 20 gold circle in Arabic digits, «٩+» above nine. */
function BellButton({ unread, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative shrink-0 w-[42px] h-[42px] rounded-full bg-surface border border-line grid place-items-center text-ink"
      aria-label={unread > 0 ? S.notificationsUnreadDescription(arabicNumber(unread)) : S.notifications}
    >
      <Icon name="bell" size={22} />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -top-1 -inset-e-1 w-5 h-5 rounded-full bg-gold text-onGold text-[11px] font-bold grid place-items-center"
        >
          {unreadBadge(unread)}
        </span>
      )}
    </button>
  );
}

/** The search box: a pill on surface with a border; a tap opens Explore with its search focused. */
export function HomeSearchPill({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 w-full h-[50px] rounded-full bg-surface border border-line px-4 text-muted text-start"
    >
      <Icon name="search" size={20} />
      <span className="flex-1 min-w-0 truncate text-sm">{S.searchHint}</span>
    </button>
  );
}

/** Android CategoryTile: the category image on a light green square (corner 32 %), the logo meanwhile. */
function CategoryTile({ url, size = 60 }) {
  const src = assetUrl(url);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <span
      className="relative grid place-items-center shrink-0 overflow-hidden bg-primary/10"
      style={{ width: size, height: size, borderRadius: size * 0.32 }}
    >
      {!loaded && <BrandMark className="w-2/3 h-2/3 object-contain" />}
      {src && !failed && (
        <img
          src={src}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 w-full h-full object-contain ${loaded ? "" : "opacity-0"}`}
          style={{ padding: size * 0.08 }}
        />
      )}
    </span>
  );
}

/** «الأقسام» with «عرض الكل», then one row of every category that scrolls sideways. */
export function HomeCategories({ categories, onCategory, onAll }) {
  return (
    <section className="mt-[22px] space-y-3.5">
      <SectionHeader title={S.sectionCategories} onSeeAll={onAll} className="px-4" />
      <div className="flex gap-2 overflow-x-auto no-scrollbar px-4">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onCategory(c)}
            className="w-[76px] shrink-0 flex flex-col items-center gap-1.5 py-1 rounded-[14px] active:bg-surface2"
          >
            <CategoryTile url={c.icon_url} />
            <span className="w-full truncate text-center text-xs font-semibold text-ink">{c.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function CategoriesSkeleton() {
  return (
    <div className="mt-[22px] px-4 space-y-3" aria-label={S.loading}>
      <div className="w-[90px] h-[18px] rounded-md bg-surface2 animate-pulse" />
      <div className="flex gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
            <div className="w-[60px] h-[60px] rounded-[19px] bg-surface2 animate-pulse" />
            <div className="w-11 h-2.5 rounded-[5px] bg-surface2 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Add-business card: icon tile, title over a hint, chevron; the whole card is the target. */
export function AddFirmCard({ onClick }) {
  return (
    <div className="px-4 mt-[22px]">
      <button
        type="button"
        onClick={onClick}
        className="flex items-center gap-3 w-full p-3.5 rounded-[14px] bg-surface border border-line text-start active:bg-surface2"
      >
        <span className="w-11 h-11 shrink-0 rounded-[14px] bg-primary/12 text-brand grid place-items-center">
          <Icon name="addBusiness" size={24} />
        </span>
        <span className="flex-1 min-w-0 space-y-0.5">
          <span className="block text-sm font-medium text-ink">{S.addYourFirm}</span>
          <span className="block text-xs text-muted">{S.homeAddFirmBody}</span>
        </span>
        <span className="text-muted">
          <Icon name="chevron" size={20} />
        </span>
      </button>
    </div>
  );
}

/** «أماكن مميزة»: picture-on-top tiles in a sideways row (224 wide). */
export function FeaturedFirms({ firms, onFirm, onSeeAll }) {
  return (
    <section className="mt-[22px] space-y-3">
      <SectionHeader title={S.featuredFirms} onSeeAll={onSeeAll} className="px-4" />
      <div className="flex gap-3 overflow-x-auto no-scrollbar px-4">
        {firms.map((f) => (
          <div key={f.id} className="w-56 shrink-0 flex">
            <FirmTile firm={f} onClick={() => onFirm(f)} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** «آخر أخبار القرية»: the featured article (in full), then the short items, as news cards. */
export function LatestNews({ featured, items, onArticle, onAuthor, onSeeAll }) {
  return (
    <section className="mt-[22px] px-4 space-y-2.5">
      <SectionHeader title={S.homeLatestNews} seeAllLabel={S.homeAllNews} onSeeAll={onSeeAll} className="" />
      {[featured, ...items].map((a) => (
        <PostCard key={a.id} post={a} onClick={() => onArticle(a.id)} onAuthor={onAuthor} />
      ))}
    </section>
  );
}

/** Android SkeletonRows(3) under the market row while Home loads. */
export function NewsSkeleton() {
  return (
    <div className="mt-[22px] px-4 space-y-2.5" aria-label={S.loading}>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 p-3 rounded-[14px] bg-surface border border-line">
          <div className="w-11 h-11 rounded-xl bg-surface2 animate-pulse" />
          <div className="flex-1 space-y-2">
            <div className="w-[150px] h-3.5 rounded-md bg-surface2 animate-pulse" />
            <div className="h-2.5 rounded-md bg-surface2 animate-pulse" />
          </div>
        </div>
      ))}
    </div>
  );
}
