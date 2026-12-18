import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { useLoad, useShare } from "../../lib/hooks";
import { useSession } from "../../lib/session";
import { firmStatusLabel, firmStatusTone, whatsappUrl } from "../../lib/format";
import { directionsUrl, mapShareUrl, placeUrl } from "../../lib/mapLinks";
import { S } from "../../lib/strings";
import { deepLink, firmShareText, shareSignature } from "../../lib/shareTexts";
import Icon from "../../components/Icon.jsx";
import { track } from "../../lib/analytics";
import LinkifiedText from "../../components/LinkifiedText";
import { recordPositive } from "../../lib/supportPrompt";
import ReviewControls from "../../components/ReviewControls.jsx";
import { toast } from "../../components/Toast.jsx";
import {
  Badge,
  DangerButton,
  Dialog,
  ErrorBanner,
  FirmSubtitle,
  FirmVerifiedBadge,
  GhostButton,
  ScreenTitle,
  SkeletonRows,
  SurfaceCard,
  VerifiedBadge,
} from "../../components/ui.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import { asset } from "../../lib/asset";
import MapPreview from "../../components/map/MapPreview";

/**
 * Which controls to show. The server sends them in `can` (its FirmPolicy); without it, the same
 * fallback as Android's FirmAccess: owner or super admin edit / delete, only the super admin moderates.
 * A UI hint only: the server still decides every request.
 */
