import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { initTheme } from "./lib/theme";
import { startAppConfig } from "./lib/appConfig";
import { initAnalytics, installErrorReporting, setAnalyticsUser } from "./lib/analytics";
import { refreshPush } from "./lib/push";
import { startSwUpdates } from "./lib/swUpdate";
import { session } from "./lib/session";
import { startSupportPrompt } from "./lib/supportPrompt";
import "./index.css";

initTheme();
startAppConfig();
startSupportPrompt();
// Firebase (Analytics, push). Each does nothing when the build has no Firebase config.
initAnalytics();
installErrorReporting();
let signedInAs = session.get().user?.id ?? null;
setAnalyticsUser(signedInAs, session.get().user?.role);
refreshPush();
// Sign-in, sign-out or another account: re-tag analytics and re-register push for the new owner.
session.subscribe(() => {
  const user = session.get().user;
  if ((user?.id ?? null) === signedInAs) return;
  signedInAs = user?.id ?? null;
  setAnalyticsUser(signedInAs, user?.role);
  refreshPush();
});
// A new deploy waits for the user's tap on the update bar (UpdateReadyBar), never reloads by itself.
startSwUpdates();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
