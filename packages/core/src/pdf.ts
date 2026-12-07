import fontkit from "@pdf-lib/fontkit";
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFString,
  rgb,
} from "pdf-lib";
import { bytesToUtf8, utf8ToBytes } from "./bytes";
import type { AnchoredCredentialPackage } from "./schema";

export const EMBEDDED_CREDENTIAL_FILENAME = "credential.json" as const;

export interface PdfFontBundle {
  regular: Uint8Array;
  bold: Uint8Array;
}

/**
 * Renders a human-readable academic diploma PDF (with full Latvian UTF-8 glyph support
 * via Noto Sans) AND embeds the exact verifiable JSON package as a PDF attachment
 * (`credential.json`). Verification always operates on the JSON package, never the PDF bytes.
 */
export async function renderCredentialPdf(
  pkg: AnchoredCredentialPackage,
  fonts: PdfFontBundle,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const regularFont = await pdfDoc.embedFont(fonts.regular, { subset: true });
  const boldFont = await pdfDoc.embedFont(fonts.bold, { subset: true });

  pdfDoc.setTitle(`${pkg.credentialSubject.achievement.award} — ${pkg.credentialSubject.name}`);
  pdfDoc.setAuthor(pkg.issuer.name);
  pdfDoc.setSubject("Verifiable Academic Credential (Merkle Batch Anchored)");
  pdfDoc.setProducer("lu-blockchain / @lu-bc/core");
  pdfDoc.setCreationDate(new Date(pkg.validFrom));
  pdfDoc.setModificationDate(new Date(pkg.validFrom));

  // A4 Landscape (841.89 x 595.28 pt)
  const page = pdfDoc.addPage([841.89, 595.28]);
  const { width, height } = page.getSize();

  const navy = rgb(0.08, 0.19, 0.34);
  const teal = rgb(0.06, 0.45, 0.48);
  const darkText = rgb(0.12, 0.14, 0.18);
  const muted = rgb(0.38, 0.42, 0.48);
  const borderLight = rgb(0.82, 0.86, 0.9);

  // Outer ornamental frame
  page.drawRectangle({
    x: 28,
    y: 28,
    width: width - 56,
    height: height - 56,
    borderColor: navy,
    borderWidth: 2,
  });
  page.drawRectangle({
    x: 36,
    y: 36,
    width: width - 72,
    height: height - 72,
    borderColor: borderLight,
    borderWidth: 1,
  });

  // Top banner
  page.drawRectangle({
    x: 36,
    y: height - 122,
    width: width - 72,
    height: 86,
    color: navy,
  });

  const drawCentered = (
    text: string,
    y: number,
    size: number,
    font: typeof regularFont,
    color: ReturnType<typeof rgb>,
  ) => {
    const textWidth = font.widthOfTextAtSize(text, size);
    page.drawText(text, {
      x: (width - textWidth) / 2,
      y,
      size,
      font,
      color,
    });
  };

  drawCentered(pkg.issuer.name.toUpperCase(), height - 74, 20, boldFont, rgb(1, 1, 1));
  drawCentered(
    "ACADEMIC CREDENTIAL · VERIFIABLE DIGITAL DIPLOMA",
    height - 100,
    10,
    regularFont,
    rgb(0.82, 0.9, 0.96),
  );

  // Body
  drawCentered("This certifies that", height - 180, 13, regularFont, muted);
  drawCentered(pkg.credentialSubject.name, height - 224, 30, boldFont, darkText);

  drawCentered(
    "has successfully completed the academic study programme",
    height - 266,
    12,
    regularFont,
    muted,
  );
  drawCentered(
    pkg.credentialSubject.achievement.programme,
    height - 298,
    18,
    boldFont,
    teal,
  );
  drawCentered(
    `and is hereby awarded the qualification of`,
    height - 332,
    12,
    regularFont,
    muted,
  );
  drawCentered(
    pkg.credentialSubject.achievement.award,
    height - 364,
    20,
    boldFont,
    navy,
  );

  const metaLine = `EQF Level ${pkg.credentialSubject.achievement.eqfLevel}   ·   Issued: ${pkg.validFrom.slice(0, 10)}   ·   Credential ID: ${pkg.id}`;
  drawCentered(metaLine, height - 404, 10, regularFont, muted);

  // Verification metadata footer box
  page.drawLine({
    start: { x: 64, y: 148 },
    end: { x: width - 64, y: 148 },
    thickness: 1,
    color: borderLight,
  });

  const footerX = 68;
  page.drawText("CRYPTOGRAPHIC ANCHOR METADATA (VERIFY USING EMBEDDED credential.json)", {
    x: footerX,
    y: 128,
    size: 8.5,
    font: boldFont,
    color: navy,
  });

  const footerLines = [
    `Registry: eip155:${pkg.proof.chainId}:${pkg.proof.registry}   |   Batch #${pkg.proof.batchId}   |   Proof depth: ${pkg.proof.merkleProof.length} hashes`,
    `Merkle Root: ${pkg.proof.merkleRoot}`,
    `Salted Leaf Hash (SHA-256): ${pkg.proof.leafHash}`,
    `Note: This PDF is a readable presentation only. Automated verification parses the embedded '${EMBEDDED_CREDENTIAL_FILENAME}' attachment.`,
  ];

  footerLines.forEach((line, idx) => {
    page.drawText(line, {
      x: footerX,
      y: 108 - idx * 15,
      size: 8,
      font: regularFont,
      color: muted,
    });
  });

  if (pkg.syntheticData) {
    page.drawText("SYNTHETIC TEST DATA", {
      x: width - 178,
      y: 128,
      size: 8,
      font: boldFont,
      color: rgb(0.7, 0.25, 0.15),
    });
  }

  // Embed exact verifiable JSON package
  const jsonBytes = utf8ToBytes(JSON.stringify(pkg, null, 2));
  await pdfDoc.attach(jsonBytes, EMBEDDED_CREDENTIAL_FILENAME, {
    mimeType: "application/json",
    description: "Verifiable Academic Credential JSON package (Merkle batch anchored)",
    creationDate: new Date(pkg.validFrom),
    modificationDate: new Date(pkg.validFrom),
  });

  return pdfDoc.save();
}

