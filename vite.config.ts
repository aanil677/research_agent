import { defineConfig, type Plugin } from "vite";
import { createWebSearchRunner } from "./src/search/web-search-runner.js";

function searchApiPlugin(): Plugin {
  const runSearch = createWebSearchRunner(5);

  const handler = async (
    req: { url?: string },
    res: {
      statusCode: number;
      setHeader: (k: string, v: string) => void;
      end: (body: string) => void;
    },
    next: () => void
  ) => {
    if (!req.url?.startsWith("/api/search")) {
      next();
      return;
    }
    const url = new URL(req.url, "http://localhost");
    const q = url.searchParams.get("q");
    if (!q) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "Missing query parameter q" }));
      return;
    }
    try {
      const sources = await runSearch(q);
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify(
          sources.map((s) => ({
            title: s.title,
            link: s.url,
            snippet: s.snippet,
          }))
        )
      );
    } catch (err) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : "Search failed",
        })
      );
    }
  };

  return {
    name: "search-api",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
    },
  };
}

export default defineConfig({
  plugins: [searchApiPlugin()],
  server: { port: 5173 },
});
