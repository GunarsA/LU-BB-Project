import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const repoRoot = resolve(__dirname, "../..");

/**
 * In local `pnpm dev`, serve `/deployments/*` and `/benchmarks/*` from the repo root
 * so the dev server mirrors Nginx inside `docker compose up`.
 */
function serveRepoArtifactsPlugin(): Plugin {
  return {
    name: "serve-repo-artifacts",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = (req.url ?? "").split("?")[0] ?? "";
        let filePath: string | null = null;
        if (urlPath.startsWith("/deployments/")) {
          filePath = resolve(repoRoot, "deployments", urlPath.slice("/deployments/".length));
        } else if (urlPath.startsWith("/benchmarks/")) {
          filePath = resolve(
            repoRoot,
            "results/benchmarks",
            urlPath.slice("/benchmarks/".length),
          );
        }
        if (filePath && existsSync(filePath)) {
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(readFileSync(filePath));
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serveRepoArtifactsPlugin()],
  server: {
    port: 5173,
    proxy: {
      "/rpc": {
        target: process.env.RPC_URL ?? "http://127.0.0.1:8545",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rpc/, ""),
      },
    },
  },
  build: {
    target: "es2022",
    outDir: "dist",
  },
});
