import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Icon from "./Icon.jsx";
import FavoriteButton from "./FavoriteButton";
import { S } from "../lib/strings";
import { ApiError, assetUrl } from "../api/client";
import { displayTitle, firmCover } from "../lib/format";
import { asset } from "../lib/asset";
import { errorAction } from "../lib/errors";
import { useFlag } from "../lib/features";
import { useModal } from "../lib/useModal";
import { useSwipeToClose } from "../lib/useSwipeToClose";

// Web counterparts of the Android ui/components widgets (same names where they exist there).

/**
 * `subtitle` makes the bar at least 68px tall instead of 60px (sticky bars below it must use that height;
 * inside `.compose-text` it grows to Android's 84dp, and nothing sticks under it there).
 * `onBack` replaces the back button's default (history back, else Home): a form asks first.
 * `lead`: shown at the start in place of the back button (Explore's profile avatar).
 * @param {{ title: string, subtitle?: string, back?: boolean, action?: import("react").ReactNode, onBack?: () => void, lead?: import("react").ReactNode }} props
 */
export function ScreenTitle({ title, subtitle, back = true, action, onBack, lead }) {
  const nav = useNavigate();
  return (
    <header className="sticky top-0 z-20 bg-page/95 backdrop-blur-sm pt-safe">
      {/* Android ScreenTitle: a 60dp row (8 top + 48 + 4 bottom), titleLarge (22sp) in black weight. */}
      <div className={`flex items-center gap-2 px-2 ${subtitle ? "min-h-[68px] pt-2 pb-1" : "h-[60px]"}`}>
        {back && (
          <button
            onClick={onBack ?? (() => (history.length > 1 ? nav(-1) : nav("/")))}
            className="p-2 rounded-full active:bg-surface2"
            aria-label={S.back}
          >
            <Icon name="back" />
          </button>
        )}
        {lead && <div className="ps-2">{lead}</div>}
        {subtitle ? (
          <div className={`flex-1 min-w-0 ${back || lead ? "" : "px-2"}`}>
            <h1 className="text-[22px] leading-7 font-black truncate">{title}</h1>
            <p className="compose-small text-xs font-bold text-muted truncate">{subtitle}</p>
          </div>
        ) : (
          <h1 className={`flex-1 text-[22px] leading-7 font-black truncate ${back || lead ? "" : "px-2"}`}>{title}</h1>
        )}
        {action}
      </div>
    </header>
  );
}

