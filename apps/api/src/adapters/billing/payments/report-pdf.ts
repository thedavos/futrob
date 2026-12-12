import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function evidencePdf(text: string, digest: string) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const allowed = new Set(font.getCharacterSet());
  const lines = text.split("\n").flatMap((line) => {
    const safe = Array.from(line, (c) => (allowed.has(c.codePointAt(0) ?? 0) ? c : "?")).join("");
    const output: string[] = [];
    let current = "";
    for (const c of safe) {
      if (font.widthOfTextAtSize(current + c, 10) > 505) {
        output.push(current);
        current = "";
      }
      current += c;
    }
    output.push(current);
    return output;
  });
  for (let i = 0; i < lines.length; i += 43) {
    const page = pdf.addPage([595, 842]);
    page.drawText("Futrob   /   Payment evidence     " + (i / 43 + 1), {
      x: 45,
      y: 785,
      size: 17,
      font,
      color: rgb(0.05, 0.2, 0.22),
    });
    lines
      .slice(i, i + 43)
      .forEach((line, j) => page.drawText(line, { x: 45, y: 745 - j * 16, size: 10, font }));
    page.drawText("Source SHA-256   " + digest, { x: 45, y: 36, size: 8, font });
  }
  return pdf.saveAsBase64();
}
