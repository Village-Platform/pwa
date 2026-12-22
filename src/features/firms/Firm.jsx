import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { useLoad, useShare } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { useFoodFlags } from "../../lib/food/flags";
import { menuPath } from "../food/Cart.jsx";
import { firmStatusLabel, firmStatusTone, whatsappUrl } from "../../lib/format";
import { directionsUrl, mapShareUrl, placeUrl } from "../../lib/mapLinks";
import { S } from "../../lib/strings";
import { deepLink, firmShareText, shareSignature } from "../../lib/shareTexts";
import Icon from "../../components/Icon.jsx";
import FavoriteButton from "../../components/FavoriteButton";
import { track } from "../../lib/analytics";
import LinkifiedText from "../../components/LinkifiedText";
import { recordPositive } from "../../lib/supportPrompt";
import ReviewControls from "../../components/ReviewControls.jsx";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import { canDelete, canEdit } from "../../lib/access";
import { toast } from "../../components/Toast.jsx";
import {
  Badge,
  ErrorBanner,
  FirmVerifiedBadge,
  GhostButton,
  GoldButton,
  PhotoOrMark,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
  VerifiedBadge,
} from "../../components/ui.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import ImageViewer from "../../components/ImageViewer";
import { WHATSAPP_GREEN } from "../../components/FirmCard.jsx";
import MapPreview from "../../components/map/MapPreview";
import { FirmStatusLine, FirmWeekHours } from "../../components/FirmHours.jsx";
import { hasStructuredHours, weekFrom } from "../../lib/firmHours";

/**
 * Which controls to show. The server sends them in `can` (its FirmPolicy); without it, the same
 * fallback as Android's FirmAccess: owner or super admin edit / delete, only the super admin moderates.
 * A UI hint only: the server still decides every request.
 */
function access(firm, user) {
  const isAdmin = user?.role === "super_admin";
  return {
    edit: canEdit(firm, user) || (firm.can?.update == null && isAdmin),
    destroy: canDelete(firm, user) || (firm.can?.destroy == null && isAdmin),
    moderate: firm.can?.moderate ?? isAdmin,
    // Only the server says so (no fallback): a reviewer may approve or reject what is pending.
    review: firm.can?.review ?? false,
  };
}

