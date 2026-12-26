import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
await build({
  entryPoints: ["web/app.jsx"],
  bundle: true,
  format: "esm",
  outdir: "dist",
  minify: true,
  loader: { ".woff2": "file", ".woff": "file" },
  define: { "process.env.NODE_ENV": '"production"' },
});
for (const [path, name] of Object.entries({
  "": "Tools",
  deskly: "Deskly",
  jobs: "Jobfind",
  csv: "Lead mapper",
  ipl: "IPL projection",
  sms: "Signal check",
  demand: "Day ahead",
})) {
  await mkdir("dist/" + path, { recursive: true });
  await writeFile(
    "dist/" + (path ? path + "/" : "") + "index.html",
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      name +
      ' · Rahul Kadyan</title><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>',
  );
}
