import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

// The release workflow sets VITE_APP_VERSION from the release tag (v1.2.0 → 1.2.0). Every other build
// says it is not a release. See src/lib/version.ts.
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
const version = process.env.VITE_APP_VERSION || `${pkg.version}-dev`;

// "/" by default. The GitHub Pages workflow builds with BASE_PATH=/pwa/ (project site); a custom
// domain would set it back to "/".
const base = process.env.BASE_PATH || "/";

export default defineConfig({
  base,
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(version) },
  resolve: {
    // "@/lib/strings" = src/lib/strings. Used by the tests (tests/ mirrors src/); keep in sync with tsconfig paths.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx,js,jsx}"],
    setupFiles: ["./tests/setup.ts"],
    css: false,
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "prompt": a new build installs and waits (no skipWaiting) until the user taps the update
      // bar (src/lib/swUpdate.ts). "autoUpdate" reloaded the page by itself, even mid-form.
      registerType: "prompt",
      includeAssets: ["fonts/*.ttf", "brand/*", "icons/apple-touch-icon.png", "icons/favicon-32.png"],
      manifest: {
        id: base,
        name: "أجهور الكبرى",
        short_name: "أجهور",
        description: "كل خدمات قريتك في مكان واحد",
        lang: "ar",
        dir: "rtl",
        start_url: base,
        scope: base,
        display: "standalone",
        orientation: "portrait",
        background_color: "#F6F7F5",
        theme_color: "#0B3727",
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: "192x192", type: "image/png" },
          { src: `${base}icons/icon-512.png`, sizes: "512x512", type: "image/png" },
          { src: `${base}icons/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // A first install takes over the open page at once, so its API reads are cached and it works offline
        // without a reload. An update still waits: clientsClaim only runs when a worker activates, and a new
        // build activates only after the user's tap (no skipWaiting here; never add it, nor in push-sw.js).
        clientsClaim: true,
        // Shows Firebase Cloud Messaging pushes and routes their taps (src/lib/push.ts).
        importScripts: ["push-sw.js"],
        // App shell: every navigation gets index.html from the cache, so the app opens offline.
        navigateFallback: `${base}index.html`,
        globPatterns: ["**/*.{js,css,html,png,jpg,svg,ttf}"],
        // MapLibre (about 1.7 MB with its worker) is not downloaded at install: only by those who open a
        // map, then kept by the "maplibre" rule below.
        globIgnores: ["**/maplibre-gl-*"],
        runtimeCaching: [
          {
            // The map library chunks (hashed names, so a cached copy is never stale).
            urlPattern: ({ url }) => url.pathname.includes("/assets/maplibre-gl-"),
            handler: "CacheFirst",
            options: {
              cacheName: "maplibre",
              expiration: { maxEntries: 10, maxAgeSeconds: 365 * 24 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // The village's buildings (870 KB), drawn under our own map styles: not downloaded at install, only
            // by those who open a map. The last copy at once, refreshed in the background.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith("/map/aghour-buildings.geojson"),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "map-buildings",
              expiration: { maxEntries: 1 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // What the tiles are and where they live now: OpenFreeMap changes their address with each week's
            // map, so a copy kept for a month would ask for tiles that are gone. Must come before the tiles rule.
            urlPattern: ({ url }) => url.hostname === "tiles.openfreemap.org" && url.pathname === "/planet",
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "map-tilejson",
              expiration: { maxEntries: 1 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Map styles (OpenFreeMap liberty / positron / dark): the last copy at once, refreshed in the
            // background, like Android's style disk cache. Must come before the tiles rule.
            urlPattern: ({ url }) => url.hostname === "tiles.openfreemap.org" && url.pathname.startsWith("/styles/"),
            handler: "StaleWhileRevalidate",
            options: {
              cacheName: "map-styles",
              expiration: { maxEntries: 10, maxAgeSeconds: 7 * 24 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Map tiles, sprites and fonts: places already seen stay on the map offline.
            urlPattern: ({ url }) => url.hostname === "tiles.openfreemap.org",
            handler: "CacheFirst",
            options: {
              cacheName: "map-tiles",
              expiration: { maxEntries: 800, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Satellite imagery (Esri World Imagery, the «قمر صناعي» style): places already seen stay
            // on the map offline, like the OpenFreeMap tiles.
            urlPattern: ({ url }) =>
              url.hostname === "server.arcgisonline.com" &&
              url.pathname.startsWith("/ArcGIS/rest/services/World_Imagery/"),
            handler: "CacheFirst",
            options: {
              cacheName: "satellite-tiles",
              expiration: { maxEntries: 400, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Read-only API data: show the last answer offline, refresh when online.
            // Only GETs are cached; auth, writes and the notification inbox always go to the network.
            // app_config is left out: it differs per user, and lib/appConfig.ts keeps its own offline copy.
            // home is left out too: its `user` part is per caller; features/home/homeData.ts keeps a copy without it.
            urlPattern: ({ url, request }) =>
              request.method === "GET" &&
              // Market lists (`listings` and `listings?…`) but never a listing's page (`listings/12`): it
              // carries the seller's phone for the signed-in user.
              /\/api\/v1\/(categories|firms|articles|search|users|home_banners|listing_categories|listings(?!\/))/.test(
                url.pathname,
              ) &&
              !url.pathname.endsWith("/icon") &&
              // Owner- and reviewer-specific lists must never be served from a shared cache.
              !url.searchParams.has("mine") &&
              !url.searchParams.has("review"),
            handler: "NetworkFirst",
            options: {
              cacheName: "api-read",
              networkTimeoutSeconds: 3,
              expiration: { maxEntries: 200, maxAgeSeconds: 24 * 3600 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Listing photo variants never change (docs/marketplace-api.md): keep them once fetched.
            urlPattern: ({ url }) => url.pathname.includes("/rails/active_storage/representations/"),
            handler: "CacheFirst",
            options: {
              cacheName: "listing-photos",
              expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Category icons are versioned (?v=…) by the server, so cache-first is safe.
            urlPattern: ({ url }) => url.pathname.endsWith("/icon"),
            handler: "CacheFirst",
            options: {
              cacheName: "category-icons",
              expiration: { maxEntries: 100, maxAgeSeconds: 365 * 24 * 3600 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
