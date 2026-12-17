import { strFromU8, unzipSync } from "fflate";
import { parseDocxXml, type DocContent } from "@shared/docs";

/** Everything here runs in the browser. The file itself is never uploaded. */

const MAX_XML_BYTES = 20_000_000;
const MAX_PDF_PAGES = 100;

export const isDocument = (name: string) => /\.(pdf|docx)$/i.test(name);

export class DocumentError extends Error {}

export async function readDocument(file: File): Promise<DocContent & { pages?: number }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (/\.docx$/i.test(file.name)) return readDocx(bytes);
  return readPdf(bytes);
}

function readDocx(bytes: Uint8Array): DocContent {
  let xml: Uint8Array | undefined;
  try {
    xml = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" && f.originalSize <= MAX_XML_BYTES })["word/document.xml"];
  } catch {
    throw new DocumentError("This file could not be opened as a Word document. Older .doc files are not supported; save it as .docx first.");
  }
  if (!xml) throw new DocumentError("This does not look like a Word .docx file, or its text is too large to read.");
  return parseDocxXml(strFromU8(xml));
}

interface Line { y: number; h: number; text: string }

async function readPdf(bytes: Uint8Array): Promise<DocContent & { pages: number }> {
  // Loaded on demand so the PDF reader only downloads when someone adds a PDF.
  const [pdfjs, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const task = pdfjs.getDocument({ data: bytes });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    void task.destroy();
    const name = (e as { name?: string }).name;
    if (name === "PasswordException") throw new DocumentError("This PDF is password protected. Remove the password and try again.");
    throw new DocumentError("This file could not be opened as a PDF.");
  }

  try {
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    const paragraphs: string[] = [];
    for (let n = 1; n <= pages; n++) {
      const content = await (await doc.getPage(n)).getTextContent();
      // Rebuild lines from item positions, then start a new paragraph where the vertical gap is larger than a normal line break.
      const lines: Line[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const y = item.transform[5];
        const h = Math.abs(item.transform[3]) || item.height || 10;
        const last = lines[lines.length - 1];
        if (last && Math.abs(last.y - y) < h * 0.5) last.text += item.str;
        else if (item.str.trim() || item.hasEOL) lines.push({ y, h, text: item.str });
        else if (last) last.text += item.str;
      }
      let current: string[] = [];
      let prev: Line | null = null;
      for (const line of lines) {
        const text = line.text.replace(/\s+/g, " ").trim();
        if (!text) continue;
        if (prev && prev.y - line.y > line.h * 1.7 && current.length) { paragraphs.push(current.join("\n")); current = []; }
        current.push(text);
        prev = line;
      }
      if (current.length) paragraphs.push(current.join("\n"));
    }
    if (!paragraphs.length) {
      throw new DocumentError("No text was found in this PDF. It may be a scan or photo of a page, and scanned documents are not supported.");
    }
    return { text: paragraphs.join("\n\n"), tables: [], pages: doc.numPages > pages ? pages : doc.numPages };
  } finally {
    void task.destroy();
  }
}