export function GoldButton({ children, className = "", ...props }) {
  return (
    <button
      {...props}
      className={`h-[50px] rounded-xl bg-primary text-onPrimary font-bold px-5 active:opacity-80 disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function GhostButton({ children, className = "", ...props }) {
  return (
    <button
      {...props}
      className={`h-12 rounded-xl border border-line text-ink font-semibold px-5 active:bg-surface2 disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function DangerButton({ children, className = "", ...props }) {
  return (
    <button
      {...props}
      className={`h-12 rounded-xl bg-bad/10 text-bad font-bold px-5 active:bg-bad/20 disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function SurfaceCard({ children, className = "", ...props }) {
  return (
    <div {...props} className={`rounded-xl bg-surface border border-line ${className}`}>
      {children}
    </div>
  );
}

/** `className` replaces the default spacing (Home lays its sections out with its own gaps). */
export function SectionHeader({ title, onSeeAll, seeAllLabel = S.seeAll, className = "px-4 mt-6 mb-2" }) {
  return (
    <div className={`flex items-center justify-between ${className}`}>
      <h2 className="text-base font-bold">{title}</h2>
      {onSeeAll && (
        <button onClick={onSeeAll} className="text-sm font-semibold text-brand">
          {seeAllLabel}
        </button>
      )}
    </div>
  );
}

// Tones as in Android's BadgeTone and the screen designs; colours only from the tokens.
const TONES = {
  green: "text-ok bg-ok/10",
  gold: "text-goldInk bg-highlight",
  brand: "text-brand bg-brand/10",
  red: "text-bad bg-bad/10",
  gray: "text-muted bg-surface2",
};
/** @param {{ children?: import("react").ReactNode, tone?: string, icon?: string }} props */
export function Badge({ children, tone = "green", icon }) {
  return (
    <span
      className={`inline-flex items-center gap-[3px] text-[11px] font-semibold rounded-full px-2 py-px whitespace-nowrap ${TONES[tone]}`}
    >
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

/**
 * The check beside a person's name (Android `VerifiedBadge`): gold for the app's team, green for anyone else
 * the API's `verified` flag says (a super admin's grant, backend #236). `badge` says which; an API without
 * it, or a kind this version does not know, still gets the green one. No flag, no badge.
 */
export function VerifiedBadge({ verified, badge, size = 16 }) {
  if (verified !== true) return null;
  const staff = badge === "staff";
  return (
    <NameBadge
      icon="verified"
      label={staff ? S.badgeStaff : S.badgeVerifiedUser}
      className={staff ? "text-gold" : "text-brand"}
      size={size}
    />
  );
}

/** A shield beside a place's name, so it is not taken for a person's (Android `FirmVerifiedBadge`). */
export function FirmVerifiedBadge({ verified, size = 16 }) {
  return verified === true ? (
    <NameBadge icon="verifiedUser" label={S.badgeVerifiedFirm} className="text-brand" size={size} />
  ) : null;
}

const NameBadge = ({ icon, label, className, size }) => (
  <span role="img" aria-label={label} title={label} className={`inline-flex shrink-0 ${className}`}>
    <Icon name={icon} size={size} />
  </span>
);

/** The light end of the ad's gold: the label's sheen and the ad card's border (Android AdGoldLight). */
export const AD_GOLD_LIGHT = "#E9C46A";

/**
 * «إعلان» on a firm the server put first in its category as an ad (`Firm.advertised`, Android
 * `AdBadge`): a filled gold pill with a star, so a paid place reads as special at a glance.
 */
export function AdBadge() {
  return (
    <span
      className="inline-flex items-center gap-[3px] rounded-full px-2 py-0.5 text-[11px] font-bold text-onGold whitespace-nowrap"
      style={{ background: `linear-gradient(to right, var(--color-gold), ${AD_GOLD_LIGHT})` }}
    >
      <Icon name="star" size={12} />
      {S.adTag}
    </span>
  );
}

/** @param {{ error: unknown, onRetry?: () => void }} props */
export function ErrorBanner({ error, onRetry }) {
  const action = errorAction(error);
  // Hide an action whose screen is behind a flag that is known to be off.
  const flagOn = useFlag(action?.needs ?? "");
  const actionAllowed = !action?.needs || flagOn !== false;
  if (!error) return null;
  return (
    <div className="mx-4 my-3 rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm" role="alert">
      {/* The server's Arabic message, or a generic one: never a technical (English) error text. */}
      <p className="text-bad">{error instanceof ApiError ? error.message || S.genericError : S.genericError}</p>
      {action && actionAllowed && (
        <Link to={action.to} className="mt-2 inline-block font-bold text-ink underline">
          {action.label}
        </Link>
      )}
      {onRetry && (
        <button onClick={onRetry} className="mt-2 font-bold text-ink underline">
          {S.retry}
        </button>
      )}
    </div>
  );
}

/** Empty or failed state (Android MessageBox): the faded logo mark, the message, and an optional retry. */
export function MessageBox({ text, onRetry = undefined }) {
  return (
    <div className="flex flex-col items-center py-10 px-6 text-center" role={onRetry ? "alert" : undefined}>
      <span className="opacity-25" aria-hidden="true">
        <BrandMark className="h-[72px] w-[72px] object-contain" />
      </span>
      <p className="mt-3 text-sm text-muted whitespace-pre-line">{text}</p>
      {onRetry && (
        <GhostButton type="button" className="mt-4 w-[180px]" onClick={onRetry}>
          {S.retry}
        </GhostButton>
      )}
    </div>
  );
}

export function SkeletonRows({ count = 5 }) {
  return (
    <div className="px-4 space-y-3 py-2" aria-label={S.loading}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-[72px] rounded-2xl bg-surface2 animate-pulse" />
      ))}
    </div>
  );
}

/** Category image from the API; no image or a failed load = the app logo. */
export function IconTile({ url, size = 48 }) {
  const src = assetUrl(url);
  return (
    <div
      className="rounded-xl bg-brand/10 grid place-items-center overflow-hidden shrink-0"
      style={{ width: size, height: size }}
    >
      <img
        src={src || asset("brand/mark_green.png")}
        alt=""
        loading="lazy"
        className={src ? "w-full h-full object-contain p-1" : "w-2/3 h-2/3 object-contain dark:hidden"}
        onError={(e) => (e.currentTarget.src = asset("brand/mark_green.png"))}
      />
      {!src && (
        <img src={asset("brand/mark_cream.png")} alt="" className="w-2/3 h-2/3 object-contain hidden dark:block" />
      )}
    </div>
  );
}

/**
 * A category image from the API, or the app mark when there is none or it fails (Android
 * CategoryImage). No background of its own: the filter chips draw it bare.
 */
export function CategoryImage({ url, size, className = "" }) {
  const src = assetUrl(url);
  const [failedSrc, setFailedSrc] = useState(null);
  return (
    <span
      className={`grid place-items-center overflow-hidden shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {src && failedSrc !== src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          className="w-full h-full object-contain p-[8%]"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <BrandMark className="w-2/3 h-2/3 object-contain" />
      )}
    </span>
  );
}

/**
 * A photo slot (Android PhotoOrMark): the app mark on `surface2` when there is no photo, while it
 * loads and when it fails, so a firm without photos still looks finished. `url` may be relative to
 * the API host. Fills its parent; `markFraction` is the mark's share of the shorter side.
 * `fit="contain"` shows the whole photo, and then drops the mark once it has loaded so it doesn't
 * show around the photo.
 */
export function PhotoOrMark({ url, markFraction = 0.42, className = "", onClick, label, fit = "cover" }) {
  const src = assetUrl(url);
  const [failedSrc, setFailedSrc] = useState(null);
  const [loadedSrc, setLoadedSrc] = useState(null);
  const whole = fit === "contain";
  const pct = `${Math.round(markFraction * 100)}%`;
  const body = (
    <>
      {!(whole && src && loadedSrc === src && failedSrc !== src) && (
        <BrandMark className="object-contain" style={{ width: pct, height: pct }} />
      )}
      {src && failedSrc !== src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          className={`absolute inset-0 w-full h-full ${whole ? "object-contain" : "object-cover"}`}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
        />
      )}
    </>
  );
  const cls = `relative grid place-items-center overflow-hidden bg-surface2 ${className}`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={label} className={cls}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/**
 * A firm card. `favorite` adds the heart at its end (Explore and Favorites; Home's featured row has
 * none, like Android's FirmTile). The heart is a sibling of the row's button, not inside it.
 */
export function FirmRow({ firm, onClick, favorite = false }) {
  return (
    <SurfaceCard className="flex items-center overflow-hidden">
      <button onClick={onClick} className="flex flex-1 min-w-0 items-center gap-3 p-3 text-start active:bg-surface2">
        <div className="size-12 shrink-0 rounded-xl overflow-hidden">
          <PhotoOrMark url={firmCover(firm)} className="size-full" markFraction={0.6} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            <p className="font-bold truncate">{firm.name}</p>
            <FirmVerifiedBadge verified={firm.verified} size={16} />
          </div>
          {firm.advertised ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <AdBadge />
              <FirmSubtitle firm={firm} />
            </div>
          ) : (
            <FirmSubtitle firm={firm} />
          )}
        </div>
      </button>
      {favorite && (
        <div className="pe-2">
          <FavoriteButton kind="firm" id={firm.id} server={firm.is_favorite} size={32} />
        </div>
      )}
    </SurfaceCard>
  );
}

/** "Category · address" on one line. The address keeps its own direction (most are English from the
    map), so a long one is cut at its end, not its start ("843V+MH4, El-Hor…", not "…6433510, Egypt"). */
export function FirmSubtitle({ firm }) {
  return (
    <p className="flex min-w-0 text-sm text-muted">
      <span className="shrink-0 max-w-[60%] truncate font-bold text-ink">{firm.category?.name}</span>
      {firm.address && (
        <>
          <span className="shrink-0 whitespace-pre"> · </span>
          <span dir="auto" className="min-w-0 truncate">
            {firm.address}
          </span>
        </>
      )}
    </p>
  );
}

export function NewsRow({ article, onClick, relative }) {
  return (
    <button onClick={onClick} className="w-full text-start">
      <SurfaceCard className="p-3 active:bg-surface2">
        <div className="flex items-center gap-3">
          <IconTile size={50} />
          <p className="flex-1 min-w-0 font-bold leading-snug line-clamp-2">
            {displayTitle(article.title, article.body)}
          </p>
        </div>
        {/* Without a title the body already leads as the title. */}
        {article.title?.trim() && article.body?.trim() && (
          <p className="text-sm text-muted mt-2 line-clamp-2">{article.body}</p>
        )}
        <p className="flex min-w-0 text-xs mt-2">
          {article.author?.name && (
            <>
              <span className="min-w-0 truncate font-bold text-ink">{article.author.name}</span>
              <span className="shrink-0 whitespace-pre text-muted"> · </span>
            </>
          )}
          <span className="shrink-0 text-muted">{relative}</span>
        </p>
      </SurfaceCard>
    </button>
  );
}

/** `selected` is one value, or an array of values when several chips can be on at once (Explore's
    filter). `scrollToSelected` brings the first selected chip into view when the selection changes.
    An item's optional `icon` (a node) leads its label, as on Explore's category chips. */
export function FilterChipsRow({ items, selected, onSelect, scrollToSelected = false, minTouchTarget = false }) {
  const row = useRef(null);
  const selectionKey = JSON.stringify(selected ?? null);
  useEffect(() => {
    if (!scrollToSelected) return;
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [scrollToSelected, selectionKey, items.length]);
  return (
    // minTouchTarget (Android's): 41-high chips (12px labels) centred in a 48-high row, as on the menu.
    <div ref={row} className={`flex gap-2 overflow-x-auto no-scrollbar px-4 ${minTouchTarget ? "py-[3.5px]" : "py-2"}`}>
      {items.map((it) => {
        // An item with `node` is drawn as given (e.g. Explore's food link after «الكل»), never selected.
        if (it.node) return <Fragment key={it.key}>{it.node}</Fragment>;
        const on = Array.isArray(selected) ? selected.includes(it.value) : it.value === selected;
        return (
          <button
            type="button"
            key={String(it.value)}
            aria-pressed={on}
            onClick={() => onSelect(it.value)}
            className={`shrink-0 px-3.5 rounded-full font-bold flex items-center gap-1.5 ${
              minTouchTarget ? "h-[41px] text-xs" : "h-9 text-[13px]"
            } ${on ? "bg-primary text-onPrimary" : "bg-surface2 text-muted"}`}
          >
            {it.icon}
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The design system's search field (Android SearchField / SearchPill): a 50-high pill on `surface`
 * with a line border (primary while focused), a search icon, and a clear button once there is text.
 * `aria-label` names the field for screen readers when the placeholder is only an example.
 * Text fields are never under 16px (text-base): iOS zooms the page in on a tap on a smaller one.
 * @param {{ value?: string, onChange?: (v: string) => void, placeholder?: string, autoFocus?: boolean,
 *   onClick?: () => void, readOnly?: boolean, "aria-label"?: string }} props
 */
export function SearchPill({ value, onChange, placeholder, autoFocus, onClick, readOnly, "aria-label": ariaLabel }) {
  const canClear = !readOnly && !!onChange && !!value;
  return (
    <label
      className={`flex items-center gap-2 h-[50px] rounded-full bg-surface border border-line focus-within:border-primary ps-4 ${canClear ? "pe-1" : "pe-4"} text-muted`}
      onClick={onClick}
    >
      <Icon name="search" size={20} />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoFocus={autoFocus}
        readOnly={readOnly}
        enterKeyHint="search"
        className="flex-1 min-w-0 bg-transparent outline-hidden text-ink placeholder:text-muted text-base [&::-webkit-search-cancel-button]:appearance-none"
      />
      {canClear && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label={S.clearSearch}
          className="size-10 shrink-0 grid place-items-center rounded-full active:bg-surface2"
        >
          <Icon name="close" size={20} />
        </button>
      )}
    </label>
  );
}

/** Small muted label above a field (Android FieldLabel / FormField's label: labelMedium, muted). */
export function FieldLabel({ children, htmlFor = undefined }) {
  const className = "compose-small block text-xs font-semibold text-muted mb-1";
  return htmlFor ? (
    <label htmlFor={htmlFor} className={className}>
      {children}
    </label>
  ) : (
    <span className={className}>{children}</span>
  );
}

// Android FormField's OutlinedTextField: 56 high, 12 rounded, surface2 fill, a line border that turns
// primary (2dp) when focused and bad on an error. The text stays 16px so iOS doesn't zoom in on focus.
const fieldBox = (error) =>
  `w-full rounded-xl bg-surface2 text-ink text-base outline-hidden border placeholder:text-muted/60 ${
    error
      ? "border-bad ring-1 ring-inset ring-bad"
      : "border-line focus:border-primary focus:ring-1 focus:ring-inset focus:ring-primary"
  }`;

function FieldError({ id, error }) {
  if (!error) return null;
  return (
    <span id={id} className="block text-xs text-bad mt-1 px-4">
      {error}
    </span>
  );
}

/**
 * Android FormField: a muted label above the field. `type="password"` adds Android's «إظهار» / «إخفاء»
 * text button inside the field. Placeholders are shown faded, as on Android.
 */
export function FormField({ label, error, type = "text", className = "", ...props }) {
  const id = useId();
  const errorId = `${id}-error`;
  const [visible, setVisible] = useState(false);
  const password = type === "password";
  return (
    <div className={className}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="relative">
        <input
          {...props}
          id={id}
          type={password && visible ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className={`h-14 px-4 ${password ? "pe-20" : ""} ${fieldBox(error)}`}
        />
        {password && (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-pressed={visible}
            className="absolute inset-y-0 inset-e-1 my-auto h-10 px-3 rounded-full text-sm font-bold text-brand active:bg-line/40"
          >
            {visible ? S.hidePassword : S.showPassword}
          </button>
        )}
      </div>
      <FieldError id={errorId} error={error} />
    </div>
  );
}

/** Android FormField(multiline): the same field, at least three lines high. */
export function TextArea({ label, error, rows = 5, ...props }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <textarea
        rows={rows}
        {...props}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={`block px-4 py-4 resize-y leading-relaxed ${fieldBox(error)}`}
      />
      <FieldError id={errorId} error={error} />
    </div>
  );
}

/** Segmented control (Android Segmented). */
export function Segmented({ options, selected, onSelect }) {
  return (
    <div role="group" className="inline-flex rounded-xl bg-surface2 border border-line p-0.5 gap-0.5">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          aria-pressed={selected === o.value}
          onClick={() => onSelect(o.value)}
          className={`h-9 px-4 rounded-lg text-sm font-bold ${selected === o.value ? "bg-primary text-onPrimary" : "text-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SwitchRow({ label, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className="font-semibold">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative w-12 h-7 rounded-full transition-colors ${checked ? "bg-primary" : "bg-line"}`}
      >
        <span
          className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow-sm transition-all ${checked ? "inset-s-[22px]" : "inset-s-0.5"}`}
        />
      </button>
    </div>
  );
}

export function CheckLine({ children }) {
  return (
    <div className="flex items-center gap-1.5 text-sm text-muted">
      <Icon name="check" size={16} className="text-ok shrink-0" />
      <span>{children}</span>
    </div>
  );
}

/** The first letter of a name on brand green: a rounded square, or a circle with `round`. */
export function LetterAvatar({ name, size = 56, round = false }) {
  return (
    <div
      className="bg-primary text-onPrimary grid place-items-center font-black shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.42, borderRadius: round ? "50%" : size * 0.28 }}
    >
      {(name || "?").trim()[0]}
    </div>
  );
}

/** Confirm dialog. `danger` paints the confirm button red (delete, logout). */
/**
 * The backdrop and panel shared by Dialog and AlertBox: role=dialog, focus kept inside, Escape closes.
 * `sheet`: a bottom sheet (Android ModalBottomSheet) instead of a centred dialog: the drag handle on top
 * and no close button, like Android. It closes with Escape, a tap on the backdrop, or (touch) a pull
 * down. `labelledBy`: the id of the heading that names it, when it draws its own instead of `title`;
 * such a sheet also lays out its own padding (a scrolling body with a fixed footer), while a titled
 * sheet gets the dialog's padding.
 *
 * @param {{ title?: string, lead?: import("react").ReactNode, onClose: () => void, className?: string,
 *   sheet?: boolean, labelledBy?: string, children?: import("react").ReactNode }} props
 */
export function Modal({ title, lead, onClose, className = "", sheet = false, labelledBy = undefined, children }) {
  const ref = useModal(onClose);
  useSwipeToClose(ref, onClose, sheet);
  const titleId = useId();
  return (
    <div
      className={`fixed inset-0 z-50 bg-black/50 grid ${sheet ? "items-end justify-items-center" : "place-items-center p-6"}`}
      onClick={onClose}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : labelledBy}
        tabIndex={-1}
        className={`w-full bg-surface outline-hidden ${
          !sheet
            ? "max-w-sm rounded-2xl p-5"
            : labelledBy
              ? "max-w-xl rounded-t-3xl max-h-[92vh] flex flex-col pb-safe"
              : "max-w-xl rounded-t-3xl max-h-[92vh] overflow-y-auto px-6 pb-[calc(1rem+env(safe-area-inset-bottom))]"
        } ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {sheet && <SheetHandle />}
        {lead}
        {title && (
          <h3 id={titleId} className="text-lg font-bold">
            {title}
          </h3>
        )}
        {children}
      </div>
    </div>
  );
}

/** Material's bottom-sheet drag handle (BottomSheetDefaults.DragHandle: 32×4, 22 above and below). */
function SheetHandle() {
  return (
    <div className="shrink-0 py-[22px]" data-testid="sheet-handle" aria-hidden="true">
      <div className="mx-auto h-1 w-8 rounded-full bg-line" />
    </div>
  );
}

/** @param {{ title?: string, body?: string, confirm: string, onConfirm: () => void, onCancel: () => void, cancelLabel?: string | null, danger?: boolean, busy?: boolean, children?: import("react").ReactNode }} props */
export function Dialog({ title, body, confirm, onConfirm, onCancel, cancelLabel = S.cancel, danger, busy, children }) {
  return (
    <Modal title={title} onClose={onCancel}>
      {body && <p className="text-muted mt-2 leading-relaxed">{body}</p>}
      {children}
      <div className="flex gap-2 mt-5">
        {danger ? (
          <DangerButton className="flex-1" onClick={onConfirm} disabled={busy}>
            {confirm}
          </DangerButton>
        ) : (
          <GoldButton className="flex-1" onClick={onConfirm} disabled={busy}>
            {confirm}
          </GoldButton>
        )}
        {onCancel && (
          <GhostButton className="flex-1" onClick={onCancel}>
            {cancelLabel}
          </GhostButton>
        )}
      </div>
    </Modal>
  );
}

/** @param {{ title?: string, body?: string, onClose: () => void, children?: import("react").ReactNode }} props */
export function AlertBox({ title, body, onClose, children }) {
  return (
    <Modal title={title} lead={children} onClose={onClose} className="text-center">
      {body && <p className="text-muted mt-2 leading-relaxed whitespace-pre-line">{body}</p>}
      <GoldButton className="w-full mt-5" onClick={onClose}>
        {S.ok}
      </GoldButton>
    </Modal>
  );
}

/** Form page shell: title bar, fields, save button (Android AdminFormScaffold). */
export function FormPage({
  title,
  loading,
  loadError,
  onRetry,
  error,
  submitting,
  onSave,
  saveLabel = S.save,
  busyLabel = S.loading,
  children,
  extra,
}) {
  return (
    <div className="pb-28">
      <ScreenTitle title={title} />
      {loading ? (
        <SkeletonRows count={4} />
      ) : loadError ? (
        <ErrorBanner error={loadError} onRetry={onRetry} />
      ) : (
        <form
          className="px-4 pt-4 space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            onSave();
          }}
        >
          {children}
          <ErrorBanner error={error} />
          <GoldButton type="submit" disabled={submitting} className="w-full">
            {submitting ? busyLabel : saveLabel}
          </GoldButton>
          {extra}
        </form>
      )}
    </div>
  );
}

/** The logo with the «أجهور الكبرى / تطبيق القرية» wordmark (Android BrandLogo): sign-in, guest profile, about. */
export function BrandLogo({ className = "h-28" }) {
  return (
    <>
      <img src={asset("brand/logo_green.png")} alt="" className={`${className} w-auto dark:hidden`} />
      <img src={asset("brand/logo_cream.png")} alt="" className={`${className} w-auto hidden dark:block`} />
    </>
  );
}

/** The logo mark: green on light pages, cream on dark ones (Android BrandMark). */
/** The logo mark: green on light pages, cream on dark ones (Android BrandMark). */
export function BrandMark({ className = "h-10", style = undefined }) {
  return (
    <>
      <img src={asset("brand/mark_green.png")} alt="" style={style} className={`${className} dark:hidden`} />
      <img src={asset("brand/mark_cream.png")} alt="" style={style} className={`${className} hidden dark:block`} />
    </>
  );
}
