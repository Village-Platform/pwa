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
      registerType: "autoUpdate",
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
        // Shows Firebase Cloud Messaging pushes and routes their taps (src/lib/push.ts).
        importScripts: ["push-sw.js"],
        // App shell: every navigation gets index.html from the cache, so the app opens offline.
        navigateFallback: `${base}index.html`,
        globPatterns: ["**/*.{js,css,html,png,jpg,svg,ttf}"],
        runtimeCaching: [
          {
            // Read-only API data: show the last answer offline, refresh when online.
            // Only GETs are cached; auth, writes and the notification inbox always go to the network.
            // app_config is left out: it differs per user, and lib/appConfig.ts keeps its own offline copy.
            urlPattern: ({ url, request }) =>
              request.method === "GET" &&
              // Market lists (`listings` and `listings?…`) but never a listing's page (`listings/12`): it
              // carries the seller's phone for the signed-in user.
              /\/api\/v1\/(categories|firms|articles|listing_categories|listings(?!\/)|users)/.test(url.pathname) &&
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
