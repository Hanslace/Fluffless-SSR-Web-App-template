import fs from "node:fs";
import path from "node:path";
import express from "express";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ViteDevServer } from "vite";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProd = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT) || 5173;

type RenderFn = (url: string) => { html: string } | Promise<{ html: string }>;

async function createServer() {
  const app = express();
  let vite: ViteDevServer | undefined;

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "custom",
    });
    app.use(vite.middlewares);
  } else {
    app.use("/assets", express.static(path.resolve(__dirname, "dist/client/assets")));
    app.use(express.static(path.resolve(__dirname, "dist/client"), { index: false }));
  }

app.use(/.*/, async (req, res) => {
    try {
      const url = req.originalUrl;

      let template: string;
      let render: RenderFn;

      if (!isProd) {
        template = fs.readFileSync(path.resolve(__dirname, "index.html"), "utf-8");
        template = await vite!.transformIndexHtml(url, template);
        const mod = await vite!.ssrLoadModule("/src/entry-server.tsx");
        render = mod.render as RenderFn;
      } else {
        template = fs.readFileSync(
          path.resolve(__dirname, "dist/client/index.html"),
          "utf-8"
        );

        // Import the built SSR bundle via file URL (no TS complaints)
        const entryUrl = pathToFileURL(
          path.resolve(__dirname, "dist/server/entry-server.js")
        ).href;

        const mod = (await import(entryUrl)) as { render: RenderFn };
        render = mod.render;
      }

      const { html } = await render(url);
      const pageHtml = template.replace("<!--ssr-outlet-->", html);

      res.status(200).set({ "Content-Type": "text/html" }).end(pageHtml);
    } catch (e: any) {
      if (!isProd && vite) vite.ssrFixStacktrace(e);
      res.status(500).end(e?.stack ?? String(e));
    }
  });

  app.listen(port, () => console.log(`http://localhost:${port}`));
}

createServer();