/** Firm page: anyone can read it; owners and reviewers also get the controls `can` allows. */
export default function Firm() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useSession();
  const food = useFoodFlags();
  const { data: loaded, error, loading, reload } = useLoad(() => Api.firm(id).then((r) => r.data), [id, user?.id]);
  const shareFirm = useShare();
  const [override, setOverride] = useState(null); // firm after approve / suspend
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);
  const [viewerStart, setViewerStart] = useState(null);
  const firm = override?.id === loaded?.id ? override : loaded;
  const [page, setPage] = useState(0);

  if (!firm) {
    return (
      <div>
        <ScreenTitle title="" />
        {loading ? <SkeletonRows count={3} /> : <ErrorBanner error={error} onRetry={reload} />}
      </div>
    );
  }

  const photos = firm.attachments ?? [];
  const phone = firm.phone?.trim() || null;
  const wa = firm.whatsapp?.trim() || phone;
  const hasCoords = firm.latitude != null && firm.longitude != null;
  // Structured hours (FirmHour) first: the server's status line and the week, today highlighted.
  // Otherwise the old free-text hours.
  const structured = hasStructuredHours(firm);
  const hoursText = (structured && firm.status_text?.trim()) || firm.working_hours?.trim() || null;
  const week = !firm.is_24h && firm.hours?.length ? weekFrom(firm.hours) : null;
  const share = () =>
    shareFirm({
      title: firm.name,
      text: firmShareText(
        {
          name: firm.name,
          category: firm.category?.name,
          address: firm.address,
          phone: firm.phone,
          mapsLink: hasCoords ? mapShareUrl(firm.latitude, firm.longitude) : null,
        },
        shareSignature(deepLink(`firms/${firm.id}`)),
      ),
      contentType: "firm",
      id: firm.id,
    });
  const copy = (text) => {
    // Inside the click handler, so it counts as a user gesture (needed on iOS).
    navigator.clipboard?.writeText(text).then(
      () => toast(S.copied),
      () => {},
    );
  };
  const trackMap = () => track("contact_firm", { method: "map", firm_id: firm.id });
  const can = access(firm, user);
  const back = () => (history.length > 1 ? nav(-1) : nav("/"));
  const remove = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await Api.deleteFirm(firm.id);
      recordPositive();
      toast(S.firmDeleted);
      back();
    } catch (e) {
      setDeleteError(e);
      setDeleting(false);
    }
  };

  return (
    <div className="pb-10">
      {/* Gallery header (Android FirmDetailScreen): the firm's photos, swiped, or the app mark on a soft
          surface when it has none; back, share, heart and the owner's ⋮ on top. */}
      <div className="relative h-[300px] bg-surface2">
        {/* Stops short of the content card, which overlaps the bottom 20px, so no photo is hidden. */}
        <div className="absolute inset-x-0 top-0 bottom-5">
          <Gallery photos={photos} page={page} onPage={setPage} onOpen={setViewerStart} />
        </div>
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 p-3 pt-safe">
          <Overlay onClick={back} label={S.back} icon="back" />
          <div className="flex-1" />
          <Overlay onClick={share} label={S.share} icon="share" />
          <FavoriteButton kind="firm" id={firm.id} server={firm.is_favorite} overPhoto />
          <OwnerItemMenu
            overPhoto
            label={S.manageFirm}
            deleteTitle={S.deleteFirmTitle}
            deleteBody={S.deleteFirmBody(firm.name)}
            onEdit={can.edit ? () => nav(`/firms/${firm.id}/edit`) : null}
            onDelete={can.destroy ? remove : null}
            busy={deleting}
          />
        </div>
        {photos.length > 1 && (
          <>
            <div className="absolute bottom-7 inset-x-0 flex justify-center pointer-events-none">
              <div className="flex gap-[5px] rounded-full bg-black/55 px-2 py-1.5">
                {photos.map((p, i) => (
                  <span
                    key={p.id}
                    className={`h-1.5 rounded-full bg-white ${i === page ? "w-[18px]" : "w-1.5 opacity-55"}`}
                  />
                ))}
              </div>
            </div>
            <span className="absolute bottom-7 start-3.5 rounded-[10px] bg-black/55 px-[9px] py-0.5 text-xs text-white pointer-events-none">
              {S.imageCounter(page + 1, photos.length)}
            </span>
          </>
        )}
      </div>

      <div className="-mt-5 relative rounded-t-3xl bg-page pt-[18px] pb-3 space-y-3.5">
        {photos.length > 1 && <Thumbs photos={photos} page={page} onPick={setPage} />}
        <div className="px-4 space-y-3.5">
          <ErrorBanner error={deleteError} />
          {firm.status !== "active" && <Badge tone={firmStatusTone(firm.status)}>{firmStatusLabel(firm, S)}</Badge>}
          {/* Only the owner and reviewers can open a firm that is not active, so only they see this. */}
          {firm.status !== "active" && firm.rejection_reason && (
            <p className="rounded-xl bg-bad/10 p-3 text-sm text-bad">
              <span className="font-bold">{S.rejectReason}: </span>
              {firm.rejection_reason}
            </p>
          )}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <h1 className="text-2xl font-extrabold">{firm.name}</h1>
              <FirmVerifiedBadge verified={firm.verified} size={22} />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              {firm.category?.name && <Badge tone="gray">{firm.category.name}</Badge>}
              {/* «مفتوح · بيقفل ١٢ بالليل» from the owner's hours (the server decides). */}
              <FirmStatusLine firm={firm} className="min-w-0" />
            </div>
          </div>

          <div className="flex gap-2">
            <ContactButton
              primary
              icon="phone"
              label={S.call}
              href={phone && `tel:${phone}`}
              onClick={() => track("contact_firm", { method: "call", firm_id: firm.id })}
              className="flex-[1.4]"
            />
            <ContactButton
              icon="whatsapp"
              label={S.whatsapp}
              href={wa && whatsappUrl(wa)}
              onClick={() => track("contact_firm", { method: "whatsapp", firm_id: firm.id })}
              tint={WHATSAPP_GREEN}
            />
            <ContactButton
              icon="directions"
              label={S.directions}
              href={hasCoords && directionsUrl(firm.latitude, firm.longitude)}
              onClick={trackMap}
            />
          </div>

          {/* A firm linked to a food delivery restaurant, while food is on (an unknown config shows nothing). */}
          {firm.food_restaurant_slug && food.tab === true && (
            <GoldButton
              className="w-full"
              onClick={() => {
                track("food_opened", { entry: "firm", firm_id: firm.id });
                nav(menuPath(firm.food_restaurant_slug));
              }}
            >
              {food.ordering === true ? S.firmOrderFood : S.firmSeeMenu}
            </GoldButton>
          )}

          {/* Address and phone are left out when missing; the hours say so, since people ask. */}
          <SurfaceCard className="divide-y divide-line">
            {firm.address?.trim() && (
              <InfoItem icon="place" label={S.address} value={firm.address.trim()} onCopy={copy} />
            )}
            <div>
              <InfoItem icon="clock" label={S.workingHours} value={hoursText || S.noWorkingHours} muted={!hoursText} />
              {week && <FirmWeekHours days={week} className="ps-12 pe-3.5 pb-3 -mt-1" />}
            </div>
            {phone && <InfoItem icon="phoneAndroid" label={S.phone} value={phone} ltr onCopy={copy} />}
          </SurfaceCard>

          {firm.description?.trim() && (
            <section className="space-y-2">
              <h2 className="font-bold">{S.aboutFirm}</h2>
              <SurfaceCard className="p-4">
                <LinkifiedText text={firm.description} className="leading-relaxed whitespace-pre-line" />
              </SurfaceCard>
            </section>
          )}

          {hasCoords && (
            <section className="space-y-2">
              <h2 className="font-bold">{S.location}</h2>
              <MapPreview
                latitude={firm.latitude}
                longitude={firm.longitude}
                title={firm.name}
                onOpen={() => {
                  trackMap();
                  window.open(placeUrl(firm.latitude, firm.longitude), "_blank", "noopener");
                }}
              />
            </section>
          )}

          {/* Staff-owned firms have no owner card (owner null). */}
          {firm.owner && <OwnerCard owner={firm.owner} onClick={() => nav(`/users/${firm.owner.id}`)} />}

          {can.review && firm.status === "pending" && (
            <>
              <hr className="border-line" />
              <div className="space-y-2">
                <h2 className="font-bold">{S.reviewFirmTitle}</h2>
                <ReviewControls kind="firm" id={firm.id} onChanged={(f) => setOverride(f)} />
              </div>
            </>
          )}

          {can.moderate && (
            <>
              <hr className="border-line" />
              <ManageControls firm={firm} onChanged={(f) => setOverride(f)} />
            </>
          )}
        </div>
      </div>
      {viewerStart != null && (
        <ImageViewer urls={photos.map((p) => p.url)} start={viewerStart} onClose={() => setViewerStart(null)} />
      )}
    </div>
  );
}

