import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { assetUrl } from "../../api/client";
import { track } from "../../lib/analytics";
import { arabicNumber, relativeTime } from "../../lib/format";
import { useLoad, useShare } from "../../lib/hooks";
import { shareSignature, shareUrl, withSignature } from "../../lib/shareTexts";
import {
  dealLabel,
  formatMonthYear,
  isRealEstate,
  listingCountLabel,
  listingTitle,
  priceOf,
  priceSpokenOf,
  MY_LISTINGS_PATH,
  whatsappMessageUrl,
} from "../../lib/market";
import { useRequireUser } from "../../lib/requireUser";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { recordPositive } from "../../lib/supportPrompt";
import FavoriteButton from "../../components/FavoriteButton";
import Icon from "../../components/Icon.jsx";
import ImageViewer from "../../components/ImageViewer";
import LinkifiedText from "../../components/LinkifiedText";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import { toast } from "../../components/Toast.jsx";
import {
  Badge,
  ErrorBanner,
  GoldButton,
  LetterAvatar,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
  VerifiedBadge,
} from "../../components/ui.jsx";
import ReportSheet from "./ReportSheet.jsx";

// The owner may edit a listing in these states (Android ListingDetailScreen).
const EDITABLE = ["active", "expired", "rejected", "rented"];

/**
 * What the viewer may do. The server sends `can` (ListingPolicy); without it (older servers) `mine`
 * decides, like Android. A UI hint only: the server still decides every request.
 */
function access(listing, user) {
  const can = listing.can ?? {};
  const mine = !!user && listing.mine;
  return {
    mine,
    edit: !!user && (can.update ?? mine) && EDITABLE.includes(listing.status),
    destroy: !!user && (can.destroy ?? mine),
    // Guests see it too (they are asked to sign in first); never on your own listing.
    report: !mine && (!user || (can.report ?? true)),
  };
}

/** A listing's page (Android ListingDetailScreen): photos, details, seller, and how to reach them. */
export default function Listing() {
  const { id } = useParams();
  const nav = useNavigate();
  const { user } = useSession();
  // Reloads after signing in: the seller's contact only comes to signed-in users.
  const { data: listing, error, loading, reload } = useLoad(() => Api.listing(id).then((r) => r.data), [id, user?.id]);
  const share = useShare();
  const requireUser = useRequireUser();
  const [reporting, setReporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  // Once per listing opened.
  const viewed = useRef(null);
  useEffect(() => {
    if (!listing || viewed.current === listing.id) return;
    viewed.current = listing.id;
    track("listing_viewed", { listing_id: listing.id, category_id: listing.category?.id });
  }, [listing]);

  const back = () => (history.length > 1 ? nav(-1) : nav("/market"));

  if (!listing) {
    return (
      <div>
        <ScreenTitle title="" />
        {loading ? <SkeletonRows count={3} /> : <ErrorBanner error={error} onRetry={reload} />}
      </div>
    );
  }

  const title = listingTitle(listing.title, listing.description || listing.category?.name);
  const can = access(listing, user);
  const realEstate = isRealEstate(listing);
  const price = priceOf(listing, { withNote: false }) || S.priceType.negotiable;
  const meta = [relativeTime(listing.created_at), listing.location_area?.trim(), listing.location_note?.trim()]
    .filter(Boolean)
    .join(" · ");
  const contactEvent = (channel) =>
    track("listing_contact", { listing_id: listing.id, category_id: listing.category?.id, channel });

  const remove = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await Api.deleteListing(listing.id);
      recordPositive();
      toast(S.listingDeleted);
      back();
    } catch (e) {
      setDeleteError(e);
      setDeleting(false);
    }
  };

  return (
    <div className="pb-28">
      <PhotoHeader
        images={listing.images ?? []}
        onBack={back}
        actions={
          <>
            {!can.mine && <FavoriteButton kind="listing" id={listing.id} server={listing.is_favorite} overPhoto />}
            <Overlay
              onClick={() =>
                share({
                  title,
                  text: withSignature(
                    [title, priceOf(listing)].join("\n"),
                    shareSignature(shareUrl(`market/${listing.id}`)),
                  ),
                  contentType: "listing",
                  id: listing.id,
                })
              }
              label={S.share}
              icon="share"
            />
            <OwnerItemMenu
              overPhoto
              label={S.listingsMore}
              deleteTitle={S.listingsDeleteTitle}
              deleteBody={S.listingsDeleteBody(title)}
              onEdit={can.edit ? () => nav(`/market/${listing.id}/edit`) : null}
              onDelete={can.destroy ? remove : null}
              busy={deleting}
            />
          </>
        }
      />

      <div className="px-5 pt-4 space-y-4">
        <ErrorBanner error={deleteError} />
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{listing.category?.name}</Badge>
            {realEstate && <Badge tone="gray">{dealLabel(listing.deal_type)}</Badge>}
            {realEstate && listing.is_inspected && <Badge tone="green">{S.realEstate.inspected}</Badge>}
            {!realEstate && listing.condition && S.condition[listing.condition] && (
              <Badge tone="gray">{S.condition[listing.condition]}</Badge>
            )}
            {can.mine && listing.status !== "active" && S.listingStatus[listing.status] && (
              <Badge tone="gold">{S.listingStatus[listing.status]}</Badge>
            )}
          </div>
          <h1 className="text-[22px] leading-snug font-extrabold">{title}</h1>
          <p className="flex items-end gap-2.5">
            {/* Read out as «٤٥٠٠ جنيه، قابل للتفاوض», not the short sign. */}
            <span className="sr-only">{priceSpokenOf(listing)}</span>
            <span
              aria-hidden="true"
              className={`${realEstate ? "text-xl leading-7" : "text-[26px] leading-8"} font-extrabold text-brand`}
            >
              {price}
            </span>
            {!realEstate && listing.price_type === "negotiable" && listing.price != null && (
              <span aria-hidden="true" className="text-[13px] text-muted pb-1">
                {S.priceType.negotiable}
              </span>
            )}
          </p>
          {meta && <p className="text-[13px] text-muted">{meta}</p>}
        </div>

        {realEstate && <RealEstateDetails listing={listing} />}

        {listing.description?.trim() && (
          <section className="space-y-1.5">
            <h2 className="font-bold">{S.listingDescription}</h2>
            <LinkifiedText text={listing.description} className="leading-relaxed whitespace-pre-line" />
          </section>
        )}

        {listing.seller && <SellerCard seller={listing.seller} onClick={() => nav(`/users/${listing.seller.id}`)} />}

        <p className="flex items-start gap-2.5 rounded-2xl bg-brand/10 p-3.5 text-sm leading-relaxed">
          <Icon name="shield" size={20} className="text-brand mt-0.5" />
          {S.listingSafetyNote}
        </p>

        {can.report && (
          <button
            type="button"
            onClick={() => requireUser(S.listingLoginToReport, () => setReporting(true))}
            className="flex items-center gap-2 min-h-12 text-sm font-bold text-bad"
          >
            <Icon name="flag" size={20} />
            {S.listingReport}
          </button>
        )}
      </div>

      <ContactBar
        mine={can.mine}
        contact={listing.contact}
        title={title}
        onManage={() => nav(MY_LISTINGS_PATH)}
        onGuest={() => requireUser(S.listingLoginToContact, () => {})}
        onContact={contactEvent}
      />

      {reporting && <ReportSheet listingId={listing.id} onClose={() => setReporting(false)} />}
    </div>
  );
}

