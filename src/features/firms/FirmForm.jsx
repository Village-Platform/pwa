import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { applyAttachments, emptyDraft } from "../../lib/attachments";
import { normalizeDigits, validCoordinates } from "../../lib/format";
import { arabicNumber } from "../../lib/format";
import { useLoad } from "../../lib/hooks";
import { track } from "../../lib/analytics";
import { recordPositive } from "../../lib/supportPrompt";
import { useForm } from "../../lib/useForm";
import { useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { useIsSupporter } from "../../lib/supporter";
import LocationPicker from "./LocationPicker";
import HoursEditor from "./HoursEditor.jsx";
import { draftFromFirm, emptyHoursDraft, hoursBody } from "../../lib/firmHours";
import AttachmentsEditor from "../../components/AttachmentsEditor";
import { toast } from "../../components/Toast.jsx";
import SubmissionSent from "../../components/SubmissionSent.jsx";
import SupporterPostNote from "../../components/SupporterPostNote";
import {
  AlertBox,
  CategoryImage,
  FieldLabel,
  FilterChipsRow,
  FormField,
  FormPage,
  Segmented,
  TextArea,
} from "../../components/ui.jsx";

const STATUSES = ["active", "pending", "suspended"];
const EMPTY = {
  categoryId: null,
  name: "",
  description: "",
  phone: "",
  whatsapp: "",
  address: "",
  latitude: "",
  longitude: "",
  workingHours: "",
  status: "active",
};

/** Create (/firms/new) or edit (/firms/:id/edit). Owners never send a status; the super admin may. */
export default function FirmForm() {
  const { id } = useParams();
  const firmId = id ? Number(id) : null;
  const nav = useNavigate();
  const { user } = useSession();
  const supporter = useIsSupporter();
  const canSetStatus = user?.role === "super_admin";

  const [reviewDialog, setReviewDialog] = useState(null); // saved firm id (an edit sent for review)
  const [sentId, setSentId] = useState(null); // a new firm sent for review: the "sent" screen
  // Images: sent after the firm itself is saved, one request each (Android FirmFormViewModel).
  const [images, setImages] = useState(() => emptyDraft());
  const [imageError, setImageError] = useState(null);
  const [progress, setProgress] = useState(null); // 0..1 while an image goes up
  // Weekly opening hours (Android FirmHoursDraft): the server derives the open / closed line from them.
  const [hours, setHours] = useState(() => emptyHoursDraft());
  // The firm on the server: set after a create, so saving again after a failed upload edits it.
  const serverId = useRef(firmId);

  // Categories, and the firm when editing.
  const load = useLoad(async () => {
    const [cats, firm] = await Promise.all([Api.categories(), firmId ? Api.firm(firmId) : null]);
    return { categories: cats.data, firm: firm?.data ?? null };
  }, [firmId]);
  const categories = load.data?.categories ?? [];

  // New firm: open it in place of the form. Edit: back to the firm page.
  const done = (savedId) => (firmId ? nav(-1) : nav(`/firms/${savedId}`, { replace: true }));

  const form = useForm({
    initial: EMPTY,
    fieldMap: { category_id: "categoryId", working_hours: "workingHours" },
    validate: (f) => {
      const coordsOk = validCoordinates(f.latitude, f.longitude);
      const errs = {};
      if (!f.name.trim()) errs.name = S.errorRequired;
      if (!f.categoryId) errs.categoryId = S.errorCategoryRequired;
      if (!coordsOk) errs.latitude = S.errorCoordinates;
      return errs;
    },
    // Same body as Android's FirmInput.toBody(): empty strings become null so a cleared field clears.
    submit: async (f) => {
      const lat = f.latitude.trim();
      const lng = f.longitude.trim();
      const body = {
        category_id: f.categoryId,
        name: f.name.trim(),
        description: f.description.trim() || null,
        phone: f.phone.trim() || null,
        whatsapp: f.whatsapp.trim() || null,
        address: f.address.trim() || null,
        latitude: lat === "" ? null : Number(lat),
        longitude: lng === "" ? null : Number(lng),
        working_hours: f.workingHours.trim() || null,
        // Only when the owner set hours or the firm had them (Android FirmHoursDraft.writeTo).
        ...hoursBody(hours),
        ...(canSetStatus ? { status: f.status } : {}),
      };
      const id = serverId.current;
      const res = await (id ? Api.updateFirm(id, body) : Api.createFirm(body));
      serverId.current = res.data.id;
      // The firm is saved; now its images. An added image may send it back to review.
      const sync = await applyAttachments(
        images,
        (attachmentId) => Api.deleteFirmAttachment(res.data.id, attachmentId),
        (image) => {
          setProgress(0);
          return Api.addFirmAttachment(res.data.id, image.blob, setProgress);
        },
        (r) => r.data.attachments,
      );
      setProgress(null);
      setImages(sync.draft);
      if (sync.error) throw sync.error;
      return sync.last ?? res;
    },
    onSuccess: (res) => {
      track("firm_submit", { mode: firmId ? "edit" : "create", status: res.data.status });
      recordPositive();
      // A new firm waiting for review gets the "sent" screen; an edit keeps the short notice.
      if (res.data.status === "pending") (firmId ? setReviewDialog : setSentId)(res.data.id);
      else {
        toast(firmId || res.data.status !== "active" ? S.firmSaved : S.firmLive);
        done(res.data.id);
      }
    },
  });
  const { values: f, set, errors } = form;

  // Fill the form once the firm to edit has loaded.
  const loadedFirm = load.data?.firm;
  const { reset } = form;
  useEffect(() => {
    if (!loadedFirm) return;
    reset({
      categoryId: loadedFirm.category.id,
      name: loadedFirm.name,
      description: loadedFirm.description || "",
      phone: loadedFirm.phone || "",
      whatsapp: loadedFirm.whatsapp || "",
      address: loadedFirm.address || "",
      latitude: loadedFirm.latitude?.toString() ?? "",
      longitude: loadedFirm.longitude?.toString() ?? "",
      workingHours: loadedFirm.working_hours || "",
      status: loadedFirm.status,
    });
    setImages(emptyDraft(loadedFirm.attachments ?? []));
    setHours(draftFromFirm(loadedFirm));
  }, [loadedFirm, reset]);

  const editImages = (update) => {
    setImages(update);
    setImageError(null);
    form.setError(null);
  };

  if (sentId) {
    return (
      <SubmissionSent
        title={S.firmSentTitle}
        body={S.firmSentBody(S.submissionPending)}
        highlight={S.submissionPending}
        primaryLabel={S.firmSentView}
        onPrimary={() => nav(`/firms/${sentId}`, { replace: true })}
        secondaryLabel={S.firmSentAddAnother}
        onSecondary={() => {
          reset(EMPTY);
          setImages(emptyDraft());
          setHours(emptyHoursDraft());
          serverId.current = null;
          setSentId(null);
        }}
        onClose={() => (history.length > 1 ? nav(-1) : nav("/", { replace: true }))}
      />
    );
  }

  return (
    <>
      <FormPage
        title={firmId ? S.editFirm : S.addFirm}
        loading={load.loading && !load.data}
        loadError={load.error && !load.data ? load.error : null}
        onRetry={load.reload}
        error={form.error}
        submitting={form.busy}
        onSave={form.save}
        saveLabel={supporter && !firmId && !canSetStatus ? S.supporter.publish : S.save}
        busyLabel={progress == null ? S.loading : S.listingFormUploading(arabicNumber(Math.round(progress * 100)))}
      >
        <FormField
          label={S.firmName}
          value={f.name}
          onChange={(e) => set({ name: e.target.value })}
          error={errors.name}
        />
        <div>
          <FieldLabel>{S.firmCategory}</FieldLabel>
          <div className="-mx-4">
            <FilterChipsRow
              items={categories.map((c) => ({
                value: c.id,
                label: c.name,
                icon: <CategoryImage url={c.icon_url} size={22} className="rounded-md" />,
              }))}
              selected={f.categoryId}
              onSelect={(v) => set({ categoryId: v })}
            />
          </div>
          {errors.categoryId && <p className="text-xs text-bad">{errors.categoryId}</p>}
        </div>

        {canSetStatus ? (
          <div>
            <FieldLabel>{S.firmStatusLabel}</FieldLabel>
            <Segmented
              options={STATUSES.map((s) => ({ value: s, label: S.firmStatus[s] }))}
              selected={f.status}
              onSelect={(s) => set({ status: s })}
            />
          </div>
        ) : !firmId ? (
          supporter ? (
            <SupporterPostNote>{S.supporter.firmNote}</SupporterPostNote>
          ) : (
            <p className="text-xs text-muted">{S.firmReviewNote}</p>
          )
        ) : !supporter && f.status === "active" ? (
          <p className="text-xs text-muted">{S.firmEditReviewNote}</p>
        ) : null}

        <FormField
          label={S.phone}
          type="tel"
          inputMode="tel"
          dir="ltr"
          value={f.phone}
          onChange={(e) => set({ phone: normalizeDigits(e.target.value) })}
          error={errors.phone}
        />
        <FormField
          label={S.whatsapp}
          type="tel"
          inputMode="tel"
          dir="ltr"
          value={f.whatsapp}
          onChange={(e) => set({ whatsapp: normalizeDigits(e.target.value) })}
          error={errors.whatsapp}
        />
        <FormField
          label={S.address}
          value={f.address}
          onChange={(e) => set({ address: e.target.value })}
          error={errors.address}
        />
        <HoursEditor
          draft={hours}
          onChange={(next) => {
            setHours(next);
            form.setError(null);
          }}
        />
        {/* The old free-text hours: still read by older app versions, and the fallback when no hours are set. */}
        {!hours.enabled && (
          <FormField
            label={S.workingHours}
            value={f.workingHours}
            onChange={(e) => set({ workingHours: e.target.value })}
            error={errors.workingHours}
          />
        )}
        <LocationPicker
          latitude={f.latitude}
          longitude={f.longitude}
          onChange={(latitude, longitude) =>
            set({ latitude: normalizeDigits(latitude), longitude: normalizeDigits(longitude) })
          }
          error={errors.latitude || errors.longitude}
        />
        <TextArea
          label={S.description}
          value={f.description}
          onChange={(e) => set({ description: e.target.value })}
          error={errors.description}
        />
        <AttachmentsEditor
          draft={images}
          onChange={editImages}
          onUnreadable={() => setImageError(S.errorImageUnreadable)}
          disabled={form.busy}
        />
        {imageError && <p className="text-xs text-bad">{imageError}</p>}
      </FormPage>

      {reviewDialog && (
        <AlertBox
          title={S.submissionSuccessTitle}
          body={S.firmSentForReview}
          onClose={() => {
            const savedId = reviewDialog;
            setReviewDialog(null);
            done(savedId);
          }}
        />
      )}
    </>
  );
}
