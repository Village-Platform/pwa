# Aghour Web (PWA) — أجهور الكبرى

The iPhone (and any browser) version of the Aghour village app: a Progressive Web App on the same
Rails API as the Android app (`/api/v1/`). iPhone users install it from Safari with
Share → "Add to Home Screen" (the app shows a guide).

Stack: React 19, React Router 7, Vite 8, Tailwind 4, `vite-plugin-pwa` (Workbox). Needs Node 22.22+, 24.15+ or 26+
(the test environment, jsdom 31, requires it); `.nvmrc` pins 24, which CI and deploys use.

## Run

```bash
cp .env.example .env         # VITE_API_URL, must end with /api/v1/
npm install
npm run dev                  # http://localhost:5173 (no service worker in dev)
npm run build && npm run preview   # production build + service worker on :4173
```

### On the Android emulator

```bash
~/Android/Sdk/emulator/emulator -avd Medium_Phone_API_37.0 &
~/Android/Sdk/platform-tools/adb reverse tcp:4173 tcp:4173   # emulator localhost → this machine
```

Open `http://localhost:4173` in the emulator's Chrome. Using `localhost` (not `10.0.2.2`) matters:
service workers and install only run in a secure context, and localhost counts as one.
A real install (WebAPK) needs a public HTTPS deploy.

### Against a local API (signed-in flows)

```bash
# backend repo: Postgres in Docker on 5434, Rails on 3000
docker compose up -d db && bin/rails db:prepare && bin/rails s -p 3000
# this repo: a build that talks to it
VITE_API_URL=http://localhost:3000/api/v1/ npx vite build --outDir /tmp/aghour-local --emptyOutDir
npx vite preview --outDir /tmp/aghour-local --port 4175
```

Register a throwaway user in the app.

## Releases and versions

Merging to `main` deploys nothing. The live site is always the **latest release** on the Releases page,
and its tag is the app's version:

1. Releases → Draft a new release → new tag `v1.2.0` (semver, higher than the current latest), target
   `main`, leave "Set as the latest release" ticked and "Set as a pre-release" unticked → Publish release.
   No version bump in `package.json` is needed: the tag is the version.
2. `.github/workflows/deploy.yml` checks the tag (`vMAJOR.MINOR.PATCH`, on `main`), runs lint, format,
   types and tests, builds with `VITE_APP_VERSION=1.2.0` and publishes.

A release that is not the latest (a pre-release, or one published with "latest" unticked) does not
deploy. To redeploy the latest release: Actions → Deploy to GitHub Pages → Run workflow (any branch).
Any other build (dev server, tests, local `npm run build`) is `<package.json version>-dev`.