/** Super-admin approve / suspend, kept apart so a failed request shows its error under the button. */
function ManageControls({ firm, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onChanged((await Api.setFirmStatus(firm.id, firm.status === "active" ? "suspended" : "active")).data);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <h2 className="font-bold">{S.manageFirm}</h2>
      <GhostButton className="w-full" disabled={busy} onClick={toggle}>
        {firm.status === "active" ? S.suspend : S.approve}
      </GhostButton>
      <ErrorBanner error={error} />
    </div>
  );
}

/** «صاحب المنشأة»: the owner's avatar, name and badge; opens their public profile. */
function OwnerCard({ owner, onClick }) {
  return (
    <div className="space-y-2">
      <h2 className="font-bold">{S.ownerSection}</h2>
      <button type="button" onClick={onClick} className="w-full text-start">
        <SurfaceCard className="flex items-center gap-3 p-3 active:bg-surface2">
          <UserAvatar user={owner} size={46} round />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="font-bold truncate">{owner.name}</p>
              <VerifiedBadge verified={owner.verified} />
            </div>
            <p className="text-sm text-brand">{S.viewProfile}</p>
          </div>
          <Icon name="chevron" className="text-muted" />
        </SurfaceCard>
      </button>
    </div>
  );
}

/** Round button drawn over the header photo, dark enough to read on any part of the image. */
function Overlay({ onClick, label, icon }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="w-10 h-10 rounded-full bg-black/35 text-white grid place-items-center backdrop-blur-sm"
    >
      <Icon name={icon} />
    </button>
  );
}

