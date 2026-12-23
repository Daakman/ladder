import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";
import { packExtensionDirectory } from "./scripts/pack-extension";
import { rsiPricePlugin } from "./server/pricePlugin";

function securityHeaders(): Record<string, string> {
  return {
    "Content-Security-Policy":
      "default-src 'self'; img-src 'self' data: https://robertsspaceindustries.com https://*.robertsspaceindustries.com; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
  };
}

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
  server: { host: "127.0.0.1", port: 5173, strictPort: true, headers: securityHeaders() },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true, headers: securityHeaders() },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "extension/**/*.test.ts"],
  },
});
