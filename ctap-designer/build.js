import {build, context} from "esbuild";
import {copyFile, mkdir} from "node:fs/promises";
await mkdir("dist", {recursive: true});
await copyFile("public/index.html", "dist/index.html");
await copyFile("node_modules/lucide-react/LICENSE", "dist/lucide-LICENSE.txt");
const options = {entryPoints:["src/index.js"], bundle:true, outfile:"dist/app.js",
  loader:{".js":"jsx"}, define:{"process.env.NODE_ENV":'"production"'}, minify:true};
if (process.argv.includes("--serve")) {
  const app = await context(options);
  await app.watch();
  const {port} = await app.serve({servedir:"dist",host:"127.0.0.1",port:8000});
  console.log("Designer running at http://127.0.0.1:"+port);
} else {
  await build(options);
}
