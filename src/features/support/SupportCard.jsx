import { S } from "../../lib/strings";
import Icon from "../../components/Icon.jsx";
import { SurfaceCard } from "../../components/ui.jsx";

/**
 * «ادعم أجهور الكبرى»: opens the supporter plans (Android ui/support/SupportCard.kt). On Home it has a
 * close X (`onClose`), on the profile a chevron. Callers show it only while support is offered.
 */
export default function SupportCard({ onOpen, onClose, className = "" }) {
  return (
    <SurfaceCard className={`flex items-center ${className}`}>
      <button
        onClick={onOpen}
        className="flex-1 min-w-0 flex items-center gap-3 p-3.5 text-start rounded-xl active:bg-surface2"
      >
        <span className="size-11 shrink-0 rounded-[14px] bg-primary/12 grid place-items-center">
          <Icon name="volunteerActivism" className="text-brand" />
        </span>
        <span className="flex-1 min-w-0 space-y-0.5">
          <span className="block font-bold">{S.supportCardTitle}</span>
          <span className="block text-sm text-muted">{S.supportCardBody}</span>
        </span>
        {!onClose && <Icon name="chevron" className="text-muted" />}
      </button>
      {onClose && (
        <button
          onClick={onClose}
          className="p-2.5 me-1.5 rounded-full active:bg-surface2"
          aria-label={S.supportCardClose}
        >
          <Icon name="close" size={20} className="text-muted" />
        </button>
      )}
    </SurfaceCard>
  );
}
