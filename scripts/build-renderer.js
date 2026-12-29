const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const packageDist = path.join(root, "node_modules", "spessasynth_lib", "dist");
const workletSource = path.join(packageDist, "spessasynth_processor.min.js");
const workletTarget = path.join(root, "src", "spessasynth_processor.min.js");

if (!fs.existsSync(workletSource)) {
  throw new Error("No se encontró el procesador AudioWorklet de spessasynth_lib. Ejecuta npm install.");
}

fs.copyFileSync(workletSource, workletTarget);

esbuild.buildSync({
  entryPoints: [path.join(root, "src", "renderer.js")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: ["chrome120"],
  outfile: path.join(root, "src", "renderer.bundle.js")
});

console.log("MidiBoost renderer and piano processor built successfully.");