The version (`src/lib/version.ts`) reaches the server three ways: the `X-App-Version` and
`X-App-Platform: ios` headers on every API call (the server's per-version request metrics), `app_version`
in `PUT devices/:installation_id`, which every install sends on start, with or without push (shown on the
device in the admin dashboard),
and the About box (in Settings, or under Account for a guest).

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` publishes each release (see Releases and versions above):
https://village-platform.github.io/pwa/

- The `github-pages` environment (Settings → Environments) must allow tags `v*`: deploys run on the
  release tag, not on `main`.
- Built with `BASE_PATH=/pwa/` (a project site lives under the repo name). All public files go
  through `asset()` / `import.meta.env.BASE_URL`, and the router uses it as `basename`.
- Pages has no rewrites, so the workflow copies `index.html` to `404.html`: a deep link such as
  `/pwa/firms/12` loads the app (with HTTP status 404, which browsers and iOS ignore).
- Pages sends `Cache-Control: max-age=600` for every file and it cannot be changed. The service worker
  still updates: browsers check `sw.js` past the HTTP cache. A new build installs in the background and
  waits; the app shows "update ready" and switches only when the user taps it (see Design notes).
- Custom domain later (e.g. `app.dorfsys.com`): add it under Settings → Pages, a CNAME record at
  Cloudflare, and the repository variable `BASE_PATH=/`. Then set the backend's `CORS_ORIGINS`.

## v1 scope (same behaviour as the Android app for guests and normal users)

- **Everyone:** one search from Home over firms, the market, restaurants, articles and emergency numbers (`/search`), Welcome (first launch), Home (greeting, bell, categories, cover banner, featured firms,
  latest news, emergency numbers card, pull to refresh), Explore, Firm, News, Article, Notifications, appearance
  dialog (حسابي, or Settings when signed in), install guide, offline reading, emergency directory (`/emergency`:
  works offline from a bundled list and the last saved copy, search that ignores Arabic spelling differences, filters, one-tap `tel:` calls).
- **Guests:** Login / Register (return to the screen that asked), guest inbox via `X-Installation-Id`
  (every install registers on start, so broadcasts reach it with or without push).
- **Signed in:** profile, My firms, add / edit / delete a firm (location by GPS,
  Google Maps link or numbers), owner controls on the firm page, add / edit / delete an article,
  edit profile, shortcuts on the profile to my orders, my listings and favorites, and Settings (`/settings`:
  change password, notifications, appearance, about, contact, logout, delete account).
- **Also signed in:** My articles with review status, unread filter.
- **Supporting with a paid plan (aghour#450):** choose a plan, pay by InstaPay or Vodafone Cash, send the
  proof, follow the request and hide the supporter look (`/support/plans`, `/support/pay`, `/support/status`).
  Every support button and old links go to `/support`, which opens the plans, or a supporter's status.
- **Reviewers (`admin`, `super_admin`):** the review queue (`/review`), and approve / reject with a
  reason on a firm or article page. The queue opens from the profile. The buttons show only when
  the server's `can.review` says so.

Not yet: super-admin category and plan editors (use the server's `/admin` dashboard). Web push is
built but waits for the backend (see Firebase below).

## Development

```bash
npm run check          # lint + format check + typecheck + tests + build: run before every commit
npm run typecheck      # tsc --noEmit
npm test               # Vitest + Testing Library (jsdom); `npm run test:watch` while working
npx vitest run tests/lib   # one folder or file
npm run lint           # ESLint; `npm run format` writes Prettier formatting
```

CI runs lint, the format check, the type check and the tests before building.

### Layout

```
src/
  features/<name>/   one folder per feature: its screens, its components, and routes.jsx
  routes.jsx         composes every feature's routes, defines the route guards
  api/               client.js (auth, guest token, errors, uploads) + one module per domain;
                     endpoints.js combines them as `Api`
  components/        shared UI (ui.jsx kit, PagedList, ReviewControls, FeatureGate, ...)
  lib/               hooks (useLoad, usePaged, useShare), useForm, errors, features (flags), session,
                     strings (all Arabic copy), format
tests/               all tests, mirroring src/ (tests/lib/hooks.test.tsx tests src/lib/hooks.ts)
  setup.ts           test environment (in-memory storage, matchMedia)
  helpers.ts         json() fake responses, testUser(), sent() to read a recorded fetch call
```

### TypeScript

TypeScript is on in strict mode, and `.js`/`.jsx` files still work next to `.ts`/`.tsx` (`allowJs`).
`src/api` and `src/lib` are TypeScript: the API's data shapes are in `src/api/types.ts`, and `api<T>()`,
`useLoad<T>()`, `usePaged<T>()` and `useForm<V>()` are generic, so a screen gets typed data.
Screens and components are still JSX and are not type-checked yet (`checkJs` is off). Write **new** files
in TypeScript, and convert a JSX file when you touch it: rename it to `.tsx`, fix what `npm run typecheck`
reports, and import converted modules without an extension.

### Adding a feature

1. Create `src/features/<name>/` with the screens, and a `routes.tsx` (or `.jsx`) exporting
   `routes = [{ path, element, guards?, tab? }]`. Guards: `"user"`, `"reviewer"`.
2. Add one import and one spread in `src/routes.jsx`.
3. New endpoints go in `src/api/<domain>.ts` (add the response types to `src/api/types.ts`) and are
   spread into `Api` in `src/api/endpoints.ts`.
4. Reuse: `useLoad` (one thing), `usePaged` + `PagedList` (infinite list), `useForm` (validation,
   submit, server field errors), `ErrorBanner` (shows a link for known error codes, see
   `lib/errors.js`), `useFlag("name")` / `<FeatureGate flag>` for server flags.
5. Put every Arabic string in `src/lib/strings.ts`. Write tests in `tests/`, in the same path as the
   file they cover. Import app code with the `@` alias (`@/lib/strings` is `src/lib/strings`).

## Design notes

- **No API changes.** Same endpoints, params and bodies as `AghourApi.kt`; the shipped Android app is untouched.
- **Food ordering (DorfSys):** menus and orders go from the browser straight to DorfSys
  (`src/lib/food/dorfsys.ts`, its own `fetch` wrapper: DorfSys's CORS allows none of our `X-App-*`
  headers). Our backend only signs the DorfSys token (`POST dorfsys/token`, the endpoint Android uses),
  kept in memory. Each checkout sends one `Idempotency-Key`, saved with the body before the request
  (`src/lib/food/checkoutStore.ts`), so a retry never places a second order.
  A restaurant whose `order_types` has `pickup` (dorfsys/dorfsys#304) also takes pickup orders: no address, pin
  or delivery fee. Without `order_types` everything is delivery, as before.
  A restaurant that sends `payment_methods` (pwa#65) is paid in cash, by InstaPay or by Vodafone Cash. The
  customer sends a transfer straight to the restaurant before confirming; the delivery fee stays cash for the
  driver. Where to send it comes fresh from DorfSys at each checkout and is left out of the offline copy.
  What is typed at checkout is saved as it is typed, so a reload on the way back from the bank app loses nothing.
- **Guest food ordering (backend#372):** while the `food_guest_ordering` flag is on for them, a guest
  orders without an account. Checkout asks for a name and phone (nobody checks the phone; the
  restaurant calls), saved on the device and sent for a guest DorfSys token. DorfSys lists no
  orders for a guest, so the ones they place are kept on the device (`src/lib/food/orderHistory.ts`: the last
  20, up to 90 days) and fill «طلباتي» and Home's strip, with each status read by the order's token
  (aghour#397). Signing in moves them to the account (`claimGuestOrders`); any DorfSys has not moved yet are kept
  through a sign-out, so none is lost. The flag changes ordering only: guests view every screen, and every other
  action (comment, react, save, add, edit, report) asks them to sign in (the `user` route guard, or
  `src/lib/requireUser.ts` for a button). The backend answers a guest there 401 `sign_in_required`,
  and the client keeps the guest token on that answer.
- **Order tracking:** an order under way opens on a map (`src/features/food/TrackingMap.tsx`) with the restaurant,
  the home, the route and the driver's scooter, then a step bar and the expected arrival
  (`orderWords.ts`). An order with nothing to draw gets the plain page. Home shows the same order as a card
  (`src/features/home/homeFood.ts`). Everything drawn comes from DorfSys: a missing arrival, route or
  driver position is left out, never guessed.
- **Checkout checks** (`src/lib/food/checkoutProblems.ts`): «تأكيد الطلب» can always be tapped. A tap with something
  missing marks each field and jumps to the first one; nothing is sent until the list is empty.
- **Village map** (`src/lib/villageMapStyle.ts`): the street and dark maps are OpenFreeMap restyled with the village's
  buildings from `public/map/aghour-buildings.geojson`, the same file Android ships. Update both together.
- **Ratings (dorfsys#416):** a delivered or picked-up order can be rated from its screen
  (`src/features/food/RatingCard.tsx`), and restaurants show their average. All of it follows what DorfSys
  says: the card needs `can_rate` (a rating already given stays visible), a restaurant's `rating: null` reads
  «جديد» and a missing `rating` shows nothing. A reason code this version doesn't know is not shown, nor
  sent again when the rating is edited. A guest's «طلباتي» asks for each delivered, unrated order to learn
  whether it can be rated.
- **Supporters (aghour#450, backend `docs/supporters-api.md`):** a plan is paid for here or in the Android
  app. Each plan says how many promotions and banners it allows at the same time. A person has one open request at a
  time: while it is under review, the plan and payment screens show it instead. Any name with a badge is drawn by `src/components/UserName.tsx`: the date colour
  and the palm come from the public `supporter` field and are separate from the verified badge. A supporter's post
  forms say the post goes live at once; what is shown after sending follows the status in the answer. Promoting
  («ترويج») and asking for a banner are done in the Android app.
- **Auth:** bearer JWT in `localStorage` (guest token when signed out, like Android's `AuthInterceptor`;
  a 401 on the user token signs out). Trade-off: readable by any script on the origin (XSS), unlike an
  httpOnly cookie. Cookie auth (same-site `app.`/`api.` subdomains, or a Vercel `/api` rewrite) needs
  backend work and is the planned follow-up.
- **Feature flags:** `GET app_config` on start and on return to the foreground, at most every 5 minutes,
  last answer kept; fails closed like Android's `FeatureFlags.kt`.
- **CORS:** production answers `Access-Control-Allow-Origin: *` (`CORS_ORIGINS` unset). Set it to the
  PWA's origin once deployed.
- **Offline:** the app shell is precached; `categories`, `firms`, `articles`, `search` GETs are NetworkFirst
  (3 s timeout, 7-day cache); category icons are CacheFirst (the server versions them with `?v=`).
- **Updates** (`src/lib/swUpdate.ts`, like Android's flexible in-app update): `registerType: "prompt"`. A new
  deploy installs and waits; `UpdateReadyBar` shows «نزّلنا نسخة جديدة من التطبيق» and «حدّث دلوقتي»
  activates it and reloads. Nothing reloads by itself, so a half-filled form survives. The app checks for a
  new `sw.js` every hour and when it returns to the foreground (at most hourly), because a standalone app
  can stay open for days. Closing every window of the app also picks up the waiting build on next launch.
  Never add `skipWaiting` to the workbox config or `public/push-sw.js`: it would bring back unprompted reloads.
- **Tokens:** colours in `src/index.css` mirror `ui/theme/Theme.kt`; Noto Sans Arabic font and logos are copied
  from the Android app.
- **Home banners** (`src/lib/bannerTarget.ts`): a banner's destination is a web link, `firm:12`, `article:5`,
  `listing:7`, `category:3`, `food` (the restaurants) or `food:<slug>` (one restaurant). Anything else, and food
  while the food tab is off for the user, shows the banner without a tap.
- **Search** (`src/features/search`): `GET /search` answers firms, listings and articles; restaurants (DorfSys, only
  while food is on) and emergency numbers are matched on the device, so those numbers are found offline too. The server
  puts the best match first and marks close spellings with `approximate`.
- **Deep links:** `/firms/:id`, `/news/:id`, `/explore?category=:id` match the server's
  `Notifications::Destination` screens.
- **Pitfalls found in testing:** never return a value from a `useEffect` arrow (newer Chrome's
  `scrollTo` returns a Promise, which React treats as a cleanup and crashes on); navigate with
  `flushSync` before clearing the session, because `useSyncExternalStore` re-renders synchronously.

## Firebase: Analytics and push notifications

Firebase is optional: set the `VITE_FIREBASE_*` variables (see `.env.example`; in CI they are repository
variables) and it turns on. Without them the app works exactly as before. The SDK loads on demand, in its
own chunks.

**Setup:** in the Firebase console, add a **Web app** to the same project as the Android release build
(`aghour-app`), copy its config into the variables, enable Google Analytics for the measurement id, and
create a key pair under Cloud Messaging → Web Push certificates for `VITE_FIREBASE_VAPID_KEY`.

**Analytics** (`src/lib/analytics.ts`): screen views, login, sign-up, search, share, contacting a firm
(call, WhatsApp, map), opening a notification, submitting a firm or article,
turning push on, and finishing or skipping the user guide. Users are tagged by numeric id and role only. Errors (uncaught errors, unhandled promise
rejections and crashes caught by the error boundary) go to Analytics as `exception` events, because
Crashlytics has no web SDK.
Only a production build that uses the production API sends anything. `npm run dev`, and builds pointed at
staging or a local server, send nothing, even with the measurement id set (push is not affected).

**Push** (`src/lib/push.ts`, `public/push-sw.js`): the card at the top of Notifications → "enable notifications"
asks for permission, gets an FCM token for this browser, and registers it with
`PUT devices/:installation_id` (`platform`: `"ios"` on an iPhone or iPad, `"web"` in any other browser;
`app_version` = the release version). The same platform and version go with every API call
(`X-App-Platform`, `X-Platform`, `X-App-Version`). The service worker shows incoming pushes and opens the
screen from the payload's `screen` and `id` (unknown screens open the inbox). The device is registered
again after sign-in and sign-out, and detached from the user before logout, like the Android app.
On iPhone, push works only once the app is added to the Home Screen (iOS 16.4+).

**Server side:** the server accepts `"ios"` and `"web"` as app platforms (backend `Device::APP_PLATFORMS`;
its admin dashboard browsers are `"dashboard"`, refused on this endpoint). A browser that an older build
registered as `"ios"` may come back as `"web"`. The server needs that change before this build ships, or it
refuses `"web"` registrations and sends web-push urgency high. The section stays hidden
until the server sends the `web_push` feature flag as `true` in `app_config`. Topic subscription goes
through the legacy Instance ID API (removed 2027-09-29), which accepts web tokens until then.
