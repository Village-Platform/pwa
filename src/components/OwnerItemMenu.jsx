import { useEffect, useId, useRef, useState } from "react";
import Icon from "./Icon.jsx";
import { Dialog } from "./ui.jsx";
import { S } from "../lib/strings";

/**
 * The ⋮ menu on a record the user may manage (Android `OwnerItemMenu`): «تعديل» and a red «حذف» that
 * asks first. Each item shows only when its callback is set; nothing renders when neither is.
 * `busy` shows a spinner in place of ⋮ (the record is being deleted). `overPhoto` draws the button
 * like the other round buttons over a photo header. `label` is the button's accessible name;
 * `deleteLabel` renames the delete item (default «حذف»).
 *
 *   <OwnerItemMenu label={S.myFirmMore} deleteTitle={S.deleteFirmTitle} deleteBody={S.deleteFirmBody(name)}
 *     onEdit={() => nav(`/firms/${id}/edit`)} onDelete={() => remove(id)} busy={deleting} />
 */
export default function OwnerItemMenu({
  label = S.more,
  deleteLabel = S.delete,
  deleteTitle,
  deleteBody,
  onEdit,
  onDelete,
  busy = false,
  overPhoto = false,
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector('[role="menuitem"]')?.focus();
    const onDown = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!onEdit && !onDelete) return null;

  const size = overPhoto ? "w-10 h-10" : "w-12 h-12";
  if (busy) {
    return (
      <span className={`${size} grid place-items-center shrink-0`} role="status" aria-label={S.loading}>
        <span
          className={`w-5 h-5 rounded-full border-2 border-t-transparent animate-spin ${overPhoto ? "border-white" : "border-primary"}`}
        />
      </span>
    );
  }

  const choose = (fn) => (e) => {
    e.stopPropagation();
    setOpen(false);
    fn();
  };

  return (
    // Clicks inside never reach a clickable card around the menu.
    <div ref={root} className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
        className={
          overPhoto
            ? `${size} rounded-full bg-black/35 text-white grid place-items-center backdrop-blur-sm`
            : `${size} rounded-full text-muted grid place-items-center active:bg-surface2`
        }
      >
        <Icon name="moreVert" />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute top-full inset-e-0 z-30 mt-1 min-w-40 rounded-xl border border-line bg-surface py-1 shadow-lg"
        >
          {onEdit && (
            <button
              type="button"
              role="menuitem"
              onClick={choose(onEdit)}
              className="flex w-full items-center gap-3 px-4 h-12 text-start text-ink active:bg-surface2"
            >
              <Icon name="edit" size={20} />
              {S.edit}
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              role="menuitem"
              onClick={choose(() => setConfirm(true))}
              className="flex w-full items-center gap-3 px-4 h-12 text-start text-bad active:bg-surface2"
            >
              <Icon name="trash" size={20} />
              {deleteLabel}
            </button>
          )}
        </div>
      )}
      {confirm && onDelete && (
        <Dialog
          danger
          title={deleteTitle}
          body={deleteBody}
          confirm={S.delete}
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            onDelete();
          }}
        />
      )}
    </div>
  );
}
