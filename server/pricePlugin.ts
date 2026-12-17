import type { Connect, Plugin } from "vite";
import { loadRsiCatalog } from "./priceCache";

export function rsiPricePlugin(): Plugin {

  const middleware: Connect.NextHandleFunction = (request, response, next) => {
    const url = request.url ?? "";
    if (!url.startsWith("/api/live-prices")) {
      next();
      return;
    }
    if (request.method !== "GET") {
      response.statusCode = 405;
      response.end();
      return;
    }
    const force = url.includes("refresh=1");
    loadRsiCatalog(force)
      .then((body) => {
        response.statusCode = 200;
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify(body));
      })
      .catch(() => {
        response.statusCode = 502;
        response.setHeader("Content-Type", "application/json");
        response.end(JSON.stringify({ error: "RSI price fetch failed" }));
      });
  };

  return {
    name: "rsi-live-prices",
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
