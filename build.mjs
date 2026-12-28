// Build do Cloudflare Pages: monta dist/ com o site pronto para publicar.
// Os binários (modelo CREMA e ícones) ficam no repositório em base64
// (*.b64) porque o envio pelo conector do GitHub só aceita texto UTF-8;
// aqui eles voltam a ser binários de verdade dentro de dist/.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist/crema", { recursive: true });
mkdirSync("dist/functions/api", { recursive: true });

for (const f of ["index.html", "app.js", "sw.js", "manifest.webmanifest",
                 "_headers", "_routes.json", "_worker.js",
                 "functions/_shared.js", "functions/api/buscar.js",
                 "functions/api/referencia.js", "functions/api/video.js",
                 "functions/api/youtube.js"]) {
  cpSync(f, "dist/" + f);
}

function decode(src, dest, md5Esperado) {
  const buf = Buffer.from(readFileSync(src, "utf8").replace(/\s/g, ""), "base64");
  if (md5Esperado) {
    const md5 = createHash("md5").update(buf).digest("hex");
    if (md5 !== md5Esperado) throw new Error(`${dest}: MD5 ${md5} != ${md5Esperado}`);
  }
  writeFileSync(dest, buf);
  console.log(dest, buf.length, "bytes");
}

decode("crema/crema.onnx.b64", "dist/crema/crema.onnx",
       "8751beeac7fd0b87f17a5c32f4df5b31");
for (const icon of ["apple-touch-icon.png", "icon-192.png", "icon-512.png",
                    "icon-maskable-512.png"]) {
  decode(icon + ".b64", "dist/" + icon);
}
console.log("dist/ pronto");
