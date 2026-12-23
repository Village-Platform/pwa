import { BrowserRouter, Route, Routes, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useEffect, useState } from "react";
import TabBar from "./components/TabBar.jsx";
import ToastHost from "./components/Toast.jsx";
import UpdateReadyBar from "./components/UpdateReadyBar.jsx";
import AddSheetHost from "./components/AddSheet.jsx";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { useOnline } from "./lib/hooks";
import { trackScreen } from "./lib/analytics";
import { S } from "./lib/strings";
import { MessageBox, ScreenTitle } from "./components/ui.jsx";
import { routes, guarded, TAB_PATHS } from "./routes.jsx";
import Welcome, { welcomeDone } from "./features/welcome/Welcome.jsx";
import Guide from "./features/guide/Guide";
import { guideSeen } from "./lib/guide";
import { SupportPromptHost } from "./features/support/SupportPromptSheet.jsx";

function Shell() {
  const { pathname } = useLocation();
  const nav = useNavigate();
  const navType = useNavigationType();
  const online = useOnline();
  // Welcome once, on the first visit to the start page only: a shared deep link opens directly.
  const [showWelcome, setShowWelcome] = useState(() => !welcomeDone() && pathname === "/");
  // The user guide once, after Welcome, by the same rule. «عندي حساب» on Welcome waits for it.
  const [showGuide, setShowGuide] = useState(() => !guideSeen() && pathname === "/");
  const [loginNext, setLoginNext] = useState(false);
  // A notification opened another screen meanwhile: that comes first, the guide waits for the next start.
  if (showGuide && pathname !== "/") setShowGuide(false);
  const showTabs = TAB_PATHS.includes(pathname);
  // The story viewer replaces its URL as it moves between authors: that is one screen, kept mounted.
  const screenKey = pathname.startsWith("/stories/") ? "/stories" : pathname;
  // A new screen starts at the top; Back/Forward (POP) leaves the scroll alone so the list is where the
  // user left it. Block body: newer Chrome returns a Promise from scrollTo, which React would take as a cleanup.
  useEffect(() => {
    if (navType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navType]);
  useEffect(() => trackScreen(pathname), [pathname]);

  if (showWelcome) {
    return (
      <Welcome
        onDone={(login) => {
          setShowWelcome(false);
          if (login && showGuide) setLoginNext(true);
          else if (login) nav("/login", { state: { from: "/" } });
        }}
      />
    );
  }

  if (showGuide) {
    return (
      <Guide
        source="start"
        onDone={() => {
          setShowGuide(false);
          if (loginNext) nav("/login", { state: { from: "/" } });
        }}
      />
    );
  }

  return (
    <div className={`max-w-xl mx-auto min-h-screen ${showTabs ? "pb-24" : ""}`}>
      {!online && (
        <div className="sticky top-0 z-40 bg-ink text-page text-center text-sm py-1.5 pt-safe">{S.offline}</div>
      )}
      {/* key: navigating to another screen clears a previous crash */}
      <ErrorBoundary key={screenKey}>
        <Routes>
          {routes.map((r) => (
            <Route key={r.path} path={r.path} element={guarded(r)} />
          ))}
          <Route
            path="*"
            element={
              <>
                <ScreenTitle title="" />
                <MessageBox text={S.notFound} />
              </>
            }
          />
        </Routes>
      </ErrorBoundary>
      {showTabs && <TabBar />}
      <UpdateReadyBar aboveTabs={showTabs} />
      <AddSheetHost />
      <ToastHost />
      <SupportPromptHost />
    </div>
  );
}

// Served from Vite's base URL ("/" on a custom domain, "/pwa/" as a GitHub Pages project site).
const BASENAME = import.meta.env.BASE_URL.replace(/\/$/, "") || "/";

export default function App() {
  return (
    <BrowserRouter basename={BASENAME}>
      <Shell />
    </BrowserRouter>
  );
}
