import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { GhostButton, MessageBox } from "../../components/ui.jsx";

/** The screen's main button, kept at the bottom. */
export const BottomBar = ({ children }: { children: ReactNode }) => (
  <div className="sticky bottom-0 z-10 border-t border-line bg-surface pb-safe">
    <div className="px-4 py-3">{children}</div>
  </div>
);

/** Nothing to choose or pay with: says why, with a way out. */
export function DeadEnd({ text, action, to }: { text: string; action: string; to: string }) {
  const nav = useNavigate();
  return (
    <div className="flex flex-col items-center">
      <MessageBox text={text} />
      <GhostButton onClick={() => nav(to, { replace: true })}>{action}</GhostButton>
    </div>
  );
}
