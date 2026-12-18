import { useState } from "react";
import { Api } from "../../api/endpoints";
import { S } from "../../lib/strings";
import { toast } from "../../components/Toast.jsx";
import { ErrorBanner, GoldButton, Modal, TextArea } from "../../components/ui.jsx";

const REASONS = ["fraud", "prohibited", "wrong_info", "duplicate", "other"];
const NOTE_MAX = 500;

/**
 * «ليه بتبلّغ عن الإعلان ده؟» (Android ReportListingSheet): a reason, an optional note, send. The
 * server's message shows in a banner (409 already_reported, 429); success thanks the user and closes.
 */
export default function ReportSheet({ listingId, onClose }) {
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  const send = async () => {
    if (!reason || sending) return;
    setSending(true);
    setError(null);
    try {
      await Api.reportListing(listingId, reason, note);
      toast(S.listingReportThanks);
      onClose();
    } catch (e) {
      setError(e);
      setSending(false);
    }
  };

  return (
    <Modal sheet title={S.listingReportTitle} onClose={onClose}>
      <div role="radiogroup" aria-label={S.listingReportTitle} className="mt-3 space-y-1">
        {REASONS.map((r) => (
          <label key={r} className="flex items-center gap-3 h-11 px-1 rounded-lg active:bg-surface2">
            <input
              type="radio"
              name="report-reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="w-5 h-5 accent-primary"
            />
            <span className="font-semibold">{S.reportReason[r]}</span>
          </label>
        ))}
      </div>
      <div className="mt-3">
        <TextArea
          label={S.listingReportNote}
          rows={3}
          maxLength={NOTE_MAX}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      <ErrorBanner error={error} />
      <GoldButton className="w-full mt-3" disabled={!reason || sending} onClick={send}>
        {sending ? S.loading : S.listingReportSend}
      </GoldButton>
    </Modal>
  );
}