/**
 * The 290px photo pager: swipe between photos (CSS scroll snap), page dots, tap for the full-screen
 * viewer. The back button and `actions` sit on top. No photos: a picture icon and a note.
 */
function PhotoHeader({ images, onBack, actions }) {
  const [index, setIndex] = useState(0);
  const [viewing, setViewing] = useState(null);
  const n = images.length;
  return (
    <div className="relative h-[290px] bg-surface2">
      {n > 0 ? (
        <div
          // Left to right whatever the page direction, so the page index is scrollLeft / width.
          dir="ltr"
          className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.clientWidth) setIndex(Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
          }}
        >
          {images.map((img, i) => (
            <button
              key={img.id ?? i}
              type="button"
              onClick={() => setViewing(i)}
              aria-label={S.listingPhoto(arabicNumber(i + 1), arabicNumber(n))}
              className="w-full h-full shrink-0 snap-center"
            >
              <img src={assetUrl(img.url) ?? undefined} alt="" className="w-full h-full object-contain" />
            </button>
          ))}
        </div>
      ) : (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 text-muted">
          <Icon name="image" size={40} />
          <span className="text-sm">{S.listingNoPhoto}</span>
        </div>
      )}
      <div className="absolute inset-x-0 top-0 h-24 bg-linear-to-b from-black/40 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 top-0 flex justify-between p-3 pt-safe">
        <Overlay onClick={onBack} label={S.listingBackToMarket} icon="back" />
        <div className="flex gap-2">{actions}</div>
      </div>
      {n > 1 && (
        <div
          dir="ltr"
          className="absolute bottom-3 inset-x-0 flex justify-center pointer-events-none"
          aria-hidden="true"
        >
          <div className="flex gap-1.5 rounded-full bg-black/55 px-2 py-1.5">
            {images.map((img, i) => (
              <span
                key={img.id ?? i}
                className={`h-1.5 rounded-full bg-white transition-all ${i === index ? "w-[18px]" : "w-1.5 opacity-40"}`}
              />
            ))}
          </div>
        </div>
      )}
      {viewing != null && (
        <ImageViewer urls={images.map((img) => img.url)} start={viewing} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

/**
 * The property's facts (Android ListingDetailScreen's real estate card): the area in every unit, then
 * the server's rows in the form's order (labels and values already in Arabic), and who advertises it.
 */
function RealEstateDetails({ listing }) {
  const rows = (listing.attribute_rows ?? []).filter((r) => r.text);
  const areaRow = rows.find((r) => r.key.startsWith("area"));
  const advertiser = { owner: S.realEstate.owner, broker: S.realEstate.broker }[listing.advertiser_type];
  const items = [
    ...(areaRow
      ? []
      : listing.area_display?.length
        ? [{ label: S.realEstate.area, text: listing.area_display.join(" · ") }]
        : []),
    ...rows.map((r) => ({ label: r.label, text: r.text })),
    ...(advertiser ? [{ label: S.realEstate.advertiser, text: advertiser }] : []),
  ];
  if (!items.length) return null;
  return (
    <section className="space-y-1.5">
      <h2 className="font-bold">{S.realEstate.details}</h2>
      <SurfaceCard className="rounded-2xl p-0 overflow-hidden">
        <dl className="divide-y divide-line">
          {items.map((it) => (
            <div key={it.label} className="flex gap-3 px-3.5 py-2.5 text-sm">
              <dt className="w-28 shrink-0 text-muted">{it.label}</dt>
              <dd className="flex-1 min-w-0 font-bold">{it.text}</dd>
            </div>
          ))}
        </dl>
      </SurfaceCard>
    </section>
  );
}

/** «عضو من يناير ٢٠٢٦ · ٣ إعلانات» under the seller's first name; opens their public profile. */
function SellerCard({ seller, onClick }) {
  const since = formatMonthYear(seller.member_since);
  const details = [since && S.listingMemberSince(since), listingCountLabel(seller.active_listings_count ?? 0)]
    .filter(Boolean)
    .join(" · ");
  return (
    <button type="button" onClick={onClick} className="w-full text-start">
      <SurfaceCard className="flex items-center gap-3 p-3.5 rounded-2xl active:bg-surface2">
        <LetterAvatar name={seller.first_name} size={48} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 min-w-0">
            <p dir="auto" className="font-bold truncate">
              {seller.first_name}
            </p>
            <VerifiedBadge verified={seller.verified} badge={seller.badge} />
          </div>
          <p className="text-[13px] text-muted">{details}</p>
          <p className="text-sm text-brand">{S.viewProfile}</p>
        </div>
        <Icon name="chevron" className="text-muted" />
      </SurfaceCard>
    </button>
  );
}

/**
 * The bar at the bottom: «إدارة الإعلان» on your own listing; else call and WhatsApp. Guests get the
 * same buttons, which ask them to sign in (the server sends the seller's number to signed-in users only).
 */
function ContactBar({ mine, contact, title, onManage, onGuest, onContact }) {
  const base = "flex-1 h-12 rounded-xl flex items-center justify-center gap-2 font-bold";
  const call = `${base} bg-primary text-onPrimary active:opacity-80`;
  const whatsapp = `${base} border-2 border-primary text-brand active:bg-surface2`;
  return (
    <div className="fixed bottom-0 inset-x-0 z-20 bg-page border-t border-line pb-safe">
      <div className="max-w-xl mx-auto flex gap-2.5 px-4 py-3">
        {mine ? (
          <GoldButton className="flex-1" onClick={onManage}>
            {S.listingManage}
          </GoldButton>
        ) : contact ? (
          <>
            <a href={`tel:${contact.phone}`} onClick={() => onContact("call")} className={call}>
              <Icon name="phone" size={20} />
              {S.call}
            </a>
            <a
              href={whatsappMessageUrl(contact.whatsapp_link, title)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onContact("whatsapp")}
              className={whatsapp}
            >
              <Icon name="whatsapp" size={20} />
              {S.whatsapp}
            </a>
          </>
        ) : (
          <>
            <button type="button" onClick={onGuest} className={call}>
              <Icon name="phone" size={20} />
              {S.call}
            </button>
            <button type="button" onClick={onGuest} className={whatsapp}>
              <Icon name="whatsapp" size={20} />
              {S.whatsapp}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** Round button drawn over the photo, dark enough to read on any part of it. */
function Overlay({ onClick, label, icon }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="w-10 h-10 rounded-full bg-black/35 text-white grid place-items-center backdrop-blur-sm"
    >
      <Icon name={icon} />
    </button>
  );
}