function access(firm, user) {
  const isAdmin = user?.role === "super_admin";
  const owns = isAdmin || (user && firm.owner_id === user.id);
  return {
    edit: firm.can?.update ?? !!owns,
    destroy: firm.can?.destroy ?? !!owns,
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
  const { data: loaded, error, loading, reload } = useLoad(() => Api.firm(id).then((r) => r.data), [id, user?.id]);
  const shareFirm = useShare();
  const [override, setOverride] = useState(null); // firm after approve / suspend
  const firm = override?.id === loaded?.id ? override : loaded;

  if (!firm) {
    return (
      <div>
        <ScreenTitle title="" />
        {loading ? <SkeletonRows count={3} /> : <ErrorBanner error={error} onRetry={reload} />}
      </div>
    );
  }

  const phone = firm.phone?.trim() || null;
  const wa = firm.whatsapp?.trim() || phone;
  const hasCoords = firm.latitude != null && firm.longitude != null;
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
  const trackMap = () => track("contact_firm", { method: "map", firm_id: firm.id });
  const can = access(firm, user);

  return (
    <div className="pb-10">
      {/* Photo header with the back / share buttons on top (Android SheetLayout). */}
      <div className="relative h-[190px]">
        <img src={asset("brand/brand_scene.jpg")} alt="" className="absolute inset-0 w-full h-full object-cover" />
        <div className="absolute inset-0 bg-black/30" />
        <div className="relative flex justify-between p-3 pt-safe">
          <Overlay onClick={() => (history.length > 1 ? nav(-1) : nav("/"))} label={S.back} icon="back" />
          <Overlay onClick={share} label={S.share} icon="share" />
        </div>
      </div>

      <div className="-mt-6 relative rounded-t-3xl bg-page p-5 space-y-4">
        {firm.status !== "active" && <Badge tone={firmStatusTone(firm.status)}>{firmStatusLabel(firm, S)}</Badge>}
        {/* Only the owner and reviewers can open a firm that is not active, so only they see this. */}
        {firm.status !== "active" && firm.rejection_reason && (
          <p className="rounded-xl bg-bad/10 p-3 text-sm text-bad">
            <span className="font-bold">{S.rejectReason}: </span>
            {firm.rejection_reason}
          </p>
        )}
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <h1 className="text-2xl font-black">{firm.name}</h1>
            <FirmVerifiedBadge verified={firm.verified} size={22} />
          </div>
          <FirmSubtitle firm={firm} />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <Tile
            icon="phone"
            label={S.call}
            href={phone && `tel:${phone}`}
            onClick={() => track("contact_firm", { method: "call", firm_id: firm.id })}
            color="rgb(var(--brand))"
            dark="rgb(var(--brand))"
          />
          <Tile
            icon="chat"
            label={S.whatsapp}
            href={wa && whatsappUrl(wa)}
            onClick={() => track("contact_firm", { method: "whatsapp", firm_id: firm.id })}
            color="#25D366"
            dark="#25D366"
          />
          <Tile
            icon="place"
            onClick={trackMap}
            label={S.location}
            href={hasCoords && directionsUrl(firm.latitude, firm.longitude)}
            color="#D1242F"
            dark="#FF7B72"
          />
        </div>

        {/* Contact details in one card, as in the designs. A missing value is left out, not shown as "—". */}
        {(firm.address?.trim() || firm.working_hours?.trim() || firm.phone?.trim()) && (
          <SurfaceCard className="p-3 space-y-2.5">
            <Info icon="place" value={firm.address} />
            <Info icon="clock" value={firm.working_hours} />
            <Info icon="phoneAndroid" value={firm.phone} ltr />
          </SurfaceCard>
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

        {firm.description?.trim() && (
          <>
            <hr className="border-line" />
            <LinkifiedText text={firm.description} className="leading-relaxed whitespace-pre-line" />
          </>
        )}

        {/* Staff-owned firms have no owner card (owner null). */}
        {firm.owner && (
          <>
            <hr className="border-line" />
            <OwnerCard owner={firm.owner} onClick={() => nav(`/users/${firm.owner.id}`)} />
          </>
        )}

        {can.review && firm.status === "pending" && (
          <>
            <hr className="border-line" />
            <div className="space-y-2">
              <h2 className="font-bold">{S.reviewFirmTitle}</h2>
              <ReviewControls kind="firm" id={firm.id} onChanged={(f) => setOverride(f)} />
            </div>
          </>
        )}

        {(can.edit || can.destroy) && (
          <>
            <hr className="border-line" />
            <ManageControls
              firm={firm}
              can={can}
              onEdit={() => nav(`/firms/${firm.id}/edit`)}
              onChanged={(f) => setOverride(f)}
              onDeleted={() => {
                toast(S.firmDeleted);
                nav(-1);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

/** Owner / super-admin actions, kept apart so a failed request shows its error under the buttons. */
function ManageControls({ firm, can, onEdit, onChanged, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(false);

  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <h2 className="font-bold">{S.manageFirm}</h2>
      <div className="flex gap-2">
        {can.edit && (
          <GhostButton className="flex-1" onClick={onEdit}>
            {S.edit}
          </GhostButton>
        )}
        {/* Owners cannot approve their own firm. */}
        {can.moderate && (
          <GhostButton
            className="flex-1"
            disabled={busy}
            onClick={() =>
              run(async () =>
                onChanged((await Api.setFirmStatus(firm.id, firm.status === "active" ? "suspended" : "active")).data),
              )
            }
          >
            {firm.status === "active" ? S.suspend : S.approve}
          </GhostButton>
        )}
        {can.destroy && (
          <DangerButton className="flex-1" disabled={busy} onClick={() => setConfirm(true)}>
            {S.delete}
          </DangerButton>
        )}
      </div>
      <ErrorBanner error={error} />
      {confirm && (
        <Dialog
          danger
          title={S.deleteFirmTitle}
          body={S.deleteFirmBody(firm.name)}
          confirm={S.delete}
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            run(async () => {
              await Api.deleteFirm(firm.id);
              recordPositive();
              onDeleted();
            });
          }}
        />
      )}
    </div>
  );
}

/** Round button drawn over the header photo, dark enough to read on any part of the image. */
/** «صاحب المنشأة»: the owner's avatar, name and badge; opens their public profile. */
function OwnerCard({ owner, onClick }) {
  return (
    <div className="space-y-2">
      <h2 className="font-bold">{S.ownerSection}</h2>
      <button type="button" onClick={onClick} className="w-full text-start">
        <SurfaceCard className="flex items-center gap-3 p-3 active:bg-surface2">
          <UserAvatar user={owner} size={46} />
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
 * Call / WhatsApp / map tile. The tile is neutral like every card in the designs; only the icon keeps
 * its own colour so the three actions stay recognisable. Grey and inert when the firm has no such data.
 */
function Tile({ icon, label, href, onClick, color, dark }) {
  const isDark = document.documentElement.classList.contains("dark");
  const c = isDark ? dark : color;
  if (!href) {
    return (
      <span className="flex flex-col items-center gap-1 rounded-xl border border-line bg-surface py-3 text-sm font-bold text-muted">
        <Icon name={icon} className="text-line" /> {label}
      </span>
    );
  }
  return (
    <a
      href={href}
      onClick={onClick}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noreferrer"
      className="flex flex-col items-center gap-1 rounded-xl border border-line bg-surface py-3 text-sm font-bold active:bg-surface2"
    >
      <span style={{ color: c }}>
        <Icon name={icon} />
      </span>
      {label}
    </a>
  );
}

/** One contact detail; renders nothing when the firm has no such value. */
function Info({ icon, value, ltr }) {
  if (!value?.trim()) return null;
  return (
    <div className="flex items-center gap-2.5">
      <Icon name={icon} size={20} className="text-brand" />
      <span dir={ltr ? "ltr" : undefined}>{value.trim()}</span>
    </div>
  );
}
