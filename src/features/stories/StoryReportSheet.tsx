import { useState } from "react";
import { ApiError } from "../../api/client";
import { Api } from "../../api/endpoints";
import type { StoryReportReason } from "../../api/types";
import { toast } from "../../components/Toast.jsx";
import { ErrorBanner, GoldButton, Modal, TextArea } from "../../components/ui.jsx";
import { S } from "../../lib/strings";

const REASONS: StoryReportReason[] = ["inappropriate", "harassment", "spam", "false_info", "other"];
const NOTE_MAX = 500;

interface Props {
  storyId: number;
  onClose: () => void;
  /** The server no longer has the story. */
  onGone: () => void;
}

/** «بلّغ عن القصة»: a reason, an optional note, send. */
export default function StoryReportSheet({ storyId, onClose, onGone }: Props) {
  const [reason, setReason] = useState<StoryReportReason | null>(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const send = async () => {
    if (!reason || sending) return;
    setSending(true);
    setError(null);
    try {
      await Api.reportStory(storyId, reason, note);
      toast(S.storyReportSent);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return onGone();
      if (e instanceof ApiError && e.code === "already_reported") {
        toast(S.storyAlreadyReported);
        return onClose();
      }
      setError(e);
      setSending(false);
    }
  };

  return (
    <Modal sheet title={S.storyReport} onClose={onClose}>
      <div role="radiogroup" aria-label={S.storyReport} className="mt-3 space-y-1">
        {REASONS.map((r) => (
          <label key={r} className="flex h-11 items-center gap-3 rounded-lg px-1 active:bg-surface2">
            <input
              type="radio"
              name="story-report-reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="size-5 accent-primary"
            />
            <span className="font-semibold">{S.storyReportReasons[r]}</span>
          </label>
        ))}
      </div>
      <div className="mt-3">
        <TextArea
          label={S.listingReportNote}
          rows={3}
          error={undefined}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(e: { target: { value: string } }) => setNote(e.target.value)}
        />
      </div>
      <ErrorBanner error={error} onRetry={undefined} />
      <GoldButton className="mt-3 w-full" disabled={!reason || sending} onClick={send}>
        {sending ? S.loading : S.listingReportSend}
      </GoldButton>
    </Modal>
  );
}
