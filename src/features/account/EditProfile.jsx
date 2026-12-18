import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Api } from "../../api/endpoints";
import { imageFileName, loadImage } from "../../lib/images";
import { phoneDigits, validPhone } from "../../lib/format";
import { session, useSession } from "../../lib/session";
import { S } from "../../lib/strings";
import { useForm } from "../../lib/useForm";
import { toast } from "../../components/Toast.jsx";
import ImageViewer from "../../components/ImageViewer.jsx";
import UserAvatar from "../../components/UserAvatar.jsx";
import { ErrorBanner, FormField, FormPage, GhostButton } from "../../components/ui.jsx";
import AvatarCropDialog from "./AvatarCropDialog.jsx";

/** Name, email, phone and the profile picture. Changing the phone also needs the current password (the server checks it). */
export default function EditProfile() {
  const nav = useNavigate();
  const { user } = useSession();
  const form = useForm({
    initial: { name: user.name ?? "", phone: user.phone ?? "", email: user.email ?? "", currentPassword: "" },
    fieldMap: { current_password: "currentPassword" },
    validate: (f) => {
      const errs = {};
      if (!f.name.trim()) errs.name = S.errorNameRequired;
      if (!validPhone(f.phone)) errs.phone = S.errorPhoneInvalid;
      if (f.phone.trim() !== user.phone && !f.currentPassword) errs.currentPassword = S.errorPasswordRequired;
      return errs;
    },
    submit: (f) => {
      const phoneChanged = f.phone.trim() !== user.phone;
      return Api.updateMe({
        name: f.name.trim(),
        phone: f.phone.trim(),
        // Empty clears it, like the other forms.
        email: f.email.trim() || null,
        ...(phoneChanged ? { current_password: f.currentPassword } : {}),
      });
    },
    onSuccess: (res) => {
      session.setUser(res.data);
      toast(S.profileSaved);
      nav(-1);
    },
  });
  const { values: f, set, errors } = form;
  const phoneChanged = f.phone.trim() !== user.phone;

  return (
    <FormPage title={S.editProfile} error={form.error} submitting={form.busy} onSave={form.save}>
      <AvatarEditor user={user} name={f.name} />
      <FormField
        label={S.name}
        autoComplete="name"
        value={f.name}
        onChange={(e) => set({ name: e.target.value })}
        error={errors.name}
      />
      <FormField
        label={S.emailOptional}
        type="email"
        autoComplete="email"
        dir="ltr"
        value={f.email}
        onChange={(e) => set({ email: e.target.value })}
        error={errors.email}
      />
      {/* Android has no phone field here. The PWA keeps it: food checkout sends a user whose phone the
          server refused here to fix it, and PATCH /me accepts a phone change (with the current password). */}
      <FormField
        label={S.phoneNumber}
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        dir="ltr"
        value={f.phone}
        onChange={(e) => set({ phone: phoneDigits(e.target.value) })}
        error={errors.phone}
      />
      {phoneChanged && (
        <>
          <p className="text-sm text-muted">{S.currentPasswordHint}</p>
          <FormField
            label={S.currentPassword}
            type="password"
            autoComplete="current-password"
            value={f.currentPassword}
            onChange={(e) => set({ currentPassword: e.target.value })}
            error={errors.currentPassword}
          />
        </>
      )}
    </FormPage>
  );
}

/**
 * The picture with «تغيير الصورة» / «شيل الصورة» (Android EditProfileScreen). A picked file goes through
 * the crop dialog, then up straight away: it is not part of «حفظ». The answer is the user, stored in
 * the session so every avatar in the app changes.
 */
function AvatarEditor({ user, name }) {
  const input = useRef(null);
  const [picked, setPicked] = useState(null);
  const [viewing, setViewing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const hasPhoto = !!user.avatar_url;

  const save = async (call) => {
    setBusy(true);
    setError(null);
    try {
      session.setUser((await call()).data);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    setError(null);
    const image = await loadImage(file);
    if (image) setPicked(image);
    else setError(new ApiError(S.errorImageUnreadable));
  };

  const closeCrop = () => {
    picked?.close?.();
    setPicked(null);
  };

  return (
    <div>
      <div className="flex items-center gap-3.5">
        <div className="relative">
          <UserAvatar
            user={{ name: name.trim() || user.name, avatar_url: user.avatar_url }}
            size={80}
            onClick={hasPhoto ? () => setViewing(true) : undefined}
          />
          {busy && (
            <div className="absolute inset-0 grid place-items-center rounded-[22px] bg-black/40" role="status">
              <span className="sr-only">{S.loading}</span>
              <span className="size-8 rounded-full border-4 border-white border-t-transparent animate-spin" />
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0 flex flex-col items-start gap-1.5">
          {/* Android GhostButton: full width, 44 high, surface2 fill. */}
          <GhostButton
            type="button"
            className="w-full h-11 rounded-[10px] bg-surface2 font-bold text-sm"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {S.changePhoto}
          </GhostButton>
          {hasPhoto && (
            <button
              type="button"
              className="px-3 py-2 text-sm font-bold text-bad disabled:opacity-50"
              disabled={busy}
              onClick={() => save(Api.deleteAvatar)}
            >
              {S.removePhoto}
            </button>
          )}
        </div>
        <input ref={input} type="file" accept="image/*" hidden aria-label={S.changePhoto} onChange={onFile} />
      </div>
      <ErrorBanner error={error} />

      {picked && (
        <AvatarCropDialog
          image={picked}
          onCancel={closeCrop}
          onConfirm={(blob) => {
            closeCrop();
            if (blob) save(() => Api.uploadAvatar(blob, imageFileName(blob, "avatar")));
            else setError(new ApiError(S.errorImageUnreadable));
          }}
        />
      )}
      {viewing && hasPhoto && <ImageViewer urls={[user.avatar_url]} onClose={() => setViewing(false)} />}
    </div>
  );
}
