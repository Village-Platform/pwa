// The images of a firm or an article while its form is open (Android AttachmentsDraft /
// applyAttachments in Attachments.kt). Nothing is sent until Save: then the removed images are
// deleted and the new ones uploaded, one request each, after the record itself is saved.
import type { Attachment } from "../api/types";

/** Mirrors ImageAttachments::MAX on the server (which still enforces it). */
export const MAX_ATTACHMENTS = 5;
/** Long side of an uploaded image (Android PHOTO_MAX_PX). The server takes up to 4 MB. */
export const ATTACHMENT_PX = 1920;

/**
 * A picked picture, encoded and waiting for Save. `preview` is an object URL for its thumbnail; `source`
 * is the file as it was picked, which every edit starts from.
 */
export interface AddedImage {
  key: string;
  blob: Blob;
  preview: string;
  source: File;
}

export interface AttachmentsDraft {
  existing: Attachment[];
  removed: number[];
  added: AddedImage[];
}

export const emptyDraft = (existing: Attachment[] = []): AttachmentsDraft => ({ existing, removed: [], added: [] });

export const keptOf = (d: AttachmentsDraft) => d.existing.filter((a) => !d.removed.includes(a.id));
export const countOf = (d: AttachmentsDraft) => keptOf(d).length + d.added.length;
export const remainingOf = (d: AttachmentsDraft) => Math.max(0, MAX_ATTACHMENTS - countOf(d));
export const hasChanges = (d: AttachmentsDraft) => d.removed.length > 0 || d.added.length > 0;

/** Adds what fits; the rest is dropped (as on Android). */
export const addImages = (d: AttachmentsDraft, images: AddedImage[]): AttachmentsDraft => ({
  ...d,
  added: [...d.added, ...images.slice(0, remainingOf(d))],
});
export const removeExisting = (d: AttachmentsDraft, id: number): AttachmentsDraft =>
  d.removed.includes(id) ? d : { ...d, removed: [...d.removed, id] };
export const removeAdded = (d: AttachmentsDraft, key: string): AttachmentsDraft => ({
  ...d,
  added: d.added.filter((a) => a.key !== key),
});
/** Puts an edited picture in place of the one with `key`, with a new preview. The caller revokes the old one. */
export const replaceAdded = (d: AttachmentsDraft, key: string, blob: Blob): AttachmentsDraft => ({
  ...d,
  added: d.added.map((a) => (a.key === key ? { ...a, blob, preview: URL.createObjectURL(blob) } : a)),
});

/** Where applyAttachments stopped: `draft` holds what is left to do, `error` the failure. */
export interface AttachmentsResult<T> {
  draft: AttachmentsDraft;
  last: T | null;
  error: unknown;
}

/**
 * Sends a draft for a saved record: removals first (they free slots), then each new image. Stops at
 * the first failure and returns what is left, so saving again retries only that. `last` is the record
 * as the server returned it after the last call that worked: an added image may send it back to review.
 */
export async function applyAttachments<T>(
  draft: AttachmentsDraft,
  remove: (id: number) => Promise<T>,
  add: (image: AddedImage) => Promise<T>,
  attachmentsOf: (record: T) => Attachment[] | undefined,
): Promise<AttachmentsResult<T>> {
  let left = draft;
  let last: T | null = null;
  for (const id of draft.removed) {
    try {
      last = await remove(id);
    } catch (error) {
      return { draft: left, last, error };
    }
    left = { ...left, existing: attachmentsOf(last) ?? left.existing, removed: left.removed.filter((r) => r !== id) };
  }
  for (const image of draft.added) {
    try {
      last = await add(image);
    } catch (error) {
      return { draft: left, last, error };
    }
    left = {
      ...left,
      existing: attachmentsOf(last) ?? left.existing,
      added: left.added.filter((a) => a.key !== image.key),
    };
  }
  return { draft: left, last, error: null };
}
