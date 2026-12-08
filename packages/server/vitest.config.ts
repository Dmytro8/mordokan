import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./src/index.ts",
      miniflare: {
        compatibilityDate: "2026-12-05",
        durableObjects: { ROOMS: { className: "FightRoom", useSQLite: true } },
      },
    }),
  ],
});