/**
 * The firm's photos side by side, one per screen width, swiped with scroll snapping (Android
 * HorizontalPager); a tap opens the full-screen viewer. No photos: the app mark on `surface2`.
 */
function Gallery({ photos, page, onPage, onOpen }) {
  const pager = useRef(null);
  const shown = useRef(page);
  // A thumbnail tap moves the pager; a swipe moves the thumbnails (through onPage).
  useEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    pager.current?.children[page]?.scrollIntoView?.({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [page]);
  if (!photos.length) return <PhotoOrMark markFraction={0.4} className="size-full" />;
  return (
    <div
      ref={pager}
      className="size-full flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
      onScroll={(e) => {
        const el = e.currentTarget;
        if (!el.clientWidth) return;
        const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
        if (i !== shown.current) {
          shown.current = i;
          onPage(i);
        }
      }}
    >
      {photos.map((p, i) => (
        <PhotoOrMark
          key={p.id}
          url={p.url}
          onClick={() => onOpen(i)}
          label={S.viewPhoto}
          fit="contain"
          className="w-full h-full shrink-0 snap-center"
        />
      ))}
    </div>
  );
}

/** Thumbnails under the gallery when there is more than one photo; the current one has a green ring. */
function Thumbs({ photos, page, onPick }) {
  return (
    <div className="flex gap-2 overflow-x-auto no-scrollbar px-4">
      {photos.map((p, i) => {
        const on = i === page;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onPick(i)}
            aria-label={S.imageCounter(i + 1, photos.length)}
            aria-pressed={on}
            className={`size-[58px] shrink-0 rounded-xl ${on ? "border-[2.5px] border-primary p-[3px]" : ""}`}
          >
            <PhotoOrMark
              url={p.url}
              markFraction={0.5}
              className={`size-full ${on ? "rounded-[9px]" : "rounded-xl"}`}
            />
          </button>
        );
      })}
    </div>
  );
}

/**
 * Call (filled green, the main action), WhatsApp and directions (outlined). Greyed and inert when the
 * firm has no such data (Android ContactButton).
 */
function ContactButton({ icon, label, href, onClick, primary = false, tint, className = "flex-1" }) {
  const base = `h-[50px] min-w-0 flex items-center justify-center gap-1.5 rounded-[14px] text-sm font-bold ${className}`;
  if (!href) {
    return (
      <span aria-disabled="true" className={`${base} bg-surface border border-line text-muted`}>
        <Icon name={icon} size={20} className="text-line" />
        {label}
      </span>
    );
  }
  return (
    <a
      href={href}
      onClick={onClick}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noreferrer"
      className={`${base} ${primary ? "bg-primary text-onPrimary" : "bg-surface border border-line text-ink active:bg-surface2"}`}
    >
      <span
        className={primary ? undefined : tint ? undefined : "text-brand"}
        style={tint ? { color: tint } : undefined}
      >
        <Icon name={icon} size={20} />
      </span>
      {label}
    </a>
  );
}

/** One row of the info card: icon, a small label, the value, and a copy button when given one. */
function InfoItem({ icon, label, value, muted = false, ltr = false, onCopy }) {
  return (
    <div className="flex items-start gap-3 px-3.5 py-3">
      <Icon name={icon} size={22} className="text-brand" />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className={`text-sm ${muted ? "text-muted" : "text-ink"}`}>
          <span dir={ltr ? "ltr" : "auto"}>{value}</span>
        </p>
      </div>
      {onCopy && (
        <button
          type="button"
          onClick={() => onCopy(value)}
          aria-label={S.copy}
          className="size-9 -my-1.5 shrink-0 grid place-items-center rounded-full text-muted active:bg-surface2"
        >
          <Icon name="copy" size={18} />
        </button>
      )}
    </div>
  );
}
