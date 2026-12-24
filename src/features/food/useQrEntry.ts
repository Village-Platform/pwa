import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { track } from "../../lib/analytics";

/**
 * Counts a visit that came from a printed QR code (the backend's /q/ links add `src=qr`), then drops
 * the mark from the address, so a reload, going back or a shared link does not count again.
 */
export function useQrEntry(): void {
  const navigate = useNavigate();
  const { pathname, search, hash, state } = useLocation();
  const counted = useRef(false);

  useEffect(() => {
    const query = new URLSearchParams(search);
    if (counted.current || query.get("src") !== "qr") return;
    counted.current = true;
    track("food_opened", { entry: "qr" });
    query.delete("src");
    navigate({ pathname, search: query.toString(), hash }, { replace: true, state });
  }, [navigate, pathname, search, hash, state]);
}
