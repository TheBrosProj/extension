// Copies static/ (manifest, popup.html, css, icon) into dist/ next to the tsc output.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("dist", { recursive: true });
cpSync("static", "dist", { recursive: true });
