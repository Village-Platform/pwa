import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { track } from "../../lib/analytics";
import { fieldErrors } from "../../lib/errors";
import { useLoad } from "../../lib/hooks";
import { encodeImage, LISTING_PHOTO_PX, loadImage } from "../../lib/images";
import { arabicNumber } from "../../lib/format";
import { MY_LISTINGS_PATH, REAL_ESTATE_KEY } from "../../lib/market";
import { S } from "../../lib/strings";
import { useIsSupporter } from "../../lib/supporter";
import { recordPositive } from "../../lib/supportPrompt";
import Icon from "../../components/Icon.jsx";
import SubmissionSent from "../../components/SubmissionSent.jsx";
import SupporterPostNote from "../../components/SupporterPostNote";
import { toast } from "../../components/Toast.jsx";
import {
  AlertBox,
  Badge,
  DangerButton,
  Dialog,
  ErrorBanner,
  FieldLabel,
  FormField,
  GhostButton,
  GoldButton,
  Modal,
  ScreenTitle,
  Segmented,
  SkeletonRows,
  TextArea,
} from "../../components/ui.jsx";
import ListingPhotosEditor from "./ListingPhotosEditor";
import RealEstateFields from "./RealEstateFields.jsx";
import {
  changesReviewedFields,
  cleanPriceInput,
  DESCRIPTION_MAX,
  draftFrom,
  draftText,
  EMPTY_DRAFT,
  hasChanges,
  isComplete,
  LOCATION_MAX,
  MAX_LISTING_PHOTOS,
  movePhoto,
  photoParts,
  photosChanged,
  replacePhoto,
  TITLE_MAX,
  toInput,
} from "./listingDraft";
import { canEditListing } from "./myListings";

const CONDITIONS = ["new", "like_new", "used"];
const PRICE_TYPES = ["fixed", "negotiable"];
const LIMIT_CODES = ["listing_limit_reached", "listing_daily_limit"];
/** Server fields shown under their own field (`category_id` is shown as `category`). */
const FIELDS = [
  "title",
  "category",
  "condition",
  "price",
  "price_type",
  "description",
  "location_note",
  "images",
  "deal_type",
  "rent_period",
  "advertiser_type",
  "price_unit",
  "location_area",
];
const shownUnderField = (f) => FIELDS.includes(f) || f.startsWith("attributes.");
// A category's form changes only with the server's data: ask once per session.
const forms = new Map();
const categoryForm = (id) => {
  if (!forms.has(id))
    forms.set(
      id,
      Api.categoryForm(id)
        .then((r) => r.data)
        .catch((e) => {
          forms.delete(id);
          throw e;
        }),
    );
  return forms.get(id);
};

// A new listing's text fields survive a reload of the tab (Android keeps the whole draft in its
// SavedStateHandle). The photos are not kept: their Blobs would need IndexedDB, for little gain.
const DRAFT_KEY = "aghour.listingDraft";

function savedDraft() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    if (!saved || typeof saved !== "object") return EMPTY_DRAFT;
    const text = Object.fromEntries(
      Object.entries(draftText(EMPTY_DRAFT)).map(([k, empty]) => {
        const v = saved[k];
        const ok =
          k === "categoryId"
            ? v === null || Number.isInteger(v)
            : empty === null
              ? v === null || typeof v === "string"
              : k === "attributes"
                ? !!v && typeof v === "object" && !Array.isArray(v)
                : typeof v === typeof empty;
        return [k, ok ? v : empty];
      }),
    );
    // A draft saved before «ببلاش» was removed asks for a price again.
    if (text.priceType === "free") Object.assign(text, { priceType: "fixed", price: "" });
    return { ...EMPTY_DRAFT, ...text };
  } catch {
    return EMPTY_DRAFT;
  }
}
const forgetDraft = () => sessionStorage.removeItem(DRAFT_KEY);

let photoSeq = 0;

/**
 * Add (/market/new) or edit (/market/:id/edit) a listing (Android ListingFormScreen). A new listing
 * ends on the "sent for review" screen (a supporter's: "it is live"); an edit goes back with a short
 * notice. Leaving with unsaved changes asks first (the title bar's back; a reload or a closed tab gets the browser's own question).
 */
