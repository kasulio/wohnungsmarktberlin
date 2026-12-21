import { resolve } from "node:path";
import { defineNuxtConfig } from "nuxt/config";

import { env } from "./env";
export const deploymentUrl = env.DEPLOYMENT_URL;

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: "2026-07-15",
  routeRules: {
    "/**": {
      headers: {
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
        ...(process.env.NODE_ENV === "production"
          ? {
              "Strict-Transport-Security":
                "max-age=31536000; includeSubDomains",
            }
          : {}),
      },
    },
    // Icon JSONs change rarely; rename the file when editing one.
    "/icons/**": {
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    },
  },
  app: {
    head: {
      charset: "utf-8",
      viewport: "width=device-width, initial-scale=1",
      meta: [
        {
          name: "robots",
          content:
            deploymentUrl === "https://wohnungsmarktberlin.de"
              ? "index, follow"
              : "noindex, nofollow",
        },
      ],
      htmlAttrs: { lang: "de" },
    },
  },
  devtools: {
    enabled: true,
    timeline: { enabled: true },
  },
  image: {
    domains:
      process.env.NODE_ENV === "production"
        ? [deploymentUrl!]
        : [deploymentUrl!, "localhost:3000"],
    densities: [1, 2],
  },
  nitro: {
    esbuild: { options: { target: "esnext" } },
    experimental: { tasks: true },
    scheduledTasks:
      env.SCHEDULED_TASKS === "off"
        ? {}
        : {
            "* * * * *": [
              "address-improvement",
              "extract-flats",
              "update-flats",
              "notify",
            ],
            "*/15 * * * *": ["update-map-preview"],
          },
    preset: "bun",
  },
  alias: { cookie: resolve(__dirname, "node_modules/cookie") },
  modules: [
    "@nuxtjs/tailwindcss",
    [
      "@nuxtjs/google-fonts",
      {
        preconnect: true,
        prefetch: true,
        preload: true,
        families: { Poppins: [300, 400, 500, 600, 700] },
        display: "swap",
      },
    ],
    "@nuxt/image",
    "@nuxtjs/sitemap",
    "@nuxt/icon",
    // Dev workaround for upstream incompatibility:
    // @vitejs/devtools 0.3.4 ignores Nuxt's deprecated disableAuthorization
    // and breaks Vite 8's vite.devtools config hook; disable client auth on
    // loopback via its env flag and pass the real port for --host auth URLs.
    (_options, nuxt) => {
      // Remove @nuxt/image's built-in /_ipx/** handler so our disk-cached
      // server/routes/_ipx/[...].ts takes precedence while keeping runtimeConfig.ipx.
      nuxt.hook("nitro:init", (nitro) => {
        nitro.options.handlers = nitro.options.handlers.filter(
          (h) => h.route !== "/_ipx/**",
        );
        if (nitro.options._config?.handlers) {
          nitro.options._config.handlers =
            nitro.options._config.handlers.filter(
              (h) => h?.route !== "/_ipx/**",
            );
        }
      });
      if (!nuxt.options.dev) return;
      nuxt.hook("vite:extendConfig", (config) => {
        const { host, port } = nuxt.options.devServer;
        if (port) {
          const viteConfig = config as { server?: { port?: number } };
          viteConfig.server ??= {};
          viteConfig.server.port ??= port;
        }
        const isLoopback =
          !host ||
          host === "localhost" ||
          host === "127.0.0.1" ||
          host === "::1" ||
          host === "::ffff:127.0.0.1";
        if (
          isLoopback &&
          process.env.VITE_DEVTOOLS_DISABLE_CLIENT_AUTH === undefined
        ) {
          process.env.VITE_DEVTOOLS_DISABLE_CLIENT_AUTH = "true";
        }
      });
    },
  ],
  site: { url: deploymentUrl },
  sitemap: {
    exclude: ["/admin/**", "/login"],
    urls: [
      { loc: "/", changefreq: "hourly", priority: 1.0 },
      { loc: "/overview", changefreq: "hourly", priority: 0.9 },
      { loc: "/map", changefreq: "hourly", priority: 0.8 },
      { loc: "/about", changefreq: "monthly", priority: 0.5 },
      { loc: "/privacy", changefreq: "yearly", priority: 0.2 },
    ],
  },
  build: { transpile: ["trpc-nuxt", "zod"] },
  experimental: { clientFallback: true },
  runtimeConfig: {
    public: {
      deploymentUrl,
      googleMapsApiKey: env.NUXT_PUBLIC_GOOGLE_MAPS_API_KEY,
      googleMapsId: env.NUXT_PUBLIC_GOOGLE_MAPS_MAP_ID,
      // Presence gates the "Notify me on Telegram" UI; not a secret.
      telegramBotUsername: env.TELEGRAM_BOT_USERNAME ?? "",
    },
  },
  css: ["~/assets/global.css"],
  typescript: {
    tsConfig: {
      exclude: ["../scripts/**", "../**/*.test.ts"],
    },
  },
  vite: {
    optimizeDeps: {
      include: [
        "@vue/devtools-core",
        "@vue/devtools-kit",
        "better-auth/vue",
        "chart.js",
        "drizzle-orm",
        "drizzle-orm/sqlite-core",
        "lottie-web/build/player/lottie_light", // CJS
        "tailwindcss/resolveConfig", // CJS
        "vue-chartjs",
        "vue3-google-map", // CJS
      ],
    },
  },
});
