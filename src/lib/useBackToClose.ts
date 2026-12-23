import { useCallback, useEffect, useRef } from "react";

let openings = 0;

/**
 * While an overlay is open the page has one more history entry, tagged `flag`, so the phone's back
 * button closes the overlay instead of leaving the page. Returns the function every other way of
 * closing must call: it drops that entry (which fires `onDismiss` through popstate) or, if it is
 * gone, dismisses directly. Overlays stacked on each other need different flags.
 *
 * Each opening marks its entry with its own token: history.state outlives a reload, and Forward can land
 * on an older overlay's entry, so the flag alone does not say the entry is ours.
 */
export function useBackToClose(flag: string, onDismiss: () => void): () => void {
  const latest = useRef(onDismiss);
  useEffect(() => {
    latest.current = onDismiss;
  });
  // Set while our back() is on its way: it is asynchronous, so the entry still looks like ours and a
  // second back() would leave the page.
  const closing = useRef(false);
  const token = useRef("");

  useEffect(() => {
    closing.current = false;
    // The time keeps it apart from a token made before a reload, when the count starts again.
    const mine = `${Date.now()}-${++openings}`;
    token.current = mine;
    // Pushed a tick later: StrictMode's mount-unmount-mount then pushes once. A back() from the first
    // cleanup would land after the second push and close the overlay it just opened.
    const push = setTimeout(() => history.pushState({ ...history.state, [flag]: mine }, ""));
    // Back lands on an entry without our token.
    const onPop = () => {
      closing.current = false;
      if (history.state?.[flag] !== mine) latest.current();
    };
    addEventListener("popstate", onPop);
    return () => {
      clearTimeout(push);
      removeEventListener("popstate", onPop);
      // Closed some other way (the parent unmounting): drop the entry we added.
      if (history.state?.[flag] === mine && !closing.current) history.back();
    };
  }, [flag]);

  return useCallback(() => {
    if (closing.current) return;
    if (history.state?.[flag] === token.current) {
      closing.current = true;
      history.back();
    } else latest.current();
  }, [flag]);
}