export default function ListingForm() {
  const { id } = useParams();
  const listingId = id ? Number(id) : null;
  const nav = useNavigate();
  const supporter = useIsSupporter();

  const load = useLoad(async () => {
    const [categories, listing] = await Promise.all([
      Api.listingCategories(),
      listingId ? Api.listing(listingId).then((r) => r.data) : null,
    ]);
    return { categories, listing };
  }, [listingId]);
  const categories = load.data?.categories ?? [];
  const listing = load.data?.listing ?? null;

  const [draft, setDraft] = useState(() => (listingId ? EMPTY_DRAFT : savedDraft()));
  const [original, setOriginal] = useState(EMPTY_DRAFT);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});
  const [limitError, setLimitError] = useState(null);
  const [photoError, setPhotoError] = useState(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [sent, setSent] = useState(null); // a new listing's status once it is saved
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmReview, setConfirmReview] = useState(false);

  // Fill the form once the listing to edit has loaded, before it first shows (no empty flash).
  const [filledFrom, setFilledFrom] = useState(null);
  if (listing && filledFrom !== listing) {
    const loaded = draftFrom(listing);
    setFilledFrom(listing);
    setDraft(loaded);
    setOriginal(loaded);
  }

  // Every preview made here is released when its photo goes, and all of them when the form closes.
  const previews = useRef(new Set());
  useEffect(() => {
    const urls = previews.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);
  const release = (photos) =>
    photos.forEach((p) => {
      if (p.kind !== "new") return;
      URL.revokeObjectURL(p.preview);
      previews.current.delete(p.preview);
    });

  const dirty = !sent && hasChanges(draft, original);

  // عقارات وأراضي: the section is picked first, then one of its sub-types, whose form is loaded.
  const realEstateRoot = categories.find((c) => c.key === REAL_ESTATE_KEY) ?? null;
  const subTypes = realEstateRoot?.sub_types ?? [];
  const subType = subTypes.find((t) => t.id === draft.categoryId) ?? null;
  const pickedParent = !!realEstateRoot && draft.categoryId === realEstateRoot.id;
  const inRealEstate = pickedParent || !!subType;
  const formLoad = useLoad(() => (subType ? categoryForm(subType.id) : Promise.resolve(null)), [subType?.id]);
  const reForm = subType && formLoad.data?.category?.id === subType.id ? formLoad.data : null;
  const maxPhotos = (inRealEstate ? (subType ?? realEstateRoot)?.max_images : null) ?? MAX_LISTING_PHOTOS;
  // Real estate waits for its sub-type's form before it can be sent.
  const completeness = { parent: pickedParent || (!!subType && !reForm), form: reForm, maxPhotos };
  const pickCategory = (c) =>
    edit((d) => {
      // Picking the section again keeps the sub-type already chosen.
      if (c.id === realEstateRoot?.id && subTypes.some((t) => t.id === d.categoryId)) return {};
      return { categoryId: c.id };
    });

  // Keep a new listing's text while it is being written.
  useEffect(() => {
    if (listingId || sent) return;
    if (hasChanges(draft, EMPTY_DRAFT)) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draftText(draft)));
    else forgetDraft();
  }, [draft, listingId, sent]);

  // Closing the tab or reloading with unsaved changes: the browser asks.
  useEffect(() => {
    if (!dirty) return;
    const ask = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  const back = () => (history.length > 1 ? nav(-1) : nav(listingId ? MY_LISTINGS_PATH : "/market", { replace: true }));
  const leave = () => (dirty && !submitting ? setConfirmLeave(true) : back());

  const edit = (patch) => {
    setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));
    setError(null);
    setErrors({});
    setPhotoError(null);
  };

  // Each picture is turned upright, scaled to 1280px and re-encoded (which also drops its location).
  const pick = async (files) => {
    const room = maxPhotos - draft.photos.length;
    if (room <= 0) return;
    setPhotoBusy(true);
    const added = [];
    let unreadable = false;
    for (const file of files.slice(0, room)) {
      const bitmap = await loadImage(file);
      if (!bitmap) {
        unreadable = true;
        continue;
      }
      try {
        const blob = await encodeImage(bitmap, { maxPx: LISTING_PHOTO_PX });
        const preview = URL.createObjectURL(blob);
        previews.current.add(preview);
        added.push({ kind: "new", key: `new-${++photoSeq}`, blob, preview, source: file });
      } catch {
        unreadable = true;
      } finally {
        bitmap.close?.();
      }
    }
    setPhotoBusy(false);
    if (added.length) edit((d) => ({ photos: [...d.photos, ...added].slice(0, maxPhotos) }));
    if (unreadable) setPhotoError(S.errorImageUnreadable);
  };

  const replaceEdited = (photo, blob) => {
    // Not inside the state update: that must stay pure, and this makes an object URL.
    const preview = URL.createObjectURL(blob);
    previews.current.add(preview);
    release([photo]);
    edit((d) => ({ photos: replacePhoto(d.photos, photo.key, blob, preview) }));
  };

  const submit = async () => {
    if (submitting || !isComplete(draft, completeness)) return;
    setSubmitting(true);
    setProgress(0);
    setError(null);
    setErrors({});
    try {
      const input = toInput(draft, reForm);
      if (listingId == null) {
        const res = await Api.createListing(input, photoParts(draft.photos), setProgress);
        track("listing_created", {
          listing_id: res.data.id,
          category_id: res.data.category?.id,
          photos: draft.photos.length,
        });
        recordPositive();
        forgetDraft();
        release(draft.photos);
        setSent(res.data.status ?? "pending");
      } else {
        // The photos are sent only when they changed, so a text edit never uploads them again.
        const photos = photosChanged(draft.photos, original.photos) ? photoParts(draft.photos) : null;
        const res = await Api.updateListing(listingId, input, photos, setProgress);
        recordPositive();
        const sentBack = res.data.status === "pending" && listing?.status !== "pending";
        toast(sentBack ? S.listingFormSentBack : S.listingFormSaved);
        setOriginal(draft);
        back();
      }
    } catch (e) {
      if (LIMIT_CODES.includes(e?.code)) setLimitError(e.message);
      else {
        const found = fieldErrors(e, { category_id: "category" });
        setErrors(found);
        // Messages that show under their field need no banner; anything else does.
        setError(Object.keys(found).some(shownUnderField) ? null : e);
      }
    } finally {
      setSubmitting(false);
      setProgress(null);
    }
  };

  const startOver = () => {
    setDraft(EMPTY_DRAFT);
    setOriginal(EMPTY_DRAFT);
    setSent(null);
  };

  if (sent) {
    return (
      <SubmissionSent
        title={sent === "active" ? S.listingFormLiveTitle : S.listingFormDoneTitle}
        body={sent === "active" ? S.listingFormLiveBody : S.listingFormDoneBody(S.submissionPending)}
        highlight={S.submissionPending}
        primaryLabel={S.listingFormViewMine}
        onPrimary={() => nav(MY_LISTINGS_PATH, { replace: true })}
        secondaryLabel={S.listingFormAddAnother}
        onSecondary={startOver}
        onClose={back}
      />
    );
  }

  const title = listingId ? S.listingFormEditTitle : S.listingFormNewTitle;

  if (!load.data) {
    return (
      <div>
        <ScreenTitle title={title} />
        {load.loading ? <SkeletonRows count={4} /> : <ErrorBanner error={load.error} onRetry={load.reload} />}
      </div>
    );
  }

  // Android never opens the form for these; a typed or old link shows why instead.
  if (listing && (!canEditListing(listing) || (listing.can?.update ?? listing.mine) === false)) {
    return (
      <div>
        <ScreenTitle title={title} />
        <div className="flex flex-col items-center gap-4 px-5 py-12 text-center">
          {S.listingStatus[listing.status] && <Badge tone="gold">{S.listingStatus[listing.status]}</Badge>}
          <GhostButton onClick={back}>{S.back}</GhostButton>
        </div>
      </div>
    );
  }

  const complete = isComplete(draft, completeness);
  const priceError = errors.price || errors.price_type;
  const onSave = () =>
    !supporter && listing?.status === "active" && changesReviewedFields(draft, original)
      ? setConfirmReview(true)
      : submit();

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenTitle title={title} onBack={leave} />
      <form
        noValidate
        className="flex-1 flex flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          onSave();
        }}
      >
        <div className="flex-1 px-5 pt-1 pb-5 space-y-[18px]">
          <section className="space-y-2" aria-label={S.listingFormPhotos}>
            <p className="flex items-baseline gap-1.5">
              <FieldLabel>{S.listingFormPhotos}</FieldLabel>
              <span className="text-[13px] text-muted">
                {inRealEstate ? S.realEstate.photosHint(arabicNumber(maxPhotos)) : S.listingFormPhotosHint}
              </span>
            </p>
            <ListingPhotosEditor
              photos={draft.photos}
              busy={photoBusy}
              onPick={pick}
              onRemove={(i) => {
                release([draft.photos[i]]);
                edit((d) => ({ photos: d.photos.filter((_, j) => j !== i) }));
              }}
              onEdited={replaceEdited}
              editDisabled={submitting}
              onMove={(from, to) => edit((d) => ({ photos: movePhoto(d.photos, from, to) }))}
              max={maxPhotos}
            />
            <FieldError text={photoError || errors.images} />
          </section>

          <FormField
            label={S.listingFormTitle}
            value={draft.title}
            maxLength={TITLE_MAX}
            placeholder={S.listingFormTitlePlaceholder}
            onChange={(e) => edit({ title: e.target.value })}
            error={errors.title}
          />

          <section className="space-y-2">
            <FieldLabel>{S.listingFormCategory}</FieldLabel>
            <div role="radiogroup" aria-label={S.listingFormCategory} className="flex flex-wrap gap-2">
              {categories.map((c) => {
                const on = draft.categoryId === c.id || (c.id === realEstateRoot?.id && inRealEstate);
                return (
                  <button
                    type="button"
                    key={c.id}
                    role="radio"
                    aria-checked={on}
                    onClick={() => pickCategory(c)}
                    className={`min-h-10 px-3.5 rounded-full border text-sm ${
                      on ? "bg-primary border-primary text-onPrimary font-extrabold" : "bg-surface border-line text-ink"
                    }`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
            {inRealEstate && subTypes.length > 0 && (
              <div className="pt-1 space-y-2">
                <FieldLabel>{S.realEstate.subType}</FieldLabel>
                <div role="radiogroup" aria-label={S.realEstate.subType} className="flex flex-wrap gap-2">
                  {subTypes.map((t) => {
                    const on = draft.categoryId === t.id;
                    return (
                      <button
                        type="button"
                        key={t.id}
                        role="radio"
                        aria-checked={on}
                        onClick={() => pickCategory(t)}
                        className={`min-h-10 px-3.5 rounded-full border text-sm ${
                          on
                            ? "bg-primary border-primary text-onPrimary font-extrabold"
                            : "bg-surface border-line text-ink"
                        }`}
                      >
                        {t.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <FieldError text={errors.category} />
          </section>

          {subType &&
            !reForm &&
            (formLoad.error ? (
              <ErrorBanner error={formLoad.error} onRetry={formLoad.reload} />
            ) : (
              <SkeletonRows count={2} />
            ))}
          {reForm && <RealEstateFields form={reForm} draft={draft} edit={edit} errors={errors} />}

          {!inRealEstate && (
            <section className="space-y-2">
              <FieldLabel>{S.listingFormCondition}</FieldLabel>
              <Segmented
                options={CONDITIONS.map((c) => ({ value: c, label: S.condition[c] }))}
                selected={draft.condition}
                onSelect={(condition) => edit({ condition })}
              />
              <FieldError text={errors.condition} />
            </section>
          )}

          <section className="space-y-2">
            <FieldLabel>
              {inRealEstate && draft.priceUnit && reForm
                ? `${S.realEstate.pricePerUnit} (${
                    (reForm.price_units[draft.dealType] ?? []).find((u) => u.value === draft.priceUnit)?.label ?? ""
                  })`
                : S.listingFormPrice}
            </FieldLabel>
            <Segmented
              options={PRICE_TYPES.map((t) => ({ value: t, label: S.priceType[t] }))}
              selected={draft.priceType}
              onSelect={(priceType) => edit({ priceType })}
            />
            <label
              className={`flex items-center h-12 rounded-xl bg-surface2 px-4 border ${
                priceError ? "border-bad" : "border-line focus-within:border-primary"
              }`}
            >
              <input
                value={draft.price}
                onChange={(e) => edit({ price: cleanPriceInput(e.target.value) })}
                inputMode="numeric"
                aria-label={S.listingFormPrice}
                aria-invalid={priceError ? true : undefined}
                placeholder={S.listingFormPricePlaceholder}
                className="flex-1 min-w-0 bg-transparent outline-hidden text-base placeholder:text-muted"
              />
              <span className="text-muted text-sm">{S.listingFormPound}</span>
            </label>
            <FieldError text={priceError} />
          </section>

          <div>
            <TextArea
              label={S.listingFormDescription}
              value={draft.description}
              maxLength={DESCRIPTION_MAX}
              placeholder={S.listingFormDescriptionPlaceholder}
              onChange={(e) => edit({ description: e.target.value })}
              error={errors.description}
            />
            <p className="text-xs text-muted text-end mt-1" aria-hidden="true">
              {S.listingFormCounter(
                arabicNumber(draft.description.length),
                arabicNumber(DESCRIPTION_MAX).replace(/٬/g, ""),
              )}
            </p>
          </div>

          <FormField
            label={S.listingFormLocation}
            value={draft.locationNote}
            maxLength={LOCATION_MAX}
            placeholder={S.listingFormLocationPlaceholder}
            onChange={(e) => edit({ locationNote: e.target.value })}
            error={errors.location_note}
          />

          {supporter && (!listingId || listing?.status === "active") ? (
            <SupporterPostNote>{S.supporter.listingNote}</SupporterPostNote>
          ) : (
            <p className="flex items-start gap-2.5 rounded-2xl bg-primary/10 border border-primary/35 p-3 text-[13px] leading-[22px]">
              <Icon name="info" size={20} className="text-brand" />
              {S.listingFormInfo}
            </p>
          )}
          <ErrorBanner error={error} />
        </div>

        <div className="sticky bottom-0 z-10 bg-page border-t border-line pb-safe">
          <div className="px-5 pt-3 pb-3.5 space-y-2">
            {submitting && progress != null && (
              <>
                <div
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                  aria-label={S.listingFormUploading(arabicNumber(Math.round(progress * 100)))}
                  className="h-1.5 rounded-full bg-surface2 overflow-hidden"
                >
                  <div className="h-full bg-primary transition-[width]" style={{ width: `${progress * 100}%` }} />
                </div>
                <p className="text-[13px] text-muted">
                  {S.listingFormUploading(arabicNumber(Math.round(progress * 100)))}
                </p>
              </>
            )}
            <GoldButton type="submit" disabled={!complete || submitting} className="w-full">
              {submitting
                ? S.loading
                : !complete
                  ? S.listingFormIncomplete
                  : listingId
                    ? S.listingFormSave
                    : supporter
                      ? S.supporter.publish
                      : S.listingFormSubmit}
            </GoldButton>
          </div>
        </div>
      </form>

      {confirmLeave && (
        <Modal title={S.listingFormLeaveTitle} onClose={() => setConfirmLeave(false)}>
          <p className="text-muted mt-2 leading-relaxed">{S.listingFormLeaveBody}</p>
          <div className="flex gap-2 mt-5">
            <DangerButton
              className="flex-1"
              onClick={() => {
                setConfirmLeave(false);
                if (!listingId) forgetDraft();
                release(draft.photos);
                back();
              }}
            >
              {S.listingFormLeave}
            </DangerButton>
            <GhostButton className="flex-1" onClick={() => setConfirmLeave(false)}>
              {S.listingFormStay}
            </GhostButton>
          </div>
        </Modal>
      )}
      {confirmReview && (
        <Dialog
          title={S.listingFormReviewTitle}
          body={S.listingFormReviewBody}
          confirm={S.listingFormReviewConfirm}
          onCancel={() => setConfirmReview(false)}
          onConfirm={() => {
            setConfirmReview(false);
            submit();
          }}
        />
      )}
      {limitError && <AlertBox title={S.listingFormLimitTitle} body={limitError} onClose={() => setLimitError(null)} />}
    </div>
  );
}

function FieldError({ text }) {
  return text ? (
    <p className="text-sm text-bad" role="alert">
      {text}
    </p>
  ) : null;
}
