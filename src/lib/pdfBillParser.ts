import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined' && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface PdfRawTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface MergedToken {
  text: string;
  xStart: number;
  xEnd: number;
  y: number;
}

interface VisualLine {
  y: number;
  tokens: MergedToken[];
}

const TABLE_HEADER_KEYWORDS = new Set([
  'itemno',
  'srno',
  'sno',
  'item',
  'itemname',
  'medicinename',
  'productname',
  'product',
  'particulars',
  'description',
  'hsn',
  'hsncode',
  'batch',
  'batchno',
  'batchnumber',
  'expiry',
  'exp',
  'expdate',
  'expirydate',
  'qty',
  'quantity',
  'billedqty',
  'free',
  'freeqty',
  'rate',
  'ptr',
  'mrp',
  'discount',
  'disc',
  'gst',
  'gstrate',
  'gst%',
  'taxableamount',
  'gstamount',
  'linetotalinclgst',
  'amount',
]);

function normToken(text: string): string {
  return text
    .toLowerCase()
    .replace(/₹/g, '')
    .replace(/[^a-z0-9%]/g, '');
}

function groupPageItemsIntoLines(items: PdfRawTextItem[]): VisualLine[] {
  const clean = items
    .map((it) => ({
      ...it,
      str: it.str.replace(/\u00A0/g, ' '),
    }))
    .filter((it) => it.str.trim().length > 0);

  if (clean.length === 0) return [];

  // Sort top-to-bottom (higher y first in PDF coordinates), then left-to-right
  clean.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 3.5) return b.y - a.y;
    return a.x - b.x;
  });

  // Group into horizontal visual lines
  const rawLines: { y: number; items: PdfRawTextItem[] }[] = [];
  for (const item of clean) {
    const tol = Math.max(3.5, Math.min(8, (item.height || 9) * 0.45));
    const existing = rawLines.find((line) => Math.abs(line.y - item.y) <= tol);
    if (existing) {
      existing.items.push(item);
    } else {
      rawLines.push({ y: item.y, items: [item] });
    }
  }

  // Sort each line left-to-right and merge tightly spaced fragments into column tokens
  const lines: VisualLine[] = [];
  for (const line of rawLines) {
    line.items.sort((a, b) => a.x - b.x);
    const tokens: MergedToken[] = [];

    for (const it of line.items) {
      const trimmed = it.str.trim();
      if (!trimmed) continue;
      const xStart = it.x;
      const xEnd = it.x + Math.max(it.width, trimmed.length * 3.5);
      const prev = tokens[tokens.length - 1];

      // Merge adjacent text fragments belonging to the same table cell (small horizontal gap)
      const gap = prev ? xStart - prev.xEnd : Infinity;
      const mergeThreshold = Math.max(7, (it.height || 9) * 0.75);
      if (prev && gap <= mergeThreshold) {
        const needsSpace =
          gap > 1.2 && !prev.text.endsWith(' ') && !trimmed.startsWith(' ') && !/^[,.;:)]/.test(trimmed);
        prev.text = `${prev.text}${needsSpace ? ' ' : ''}${trimmed}`;
        prev.xEnd = Math.max(prev.xEnd, xEnd);
      } else {
        tokens.push({
          text: trimmed,
          xStart,
          xEnd,
          y: line.y,
        });
      }
    }

    if (tokens.length > 0) {
      lines.push({ y: line.y, tokens });
    }
  }

  return lines;
}

function scoreHeaderLine(tokens: MergedToken[]): number {
  if (tokens.length < 3) return 0;
  let score = 0;
  for (const tok of tokens) {
    const nt = normToken(tok.text);
    if (!nt) continue;
    if (TABLE_HEADER_KEYWORDS.has(nt)) {
      score += 2;
    } else if (
      nt.includes('item') ||
      nt.includes('batch') ||
      nt.includes('expir') ||
      nt.includes('qty') ||
      nt.includes('quantity') ||
      nt.includes('rate') ||
      nt.includes('mrp') ||
      nt.includes('gst') ||
      nt.includes('hsn') ||
      nt.includes('disc')
    ) {
      score += 1;
    }
  }
  return score;
}

