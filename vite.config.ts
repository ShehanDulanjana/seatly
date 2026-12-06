import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ command, isPreview }) => ({
  base: command === "serve" && !isPreview ? "/" : "/seatly/",
  plugins: [
    tsconfigPaths(),
    tanstackRouter({ target: "react" }),
    react(),
    tailwindcss(),
    {
      name: "seatly-pages-fallback",
      apply: "build",
      enforce: "post",
      generateBundle(_options, bundle) {
        const entry = bundle["index.html"];
        if (entry?.type === "asset") {
          this.emitFile({ type: "asset", fileName: "404.html", source: entry.source });
        }
      },
    },
  ],
}));
