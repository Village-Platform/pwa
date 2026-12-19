import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { assetUrl } from "../../api/client";
import { track } from "../../lib/analytics";
import { usePaged } from "../../lib/hooks";
import { isRealEstate, listingTitle, priceOf, priceSpokenOf } from "../../lib/market";
import { S } from "../../lib/strings";
import { recordPositive } from "../../lib/supportPrompt";
import Icon from "../../components/Icon.jsx";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import PagedList from "../../components/PagedList.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import { toast } from "../../components/Toast.jsx";
import { Dialog, FilterChipsRow, GoldButton, MessageBox, ScreenTitle, SurfaceCard } from "../../components/ui.jsx";
import {
  canEditListing,
  FILTER_STATUSES,
  FILTERS,
  filterLabel,
  filterShows,
  metaLine,
  STATUS_CLASSES,
  statusNote,
} from "./myListings";

const NEW_LISTING = "/market/new";

/**
 * «إعلاناتي» (Android MyListingsScreen): the user's listings in every status, with what each one
 * waits for and what they can do: mark as sold, renew, edit, delete. Opening it again (back from an
 * edit or a listing) loads it afresh.
 */
export default function MyListings() {
  const nav = useNavigate();
  const [filter, setFilter] = useState("all");
  const list = usePaged((page) => Api.myListings({ statuses: FILTER_STATUSES[filter], page }), [filter]);
  // What changed here since the last load: the listing the server answered with, or "removed".
  const [changed, setChanged] = useState(() => new Map());
  const [busyId, setBusyId] = useState(null);
  const [confirmSold, setConfirmSold] = useState(null);
  const [confirmRented, setConfirmRented] = useState(null);

  const select = (f) => {
    if (f === filter) return;
    setChanged(new Map());
    setFilter(f);
  };
  const refresh = () => {
    setChanged(new Map());
    return list.refresh();
  };
  const items = list.items.map((l) => changed.get(l.id) ?? l).filter((l) => l !== "removed" && filterShows(filter, l));

  /** Runs an action on one listing; its answer replaces the card (or drops it when the chip no longer shows it). */
  const act = async (id, call, done) => {
    if (busyId != null) return;
    setBusyId(id);
    try {
      const result = await call();
      setChanged((m) => new Map(m).set(id, result?.data ?? "removed"));
      recordPositive();
      toast(done);
      return result;
    } catch (e) {
      // A limit (renewing past the open listings cap) or a stale status: the server says why.
      toast(e?.message || S.genericError);
    } finally {
      setBusyId(null);
    }
  };

  const markSold = (id) =>
    act(id, () => Api.markListingSold(id), S.myListingsDoneSold).then((r) => {
      if (r) track("listing_sold", { listing_id: r.data.id, category_id: r.data.category?.id });
    });

  const newButton = (
    <GoldButton onClick={() => nav(NEW_LISTING)} className="h-10 px-3.5 flex items-center gap-1.5 text-sm">
      <Icon name="plus" size={18} />
      {S.myListingsNew}
    </GoldButton>
  );

  return (
    <div className="pb-6">
      <ScreenTitle title={S.marketMyListings} action={<div className="pe-2">{newButton}</div>} />
      <FilterChipsRow
        items={FILTERS.map((f) => ({ value: f, label: filterLabel(f) }))}
        selected={filter}
        onSelect={select}
      />
      <PullToRefresh onRefresh={refresh}>
        <PagedList
          list={list}
          items={items}
          skeletons={[3, 1]}
          className="px-4 pt-2 space-y-3"
          empty={
            <div className="flex flex-col items-center px-12">
              <MessageBox text={S.myListingsEmpty} />
              <GoldButton onClick={() => nav(NEW_LISTING)} className="w-full">
                {S.myListingsNew}
              </GoldButton>
            </div>
          }
          renderItem={(l) => (
            <MyListingCard
              key={l.id}
              listing={l}
              busy={busyId === l.id}
              onOpen={() => nav(`/market/${l.id}`)}
              onEdit={() => nav(`/market/${l.id}/edit`)}
              onSold={() => setConfirmSold(l.id)}
              onRented={() => setConfirmRented(l.id)}
              onAvailable={() => act(l.id, () => Api.markListingAvailable(l.id), S.myListingsDoneAvailable)}
              onRenew={() => act(l.id, () => Api.renewListing(l.id), S.myListingsDoneRenewed)}
              onDelete={() => act(l.id, () => Api.deleteListing(l.id), S.myListingsDoneDeleted)}
            />
          )}
        />
      </PullToRefresh>

      {confirmSold != null && (
        <Dialog
          title={S.myListingsSoldTitle}
          body={S.myListingsSoldBody}
          confirm={S.myListingsSoldConfirm}
          onCancel={() => setConfirmSold(null)}
          onConfirm={() => {
            const id = confirmSold;
            setConfirmSold(null);
            markSold(id);
          }}
        />
      )}
      {confirmRented != null && (
        <Dialog
          title={S.myListingsRentedTitle}
          body={S.myListingsRentedBody}
          confirm={S.myListingsRentedConfirm}
          onCancel={() => setConfirmRented(null)}
          onConfirm={() => {
            const id = confirmRented;
            setConfirmRented(null);
            act(id, () => Api.markListingRented(id), S.myListingsDoneRented);
          }}
        />
      )}
    </div>
  );
}

