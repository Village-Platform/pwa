import { asset } from "../lib/asset";
import { S } from "../lib/strings";
import Icon from "./Icon.jsx";
import { PalmMark } from "./UserName";

/**
 * The brand-gradient cover of a profile (Android UserProfileScreen ProfileHeader; the social profile
 * reuses it): forest green into gold with a faint logo mark, and a back button over it. The gradient
 * is the logo's own colours, the same in both themes. `actions` go at the other end of the top row.
 * `supporter`: the colour of ripe dates with two palms instead.
 */
export default function ProfileCover({ onBack, actions, height = 150, supporter = false }) {
  return (
    <div
      className="relative overflow-hidden"
      data-testid={supporter ? "supporter-cover" : undefined}
      style={{
        height,
        background: supporter
          ? "linear-gradient(120deg, #4A1732, #7A2B52)"
          : "linear-gradient(135deg, #0B3727, #1D5B3F, rgb(196 138 52 / 0.85))",
      }}
    >
      {supporter ? (
        <>
          <PalmMark className="absolute -bottom-6 -end-3.5 size-[160px] text-white opacity-20" />
          <PalmMark className="absolute -bottom-5 end-[108px] size-[104px] text-white opacity-12" />
        </>
      ) : (
        <img
          src={asset("brand/mark_cream.png")}
          alt=""
          className="absolute top-1/2 -translate-y-1/2 start-6 size-[90px] object-contain opacity-10"
        />
      )}
      <div className="relative flex justify-between p-3 pt-safe">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label={S.back}
            className="w-10 h-10 rounded-full bg-black/35 text-white grid place-items-center backdrop-blur-sm"
          >
            <Icon name="back" />
          </button>
        ) : (
          <span />
        )}
        {actions}
      </div>
    </div>
  );
}
