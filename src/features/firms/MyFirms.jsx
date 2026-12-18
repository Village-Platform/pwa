import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { usePaged } from "../../lib/hooks";
import { firmCover, firmStatusLabel, firmStatusTone } from "../../lib/format";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import PagedList from "../../components/PagedList.jsx";
import OwnerItemMenu from "../../components/OwnerItemMenu.jsx";
import { toast } from "../../components/Toast.jsx";
import { recordPositive } from "../../lib/supportPrompt";
import { Badge, FirmVerifiedBadge, PhotoOrMark, ScreenTitle, SurfaceCard } from "../../components/ui.jsx";

/** The owner's own firms, pending and suspended ones included, each with its status. */
export default function MyFirms() {
  const nav = useNavigate();
  const list = usePaged((page) => Api.myFirms({ page }), []);
  const [removed, setRemoved] = useState(() => new Set()); // deleted here, until the next refresh
  const [deletingId, setDeletingId] = useState(null);

  const remove = async (firm) => {
    setDeletingId(firm.id);
    try {
      await Api.deleteFirm(firm.id);
      recordPositive();
      setRemoved((s) => new Set(s).add(firm.id));
      toast(S.firmDeleted);
    } catch (e) {
      toast(e.message);
    } finally {
      setDeletingId(null);
    }
  };
  return (
    <div className="pb-6">
      <ScreenTitle
        title={S.myFirms}
        action={
          <button onClick={() => nav("/firms/new")} className="p-2 text-brand" aria-label={S.addFirm}>
            <Icon name="plus" size={26} />
          </button>
        }
      />
      <PullToRefresh onRefresh={list.refresh}>
        <PagedList
          list={list}
          items={list.items.filter((f) => !removed.has(f.id))}
          skeletons={[3, 1]}
          empty={S.noMyFirms}
          className="px-4 pt-4 space-y-2.5"
          renderItem={(f) => (
            <MyFirmCard
              key={f.id}
              firm={f}
              onClick={() => nav(`/firms/${f.id}`)}
              menu={
                <OwnerItemMenu
                  label={S.myFirmMore}
                  deleteTitle={S.deleteFirmTitle}
                  deleteBody={S.deleteFirmBody(f.name)}
                  // All the user's own; the server's `can` narrows it.
                  onEdit={f.can?.update !== false ? () => nav(`/firms/${f.id}/edit`) : null}
                  onDelete={f.can?.destroy !== false ? () => remove(f) : null}
                  busy={deletingId === f.id}
                />
              }
            />
          )}
        />
      </PullToRefresh>
    </div>
  );
}

/**
 * One of the owner's firms, as in the designs: icon, name and category with the status badge at the
 * end, then a short note on what the status means for them (red when the firm was rejected).
 */
function MyFirmCard({ firm, onClick, menu }) {
  const rejected = firm.status === "suspended" && !!firm.rejection_reason;
  const note = rejected ? (
    <>
      <span className="font-bold">{S.rejectReason}: </span>
      <span>{firm.rejection_reason}</span>
    </>
  ) : firm.status === "pending" ? (
    S.firmReviewNote
  ) : firm.status === "suspended" ? (
    S.myFirmNoteSuspended
  ) : (
    S.myFirmNoteActive
  );
  // The card opens the firm; the ⋮ menu sits beside that button, never inside it.
  return (
    <SurfaceCard className="p-3">
      <div className="flex items-center gap-3">
        <button onClick={onClick} className="flex-1 min-w-0 flex items-center gap-3 text-start">
          <div className="size-[42px] shrink-0 rounded-xl overflow-hidden">
            <PhotoOrMark url={firmCover(firm)} className="size-full" markFraction={0.6} />
          </div>
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-1 min-w-0">
              <span className="font-bold truncate">{firm.name}</span>
              <FirmVerifiedBadge verified={firm.verified} size={14} />
            </span>
            <span className="block text-sm text-muted truncate">{firm.category?.name}</span>
          </span>
          <Badge tone={firmStatusTone(firm.status)}>{firmStatusLabel(firm, S)}</Badge>
        </button>
        <div className="-my-2 -me-2">{menu}</div>
      </div>
      <p
        className={`mt-2.5 rounded-lg px-3 py-2 text-sm ${rejected ? "bg-bad/10 text-bad" : "bg-surface2 text-muted"}`}
      >
        {note}
      </p>
    </SurfaceCard>
  );
}
