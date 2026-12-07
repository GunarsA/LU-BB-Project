import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { PdfFontBundle } from "./pdf";

let cachedFonts: PdfFontBundle | null = null;

/**
 * Loads the bundled OFL Noto Sans Regular & Bold fonts from disk (Node.js only).
 */
export function loadBundledFontsNode(): PdfFontBundle {
  if (cachedFonts) return cachedFonts;
  const fontsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../assets/fonts");
  cachedFonts = {
    regular: new Uint8Array(readFileSync(resolve(fontsDir, "NotoSans-Regular.ttf"))),
    bold: new Uint8Array(readFileSync(resolve(fontsDir, "NotoSans-Bold.ttf"))),
  };
  return cachedFonts;
}
