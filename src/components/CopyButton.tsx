import { useEffect, useState } from "react";
import { S } from "../lib/strings";
import Icon from "./Icon.jsx";

/** «انسخ», which reads «اتنسخ ✓» for 2 s after a tap. */
export default function CopyButton({ text, onCopy }: { text: string; onCopy?: () => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = () => {
    // Inside the click handler, so it counts as a user gesture (needed on iOS).
    navigator.clipboard?.writeText(text).catch(() => {});
    onCopy?.();
    setCopied(true);
  };

  return (
    <button
      type="button"
      onClick={copy}
      className="flex items-center gap-1 px-2 py-2 rounded-lg text-brand font-semibold active:bg-surface2"
    >
      <Icon name="contentCopy" size={18} />
      <span role="status">{copied ? S.supportCopied : S.supportCopyAccount}</span>
    </button>
  );
}
