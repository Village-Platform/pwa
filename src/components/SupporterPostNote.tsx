import type { ReactNode } from "react";
import Icon from "./Icon.jsx";

/** In a supporter's post forms, in place of the review note: what they post goes live at once. */
export default function SupporterPostNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 rounded-2xl border border-primary/35 bg-primary/10 p-3 text-[13px] leading-[22px]">
      <Icon name="electricBolt" size={20} className="shrink-0 text-brand" />
      {children}
    </p>
  );
}
