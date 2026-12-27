import { build } from "esbuild";
import { mkdir, writeFile, rm, copyFile } from "node:fs/promises";
for (const retired of ["sms", "demand"]) {
  await rm("dist/" + retired + "/index.html", { force: true });
}
await build({
  entryPoints: ["web/app.jsx", "web/radar.jsx"],
  bundle: true,
  splitting: true,
  format: "esm",
  outdir: "dist",
  minify: true,
  loader: { ".woff2": "file", ".woff": "file" },
  define: { "process.env.NODE_ENV": '"production"' },
});
await copyFile(
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "dist/pdf.worker.mjs",
);
for (const [path, name] of Object.entries({
  "": "Tools",
  radar: "Issue Radar",
  deskly: "Deskly",
  jobs: "Jobfind",
  csv: "Lead mapper",
  ipl: "IPL projection",
})) {
  await mkdir("dist/" + path, { recursive: true });
  const entry = path === "radar" ? "radar" : "app";
  await writeFile(
    "dist/" + (path ? path + "/" : "") + "index.html",
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
      name +
      ' · Rahul Kadyan</title><link rel="stylesheet" href="/' +
      entry +
      '.css"></head><body><div id="root"></div><script type="module" src="/' +
      entry +
      '.js"></script></body></html>',
  );
}