export function pdfPagesTextToGrid(pagesItems: PdfRawTextItem[][]): unknown[][] {
  const allLines: Array<VisualLine & { pageIndex: number }> = [];

  pagesItems.forEach((pageItems, pageIndex) => {
    const pageLines = groupPageItemsIntoLines(pageItems);
    pageLines.forEach((l) => allLines.push({ ...l, pageIndex }));
  });

  if (allLines.length === 0) return [];

  // Locate the best table header line (preferring the first page)
  let headerLineIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(allLines.length, 60); i++) {
    const score = scoreHeaderLine(allLines[i].tokens);
    if (score > bestScore) {
      bestScore = score;
      headerLineIdx = i;
    }
  }

  // Fallback: if no clean header detected, emit token arrays row-by-row
  if (headerLineIdx === -1 || bestScore < 4) {
    return allLines.map((l) => l.tokens.map((t) => t.text));
  }

  const headerLine = allLines[headerLineIdx];
  let headerTokens = headerLine.tokens.map((t) => ({ ...t }));

  // Check if a line immediately ABOVE headerLine holds split column headers (e.g. "GST Amt" above "(₹)")
  let metadataEndIdx = headerLineIdx;
  if (headerLineIdx > 0) {
    const preLine = allLines[headerLineIdx - 1];
    const yGapAbove = Math.abs(preLine.y - headerLine.y);
    const looksLikeUpperHeader =
      yGapAbove <= 12 &&
      preLine.tokens.length > 0 &&
      preLine.tokens.every((t) => {
        const txt = t.text.trim();
        if (/\d{2,}|:/.test(txt)) return false;
        return /^[A-Za-z.%₹()/\s-]{1,22}$/.test(txt);
      });

    if (looksLikeUpperHeader) {
      for (const tok of preLine.tokens) {
        const overlapsExisting = headerTokens.some(
          (ht) => Math.max(ht.xStart, tok.xStart) <= Math.min(ht.xEnd, tok.xEnd) + 2
        );
        if (!overlapsExisting) {
          headerTokens.push({ ...tok });
        } else {
          // Prepend to the closest overlapping header token
          let bestIdx = 0;
          let bestOverlap = -1;
          headerTokens.forEach((ht, idx) => {
            const overlap = Math.min(ht.xEnd, tok.xEnd) - Math.max(ht.xStart, tok.xStart);
            if (overlap > bestOverlap) {
              bestOverlap = overlap;
              bestIdx = idx;
            }
          });
          headerTokens[bestIdx].text = `${tok.text} ${headerTokens[bestIdx].text}`.trim();
          headerTokens[bestIdx].xStart = Math.min(headerTokens[bestIdx].xStart, tok.xStart);
          headerTokens[bestIdx].xEnd = Math.max(headerTokens[bestIdx].xEnd, tok.xEnd);
        }
      }
      headerTokens.sort((a, b) => a.xStart - b.xStart);
      metadataEndIdx = headerLineIdx - 1;
    }
  }

  const colCount = headerTokens.length;

  // Compute horizontal midpoints between adjacent header columns to assign table cells cleanly
  const colRanges: Array<{ start: number; end: number; center: number }> = headerTokens.map(
    (tok, i) => {
      const prevEnd = i > 0 ? (headerTokens[i - 1].xEnd + tok.xStart) / 2 : -Infinity;
      const nextStart =
        i < colCount - 1 ? (tok.xEnd + headerTokens[i + 1].xStart) / 2 : Infinity;
      return {
        start: prevEnd,
        end: nextStart,
        center: (tok.xStart + tok.xEnd) / 2,
      };
    }
  );

  const findTargetColumn = (tok: MergedToken): number => {
    const tokCenter = (tok.xStart + tok.xEnd) / 2;

    for (let c = 0; c < colRanges.length; c++) {
      if (tokCenter >= colRanges[c].start && tokCenter < colRanges[c].end) {
        return c;
      }
    }

    let bestCol = 0;
    let bestDist = Infinity;
    for (let c = 0; c < colRanges.length; c++) {
      const d = Math.abs(tokCenter - colRanges[c].center);
      if (d < bestDist) {
        bestDist = d;
        bestCol = c;
      }
    }
    return bestCol;
  };

  const grid: string[][] = [];

  // Emit metadata rows above the header
  for (let i = 0; i < metadataEndIdx; i++) {
    grid.push(allLines[i].tokens.map((t) => t.text));
  }

  // Merge a wrapped 2nd header line below (e.g. "Item" / "No.", "GST" / "Rate", "GST Amt" / "(₹)")
  let bodyStartIdx = headerLineIdx + 1;
  if (bodyStartIdx < allLines.length) {
    const subLine = allLines[bodyStartIdx];
    const yGap = Math.abs(headerLine.y - subLine.y);
    const looksLikeHeaderContinuation =
      yGap <= 16 &&
      subLine.tokens.length > 0 &&
      subLine.tokens.every((t) => {
        const txt = t.text.trim();
        if (/\d{2,}/.test(txt)) return false;
        return /^[A-Za-z.%₹()/\s-]{1,22}$/.test(txt);
      });

    if (looksLikeHeaderContinuation) {
      for (const tok of subLine.tokens) {
        const col = findTargetColumn(tok);
        headerTokens[col].text = `${headerTokens[col].text} ${tok.text}`.trim();
      }
      bodyStartIdx += 1;
    }
  }

  // Emit the header row
  grid.push(headerTokens.map((t) => t.text));

  // Detect which header column holds item descriptions for wrapped-line merging
  const itemColIdx = headerTokens.findIndex((t) => {
    const nt = normToken(t.text);
    return (
      nt === 'item' ||
      nt === 'itemname' ||
      nt === 'medicinename' ||
      nt === 'particulars' ||
      nt === 'product' ||
      nt === 'description' ||
      nt.includes('itemdescription')
    );
  });

  // First pass: map all body lines into columns while tracking footer/note status
  interface BodyEntry {
    y: number;
    pageIndex: number;
    cells: string[];
    isSummaryOrFooter: boolean;
  }
  const bodyEntries: BodyEntry[] = [];

  for (let i = bodyStartIdx; i < allLines.length; i++) {
    const line = allLines[i];

    // Skip repeated table header rows on subsequent pages
    if (line.pageIndex > headerLine.pageIndex && scoreHeaderLine(line.tokens) >= 4) {
      continue;
    }

    const joinedLine = line.tokens.map((t) => t.text).join(' ').toLowerCase();
    const isFooterSummary =
      joinedLine.includes('taxable subtotal') ||
      joinedLine.includes('total gst') ||
      joinedLine.includes('grand total') ||
      joinedLine.includes('net payable') ||
      joinedLine.includes('sub total') ||
      joinedLine.includes('subtotal') ||
      joinedLine.startsWith('total ') ||
      joinedLine.startsWith('note:') ||
      joinedLine.includes("receiver's signature") ||
      joinedLine.includes('authorised signatory') ||
      joinedLine.includes('authorized signatory');

    if (isFooterSummary) {
      bodyEntries.push({
        y: line.y,
        pageIndex: line.pageIndex,
        cells: line.tokens.map((t) => t.text),
        isSummaryOrFooter: true,
      });
      continue;
    }

    const mappedRow = new Array<string>(colCount).fill('');
    for (const tok of line.tokens) {
      const col = findTargetColumn(tok);
      mappedRow[col] = mappedRow[col] ? `${mappedRow[col]} ${tok.text}` : tok.text;
    }

    bodyEntries.push({
      y: line.y,
      pageIndex: line.pageIndex,
      cells: mappedRow,
      isSummaryOrFooter: false,
    });
  }

  // Second pass: stitch vertically centered / wrapped Item description lines
  // (e.g. Line 1 of Item sits slightly ABOVE the row's batch/qty baseline, Line 2 sits slightly BELOW)
  const consumed = new Set<number>();
  if (itemColIdx >= 0) {
    const nonEmptyCols = (cells: string[]) =>
      cells.map((v, idx) => (v.trim().length > 0 ? idx : -1)).filter((idx) => idx !== -1);

    for (let i = 0; i < bodyEntries.length; i++) {
      const entry = bodyEntries[i];
      if (entry.isSummaryOrFooter) continue;
      const cols = nonEmptyCols(entry.cells);
      if (cols.length !== 1 || cols[0] !== itemColIdx) continue;

      const text = entry.cells[itemColIdx].trim();
      const prev = i > 0 ? bodyEntries[i - 1] : null;
      const next = i + 1 < bodyEntries.length ? bodyEntries[i + 1] : null;

      const nextIsRow =
        next &&
        !next.isSummaryOrFooter &&
        next.pageIndex === entry.pageIndex &&
        nonEmptyCols(next.cells).length >= 3 &&
        Math.abs(entry.y - next.y) <= 14 &&
        !next.cells[itemColIdx].trim();

      const prevIsRow =
        prev &&
        !prev.isSummaryOrFooter &&
        prev.pageIndex === entry.pageIndex &&
        nonEmptyCols(prev.cells).length >= 3 &&
        Math.abs(prev.y - entry.y) <= 16;

      if (nextIsRow && next) {
        next.cells[itemColIdx] = `${text} ${next.cells[itemColIdx]}`.trim();
        consumed.add(i);
      } else if (prevIsRow && prev) {
        prev.cells[itemColIdx] = `${prev.cells[itemColIdx]} ${text}`.trim();
        consumed.add(i);
      }
    }
  }

  bodyEntries.forEach((entry, idx) => {
    if (!consumed.has(idx)) {
      grid.push(entry.cells);
    }
  });

  return grid;
}

export async function parsePdfFileToGrid(buffer: ArrayBuffer): Promise<unknown[][]> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pagesItems: PdfRawTextItem[][] = [];
  let totalChars = 0;

  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const pageItems: PdfRawTextItem[] = [];

    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !('transform' in rawItem)) continue;
      const str = String(rawItem.str ?? '');
      if (str.trim().length === 0) continue;
      totalChars += str.trim().length;

      const t = rawItem.transform as number[];
      pageItems.push({
        str,
        x: Number(t[4] ?? 0),
        y: Number(t[5] ?? 0),
        width: Number(rawItem.width ?? 0),
        height: Number(rawItem.height ?? Math.abs(t[3] ?? 10)),
      });
    }

    pagesItems.push(pageItems);
  }

  if (totalChars < 20) {
    throw new Error(
      'This PDF appears to be a scanned image with no selectable text. Export a digital PDF / CSV / Excel from your distributor software, or add the medicines manually.'
    );
  }

  return pdfPagesTextToGrid(pagesItems);
}
