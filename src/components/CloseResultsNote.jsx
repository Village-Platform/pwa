import { S } from "../lib/strings";

/** Above results that hold close spellings of the words typed (`meta.approximate`). */
export default function CloseResultsNote({ className = "" }) {
  return (
    <p role="status" className={`text-sm text-muted ${className}`}>
      {S.closeResults}
    </p>
  );
}
