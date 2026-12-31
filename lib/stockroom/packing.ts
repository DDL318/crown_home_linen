// Reads a Word store sheet / packing list into bale lines. Runs in the browser
// and in tests. Anything it cannot find is left blank for a person to fill in.

export type PackLine = { from: string; to: string; design: string; size: string; per: string; bales: string };

/** The paragraphs of a .docx file. A table row counts as one paragraph. */
export async function docxLines(buffer: ArrayBuffer): Promise<string[]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a docx");
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (name === "word/document.xml") {
      const local = view.getUint32(at + 42, true);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const packed = bytes.slice(start, start + view.getUint32(at + 20, true));
      const stored = view.getUint16(at + 10, true) === 0;
      const xml = await new Response(stored ? packed : new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      return xmlLines(xml);
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  throw new Error("not a docx");
}

function xmlLines(xml: string) {
  return xml
    .replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, "")
    .replace(/<w:tr[ >][\s\S]*?<\/w:tr>/g, (row) => row.replace(/<\/w:p>/g, "<w:tab/>") + "</w:p>")
    .split("</w:p>")
    .map((p) =>
      [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(?:tab|br)\b[^>]*\/>/g)]
        .map((m) => m[1] ?? " ")
        .join("")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&")
        .trim(),
    )
    .filter(Boolean);
}

/** Lines that name a size or "per bale" become bale lines, e.g. "Bale 1-5 Dom Dom 80x90" 40 pairs per bale 5 Bales". */
export function packingLines(text: string[]): PackLine[] {
  const sizeAt = /(\d{2,3})\s*[x×*]\s*(\d{2,3})\s*["”″]?/i;
  const perAt = /(\d+)\s*(?:pairs?|pcs|pieces)?\s*per\s*bale/i;
  return text
    .filter((line) => sizeAt.test(line) || perAt.test(line))
    .map((line) => {
      let rest = line.replace(/[–—�]/g, " - ");
      const cut = (pattern: RegExp) => {
        const found = rest.match(pattern);
        if (found) rest = rest.replace(found[0], "  ");
        return found;
      };
      const size = cut(sizeAt);
      const per = cut(perAt);
      const bales = cut(/(?:total\s*)?(\d+)\s*bales?\b/i);
      const range = cut(/^\s*(?:bales?\s*(?:nos?\b\.?)?\s*:?\s*)?(\d{1,4})(?:\s*(?:-|to\b)\s*(\d{1,4}))?/i);
      return {
        from: range?.[1] ?? "",
        to: range?.[2] ?? range?.[1] ?? "",
        design: rest.replace(/\b(total|bales?)\b/gi, " ").replace(/[\s,:;|-]+/g, " ").trim(),
        size: size ? `${size[1]}x${size[2]}` : "",
        per: per?.[1] ?? "",
        bales: bales?.[1] ?? "",
      };
    });
}

/** "54x80" + "Dom Dom" -> "54x80 DOM DOM", the name the stitching rates use. */
export function sizeName(size: string, design: string) {
  return `${size} ${design}`.toUpperCase().replace(/(\d)\s*X\s*(\d)/, "$1x$2").replace(/\s+/g, " ").trim();
}

/** The next free code for a supplier: ARJ-1, ARJ-2, ... */
export function nextCode(supplier: string, used: string[]) {
  const prefix = supplier.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase();
  if (!prefix) return "";
  const numbers = used.map((code) => code.toUpperCase().match(new RegExp(`^${prefix}-(\\d+)$`, "u"))?.[1]).map((n) => Number(n || 0));
  return `${prefix}-${Math.max(0, ...numbers) + 1}`;
}