/**
 * One listing: cover, title, price, status pill and when it happened; a note when it waits for
 * something; and the actions its status allows. The card opens the listing; ⋮ and the buttons sit
 * beside that button, never inside it.
 */
function MyListingCard({ listing, busy, onOpen, onEdit, onSold, onRented, onAvailable, onRenew, onDelete }) {
  const title = listingTitle(listing.title, listing.description || listing.category?.name);
  const note = statusNote(listing);
  const tone = STATUS_CLASSES[listing.status] ?? STATUS_CLASSES.expired;
  // A rent listing closes as rented (the server refuses «اتباع» for it) and can come back.
  const forRent = isRealEstate(listing) && listing.deal_type === "rent";
  const primary =
    listing.status === "active"
      ? forRent
        ? { label: S.myListingsMarkRented, onClick: onRented }
        : { label: S.myListingsMarkSold, onClick: onSold }
      : listing.status === "rented"
        ? { label: S.myListingsAvailableAgain, onClick: onAvailable }
        : listing.status === "expired"
          ? { label: S.myListingsRenew, onClick: onRenew }
          : null;
  const editable = canEditListing(listing) && listing.can?.update !== false;
  const cover = assetUrl(listing.cover_thumb_url);

  return (
    <SurfaceCard className="p-3 rounded-2xl space-y-2.5">
      <div className="flex gap-3">
        <button type="button" onClick={onOpen} className="flex-1 min-w-0 flex gap-3 text-start">
          <span
            className={`relative w-[76px] h-[76px] shrink-0 rounded-xl bg-surface2 grid place-items-center overflow-hidden ${
              listing.status === "sold" || listing.status === "rented" ? "opacity-50" : ""
            }`}
          >
            <Icon name="image" size={28} className="text-muted" />
            {cover && <img src={cover} alt="" className="absolute inset-0 w-full h-full object-cover" />}
          </span>
          <span className="flex-1 min-w-0 space-y-1">
            <span className="block font-bold text-[15px] leading-[21px] line-clamp-2">{title}</span>
            <span className="sr-only">{priceSpokenOf(listing)}</span>
            <span
              aria-hidden="true"
              className="block font-extrabold text-[15px] leading-[21px] text-brand line-clamp-2"
            >
              {priceOf(listing)}
            </span>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={`rounded-full border px-2.5 py-px text-xs font-bold ${tone}`}>
                {S.listingStatus[listing.status] ?? listing.status}
              </span>
              <span className="text-xs text-muted">{metaLine(listing)}</span>
            </span>
          </span>
        </button>
        <div className="-my-2 -me-2">
          <OwnerItemMenu
            label={S.listingsMore}
            deleteLabel={S.myListingsDelete}
            deleteTitle={S.listingsDeleteTitle}
            deleteBody={S.listingsDeleteBody(title)}
            onDelete={listing.can?.destroy !== false ? onDelete : null}
            busy={busy && !primary}
          />
        </div>
      </div>

      {note && <p className={`rounded-xl border px-3 py-2.5 text-[13px] leading-[21px] ${tone}`}>{note}</p>}

      {(primary || editable) && (
        <div className="flex gap-2">
          {primary && (
            <button
              type="button"
              onClick={primary.onClick}
              disabled={busy}
              aria-busy={busy || undefined}
              className="flex-1 min-h-11 rounded-xl bg-primary text-onPrimary font-extrabold text-[15px] grid place-items-center disabled:opacity-60"
            >
              {busy ? (
                <span
                  role="status"
                  aria-label={S.loading}
                  className="w-5 h-5 rounded-full border-2 border-onPrimary border-t-transparent animate-spin"
                />
              ) : (
                primary.label
              )}
            </button>
          )}
          {editable && (
            <button
              type="button"
              onClick={onEdit}
              disabled={busy}
              className="flex-1 min-h-11 rounded-xl border border-line text-ink text-[15px] active:bg-surface2 disabled:opacity-50"
            >
              {S.edit}
            </button>
          )}
        </div>
      )}
    </SurfaceCard>
  );
}