/**
 * Extracts the embedded `credential.json` attachment from a rendered diploma PDF.
 * Returns `null` if no matching attachment is present. Works in both browser and Node.
 */
export async function extractCredentialFromPdf(pdfBytes: Uint8Array): Promise<unknown | null> {
  const pdfDoc = await PDFDocument.load(pdfBytes);
  const catalog = pdfDoc.catalog;
  const namesDict = catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  if (!namesDict) return null;

  const embeddedFilesDict = namesDict.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict);
  if (!embeddedFilesDict) return null;

  const namesArray = embeddedFilesDict.lookupMaybe(PDFName.of("Names"), PDFArray);
  if (!namesArray) return null;

  for (let i = 0; i < namesArray.size(); i += 2) {
    const nameObj = namesArray.lookup(i);
    const fileName =
      nameObj instanceof PDFHexString || nameObj instanceof PDFString
        ? nameObj.decodeText()
        : null;

    if (fileName !== EMBEDDED_CREDENTIAL_FILENAME) continue;

    const fileSpec = namesArray.lookupMaybe(i + 1, PDFDict);
    if (!fileSpec) continue;

    const efDict = fileSpec.lookupMaybe(PDFName.of("EF"), PDFDict);
    if (!efDict) continue;

    const stream = efDict.lookup(PDFName.of("F"));
    if (stream instanceof PDFRawStream) {
      const decoded = decodePDFRawStream(stream).decode();
      return JSON.parse(bytesToUtf8(decoded));
    }
  }

  return null;
}
