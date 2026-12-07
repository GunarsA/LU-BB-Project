import {
  extractCredentialFromPdf,
  renderCredentialPdf,
  type AnchoredCredentialPackage,
  type PdfFontBundle,
} from "@lu-bc/core";

let cachedBundle: PdfFontBundle | null = null;

async function loadBrowserFonts(): Promise<PdfFontBundle> {
  if (cachedBundle) return cachedBundle;
  const [regRes, boldRes] = await Promise.all([
    fetch("/fonts/NotoSans-Regular.ttf"),
    fetch("/fonts/NotoSans-Bold.ttf"),
  ]);
  if (!regRes.ok || !boldRes.ok) {
    throw new Error("Failed to load bundled Noto Sans fonts from /fonts/");
  }
  const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
  cachedBundle = {
    regular: new Uint8Array(regBuf),
    bold: new Uint8Array(boldBuf),
  };
  return cachedBundle;
}

export async function renderDiplomaPdfInBrowser(
  pkg: AnchoredCredentialPackage,
): Promise<Uint8Array> {
  const fonts = await loadBrowserFonts();
  return renderCredentialPdf(pkg, fonts);
}

export async function extractCredentialFromPdfFile(file: File): Promise<unknown | null> {
  const buf = await file.arrayBuffer();
  return extractCredentialFromPdf(new Uint8Array(buf));
}

export function triggerBrowserDownload(
  data: Uint8Array | string,
  filename: string,
  mimeType: string,
): void {
  const blobPart: BlobPart = typeof data === "string" ? data : new Uint8Array(data);
  const blob = new Blob([blobPart], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
