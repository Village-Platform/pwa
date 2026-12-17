import { useNavigate } from "react-router-dom";
import { Api } from "../../api/endpoints";
import { usePaged } from "../../lib/hooks";
import { firmStatusLabel, firmStatusTone } from "../../lib/format";
import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import PullToRefresh from "../../components/PullToRefresh.jsx";
import PagedList from "../../components/PagedList.jsx";
import { Badge, FirmVerifiedBadge, IconTile, ScreenTitle, SurfaceCard } from "../../components/ui.jsx";

/** The owner's own firms, pending and suspended ones included, each with its status. */
export default function MyFirms() {
  const nav = useNavigate();
  const list = usePaged((page) => Api.myFirms({ page }), []);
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
          skeletons={[3, 1]}
          empty={S.noMyFirms}
          className="px-4 pt-4 space-y-2.5"
          renderItem={(f) => <MyFirmCard key={f.id} firm={f} onClick={() => nav(`/firms/${f.id}`)} />}
        />
      </PullToRefresh>
    </div>
  );
}

/**
 * One of the owner's firms, as in the designs: icon, name and category with the status badge at the
 * end, then a short note on what the status means for them (red when the firm was rejected).
 */
function MyFirmCard({ firm, onClick }) {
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
  return (
    <button onClick={onClick} className="w-full text-start">
      <SurfaceCard className="p-3 active:bg-surface2">
        <div className="flex items-center gap-3">
          <IconTile url={firm.category?.icon_url} size={42} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1 min-w-0">
              <p className="font-bold truncate">{firm.name}</p>
              <FirmVerifiedBadge verified={firm.verified} size={14} />
            </div>
            <p className="text-sm text-muted truncate">{firm.category?.name}</p>
          </div>
          <Badge tone={firmStatusTone(firm.status)}>{firmStatusLabel(firm, S)}</Badge>
        </div>
        <p
          className={`mt-2.5 rounded-lg px-3 py-2 text-sm ${rejected ? "bg-bad/10 text-bad" : "bg-surface2 text-muted"}`}
        >
          {note}
        </p>
      </SurfaceCard>
    </button>
  );
}
