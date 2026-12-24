import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { initTheme } from "./lib/theme";
import { startAppConfig } from "./lib/appConfig";
import { initAnalytics, installErrorReporting, setAnalyticsUser } from "./lib/analytics";
import { registerInstall } from "./lib/push";
import { startSwUpdates } from "./lib/swUpdate";
import { session } from "./lib/session";
import { startSupportPrompt } from "./lib/supportPrompt";
import "./index.css";

initTheme();
startAppConfig();
startSupportPrompt();
// Firebase Analytics. Does nothing when the build has no Firebase config.
initAnalytics();
installErrorReporting();
let signedInAs = session.get().user?.id ?? null;
setAnalyticsUser(signedInAs, session.get().user?.role);
// The server learns this install's platform and version, with or without push (like Android).
registerInstall();
// Sign-in, sign-out or another account: re-tag analytics and register the install for its new owner.
session.subscribe(() => {
  const user = session.get().user;
  if ((user?.id ?? null) === signedInAs) return;
  signedInAs = user?.id ?? null;
  setAnalyticsUser(signedInAs, user?.role);
  registerInstall();
});
// A new deploy waits for the user's tap on the update bar (UpdateReadyBar), never reloads by itself.
startSwUpdates();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
