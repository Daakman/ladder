import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";
import { packExtensionDirectory } from "./scripts/pack-extension";
import { rsiPricePlugin } from "./server/pricePlugin";

function extensionZipPlugin(): Plugin {
  return {
    name: "ladder-extension-zip",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0];
        if (path !== "/ladder-extension.zip") return next();
        const zip = packExtensionDirectory("extension");
        res.setHeader("Content-Type", "application/zip");
        res.setHeader("Content-Disposition", 'attachment; filename="ladder-hangar-reader.zip"');
        res.end(zip);
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "ladder-extension.zip",
        source: packExtensionDirectory("extension"),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), rsiPricePlugin(), extensionZipPlugin()],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "extension/**/*.test.ts"],
  },
});
