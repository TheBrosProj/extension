// Packages dist/ into notes-extension-<version>.zip for the Chrome Web Store.
import { readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const { version } = JSON.parse(readFileSync("dist/manifest.json", "utf8"));
const out = resolve(`notes-extension-${version}.zip`);
rmSync(out, { force: true });
execFileSync("zip", ["-r", "-q", out, "."], { cwd: "dist", stdio: "inherit" });
console.log(`Wrote ${out}`);
