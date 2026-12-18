import type { User } from "../api/types";

/**
 * Who may edit or delete a firm, post or listing (Android `ContentAccess` in Submissions.kt): a signed-in
 * user, when the server's `can` says so, or (without `can`) when they own it. A UI hint only: the
 * server still decides every request.
 */
export interface OwnedRecord {
  /** A firm's owner. */
  owner_id?: number | null;
  /** A post's author. */
  author?: { id: number } | null;
  can?: { update?: boolean; destroy?: boolean } | null;
}

type Viewer = Pick<User, "id"> | null | undefined;

/** The id of the user who owns the record: a firm's owner or a post's author. */
export function ownerId(record: OwnedRecord): number | null {
  return record.owner_id ?? record.author?.id ?? null;
}

const owns = (record: OwnedRecord, user: Viewer) => !!user && ownerId(record) === user.id;

export function canEdit(record: OwnedRecord, user: Viewer): boolean {
  return !!user && (record.can?.update ?? owns(record, user));
}

export function canDelete(record: OwnedRecord, user: Viewer): boolean {
  return !!user && (record.can?.destroy ?? owns(record, user));
}
