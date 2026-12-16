import * as XLSX from 'xlsx';
import type { DrugSchedule, GstRate } from '../types/erp';
import { parsePdfFileToGrid } from './pdfBillParser';

export type ImportColumnField =
  | 'item_name'
  | 'generic_name'
  | 'manufacturer'
  | 'barcode'
  | 'sku'
  | 'hsn_code'
  | 'gst_rate'
  | 'drug_schedule'
  | 'batch_no'
  | 'expiry_date'
  | 'billed_qty'
  | 'free_qty'
  | 'mrp'
  | 'ptr'
  | 'sale_rate'
  | 'discount_pct'
  | 'rate_diff';

export type ImportColumnMapping = Record<ImportColumnField, string>;

export interface ExtractedBillMetadata {
  billNo: string;
  invoiceDate: string; // YYYY-MM-DD or ''
  supplierName: string;
  supplierGstin: string;
  reportedGrandTotal: number | null;
}

export interface ParsedSpreadsheet {
  fileName: string;
  headerRowIndex: number;
  headers: string[];
  rows: Array<Record<string, unknown>>;
  mapping: ImportColumnMapping;
  metadata: ExtractedBillMetadata;
}

export interface NormalizedImportLine {
  rowIndex: number;
  itemName: string;
  genericName: string;
  manufacturer: string;
  barcode: string;
  sku: string;
  hsnCode: string;
  gstRate: GstRate;
  drugSchedule: DrugSchedule;
  packUnit: string;
  looseUnit: string;
  unitsPerPack: number;
  allowLooseSale: boolean;
  batchNo: string;
  expiryDate: string; // YYYY-MM-DD or ''
  billedQty: number;
  freeQty: number;
  mrp: number;
  hasExplicitMrp: boolean;
  ptr: number;
  saleRate: number;
  discountPct: number;
  rateDiff: number;
}

const FIELD_ALIASES: Record<ImportColumnField, string[]> = {
  item_name: [
    'itemname',
    'itemdescription',
    'medicinename',
    'productname',
    'item',
    'medicine',
    'product',
    'particulars',
    'description',
    'drugname',
    'name',
  ],
  generic_name: ['generic', 'genericname', 'salt', 'composition', 'molecule', 'content'],
  manufacturer: ['mfg', 'manufacturer', 'company', 'brand', 'make', 'div'],
  barcode: ['barcode', 'ean', 'gtin', 'upc', 'scancode'],
  sku: ['sku', 'itemcode', 'productcode', 'code', 'pcode'],
  hsn_code: ['hsn', 'hsncode', 'hsnsac', 'sac'],
  gst_rate: ['gstrate', 'gst%', 'gst', 'taxrate', 'tax%', 'gstper', 'tax'],
  drug_schedule: ['schedule', 'drugschedule', 'sch'],
  batch_no: ['batchno', 'batchnumber', 'batch', 'lotno', 'lot'],
  expiry_date: ['expirydate', 'expdate', 'expiry', 'exp', 'validupto', 'expmmyy'],
  billed_qty: ['billedqty', 'quantity', 'qty', 'billed', 'pcs', 'strips', 'packs', 'billqty'],
  free_qty: ['freeqty', 'free', 'schqty', 'bonus'],
  mrp: ['mrprate', 'mrp', 'retailprice'],
  ptr: ['ptr', 'purchaserate', 'pts', 'netrate', 'rate', 'cost', 'price', 'trate'],
  sale_rate: ['salerate', 'sellingrate', 'sp', 'retailrate'],
  discount_pct: ['discount%', 'disc%', 'discount', 'disc', 'td%', 'sch%'],
  rate_diff: ['ratediff', 'ratedifference', 'diff', 'adj'],
};

function cleanCellText(val: unknown): string {
  return String(val ?? '')
    .replace(/^\uFEFF/, '')
    .trim();
}

function normHeader(h: string): string {
  return cleanCellText(h)
    .toLowerCase()
    .replace(/₹/g, '')
    .replace(/[^a-z0-9%]/g, '');
}

const SUMMARY_PREFIXES = [
  'taxable subtotal',
  'subtotal',
  'sub total',
  'total gst',
  'cgst',
  'sgst',
  'igst',
  'grand total',
  'net total',
  'net payable',
  'round off',
  'total amount',
  'total',
];

function isSummaryLabel(text: string): boolean {
  const low = text
    .toLowerCase()
    .replace(/\(₹\)/g, '')
    .trim();
  if (!low) return false;
  return SUMMARY_PREFIXES.some((p) => low === p || low.startsWith(`${p} `) || low.startsWith(`${p}:`));
}

export function autoDetectColumnMapping(headers: string[]): ImportColumnMapping {
  const mapping = {} as ImportColumnMapping;
  const usedHeaders = new Set<string>();

  // Avoid matching summary/amount columns like "Taxable Amount (₹)", "GST Amt (₹)", "Line Total incl. GST (₹)"
  const isAmountColumn = (nh: string) =>
    nh.includes('amount') ||
    nh.includes('amt') ||
    nh.includes('total') ||
    nh.includes('taxable') ||
    nh.includes('linetotal');

  (Object.keys(FIELD_ALIASES) as ImportColumnField[]).forEach((field) => {
    const aliases = FIELD_ALIASES[field];
    // 1. Exact alias match
    let matched = headers.find((h) => !usedHeaders.has(h) && aliases.includes(normHeader(h)));
    // 2. Partial match (skipping amount/total columns so "GST Amount" doesn't steal "GST Rate")
    if (!matched) {
      matched = headers.find((h) => {
        if (usedHeaders.has(h)) return false;
        const nh = normHeader(h);
        if (isAmountColumn(nh)) return false;
        return aliases.some((a) => nh.includes(a));
      });
    }
    mapping[field] = matched ?? '';
    if (matched) usedHeaders.add(matched);
  });

  return mapping;
}

function findTableHeaderRowIndex(grid: unknown[][]): number {
  let bestIdx = 0;
  let bestScore = -1;

  const limit = Math.min(grid.length, 30);
  const allTableKeywords = new Set<string>([
    ...FIELD_ALIASES.item_name,
    ...FIELD_ALIASES.hsn_code,
    ...FIELD_ALIASES.batch_no,
    ...FIELD_ALIASES.expiry_date,
    ...FIELD_ALIASES.billed_qty,
    ...FIELD_ALIASES.ptr,
    ...FIELD_ALIASES.mrp,
    ...FIELD_ALIASES.gst_rate,
    ...FIELD_ALIASES.discount_pct,
    'itemno',
    'srno',
    'sno',
  ]);

  for (let r = 0; r < limit; r++) {
    const row = grid[r] ?? [];
    let nonEmpty = 0;
    let matches = 0;
    for (const cell of row) {
      const text = cleanCellText(cell);
      if (!text) continue;
      nonEmpty += 1;
      const nh = normHeader(text);
      if (
        allTableKeywords.has(nh) ||
        FIELD_ALIASES.item_name.some((a) => nh === a) ||
        FIELD_ALIASES.batch_no.some((a) => nh.includes(a)) ||
        FIELD_ALIASES.expiry_date.some((a) => nh.includes(a)) ||
        FIELD_ALIASES.billed_qty.some((a) => nh.includes(a))
      ) {
        matches += 1;
      }
    }
    // Require at least 3 columns to qualify as a bill items table header
    if (nonEmpty >= 3 && matches > bestScore) {
      bestScore = matches;
      bestIdx = r;
    }
  }

  return bestScore >= 2 ? bestIdx : 0;
}

function extractBillMetadata(grid: unknown[][], headerRowIdx: number): ExtractedBillMetadata {
  const meta: ExtractedBillMetadata = {
    billNo: '',
    invoiceDate: '',
    supplierName: '',
    supplierGstin: '',
    reportedGrandTotal: null,
  };

  const isMetadataLabel = (txt: string): boolean => {
    const clean = txt.replace(/:$/, '').trim().toLowerCase();
    if (!clean || clean.length > 28) return false;
    return (
      clean === 'date' ||
      clean === 'bill date' ||
      clean === 'invoice date' ||
      clean === 'bill no' ||
      clean === 'bill no.' ||
      clean === 'invoice no' ||
      clean === 'invoice no.' ||
      clean === 'inv no' ||
      clean === 'inv no.' ||
      clean === 'supplier' ||
      clean === 'supplier name' ||
      clean === 'distributor' ||
      clean === 'distributor name' ||
      clean === 'party' ||
      clean === 'party name' ||
      clean === 'buyer' ||
      clean === 'buyer name' ||
      clean === 'place' ||
      clean === 'gstin' ||
      clean === 'buyer gstin' ||
      clean === 'supplier gstin' ||
      clean === 'vendor gstin'
    );
  };

  const assignMetaField = (rawLabel: string, rawVal: string) => {
    const label = rawLabel.replace(/:$/, '').trim().toLowerCase();
    const val = rawVal.trim();
    if (!val) return;
    if ((label.includes('bill no') || label.includes('invoice no') || label === 'inv no') && !meta.billNo) {
      meta.billNo = val;
    } else if ((label === 'date' || label.includes('bill date') || label.includes('invoice date')) && !meta.invoiceDate) {
      meta.invoiceDate = normalizeDateIso(val) || meta.invoiceDate;
    } else if (
      (label === 'supplier' ||
        label.includes('supplier name') ||
        label.includes('distributor') ||
        label.includes('party')) &&
      !meta.supplierName
    ) {
      meta.supplierName = val;
    } else if ((label.includes('supplier gstin') || label.includes('vendor gstin')) && !meta.supplierGstin) {
      meta.supplierGstin = val.toUpperCase();
    }
  };

  // Scan top metadata rows (above the items table)
  for (let r = 0; r < headerRowIdx; r++) {
    const row = (grid[r] ?? []).map(cleanCellText).filter((c) => c.length > 0);
    if (row.length === 0) continue;

    // 1. Handle inline "Label: Value" cells common in PDF bills (e.g. ["Bill No: SB/26-27/9047", "Date: 16-12-2026"])
    for (const cell of row) {
      const colonIdx = cell.indexOf(':');
      if (colonIdx > 0) {
        assignMetaField(cell.slice(0, colonIdx), cell.slice(colonIdx + 1));
      }
    }

    // 2. Handle stacked PDF metadata grids: Row r = ["Bill No.", "Date"], Row r+1 = ["SB/26-27/9047", "16-12-2026"]
    const nextRow =
      r + 1 < headerRowIdx
        ? (grid[r + 1] ?? []).map(cleanCellText).filter((c) => c.length > 0)
        : [];
    const stackedLabelRow =
      row.length >= 2 &&
      isMetadataLabel(row[0]) &&
      isMetadataLabel(row[1]) &&
      nextRow.length >= row.length;

    if (stackedLabelRow) {
      row.forEach((lbl, idx) => {
        if (nextRow[idx] && !isMetadataLabel(nextRow[idx])) {
          assignMetaField(lbl, nextRow[idx]);
        }
      });
      continue;
    }

    // 3. Handle 2+ column horizontal metadata rows (e.g. CSV ["Bill No.", "SB/26-27/9047"] or ["Supplier", "Sunrise", "Mumbai"])
    if (row.length >= 2 && isMetadataLabel(row[0]) && !isMetadataLabel(row[1])) {
      const label = row[0].replace(/:$/, '').trim().toLowerCase();
      const val = label === 'supplier' || label.includes('supplier') || label.includes('distributor')
        ? row.slice(1).join(', ').trim()
        : row[1];
      assignMetaField(row[0], val);
    }
  }

  // Scan bottom rows for grand total
  for (let r = headerRowIdx + 1; r < grid.length; r++) {
    const row = (grid[r] ?? []).map(cleanCellText).filter((c) => c.length > 0);
    if (row.length >= 2) {
      const label = row[0].toLowerCase();
      if (label.includes('grand total') || label.includes('net payable') || label.includes('net total')) {
        const num = toNumber(row[row.length - 1], NaN);
        if (Number.isFinite(num)) meta.reportedGrandTotal = num;
      }
    }
  }

  return meta;
}

export async function parsePurchaseFile(file: File): Promise<ParsedSpreadsheet> {
  const buf = await file.arrayBuffer();
  const isPdf = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';

  let grid: unknown[][] = [];
  if (isPdf) {
    grid = await parsePdfFileToGrid(buf);
  } else {
    const workbook = XLSX.read(buf, { type: 'array', cellDates: false });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) {
      throw new Error('The uploaded file contains no readable sheets.');
    }
    const sheet = workbook.Sheets[firstSheet];
    grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: false });
  }

  if (grid.length === 0) {
    throw new Error('No data rows found in the uploaded bill.');
  }

  const headerRowIndex = findTableHeaderRowIndex(grid);
  const rawHeaderCells = (grid[headerRowIndex] ?? []).map(cleanCellText);

  // Build deduplicated header names aligned by column index
  const colNames: string[] = [];
  const seen = new Map<string, number>();
  rawHeaderCells.forEach((h, i) => {
    const base = h || `Column ${i + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    colNames.push(count === 0 ? base : `${base} (${count + 1})`);
  });

  const headers = colNames.filter((_, idx) => rawHeaderCells[idx]?.length > 0);
  if (headers.length === 0) {
    throw new Error('Could not detect any table column headers in this file.');
  }

  const rows: Array<Record<string, unknown>> = [];
  for (let r = headerRowIndex + 1; r < grid.length; r++) {
    const cells = grid[r] ?? [];
    const hasAnyValue = cells.some((c) => cleanCellText(c).length > 0);
    if (!hasAnyValue) continue;

    // Skip footer summary rows like "Taxable Subtotal (₹),468.84"
    const firstNonEmpty = cleanCellText(cells.find((c) => cleanCellText(c).length > 0) ?? '');
    if (isSummaryLabel(firstNonEmpty)) continue;

    const obj: Record<string, unknown> = {};
    colNames.forEach((col, cIdx) => {
      obj[col] = cells[cIdx] ?? '';
    });
    rows.push(obj);
  }

  if (rows.length === 0) {
    throw new Error('No medicine rows found below the header in this file.');
  }

  const mapping = autoDetectColumnMapping(headers);
  const metadata = extractBillMetadata(grid, headerRowIndex);

  return {
    fileName: file.name,
    headerRowIndex,
    headers,
    rows,
    mapping,
    metadata,
  };
}

function toNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  const raw = cleanCellText(val);
  if (!raw || raw === '-' || raw === '–' || raw === '—' || raw.toLowerCase() === 'nil' || raw.toLowerCase() === 'na') {
    return fallback;
  }
  // Extract first numeric value (handles "10%", "₹31.90", "2 strip", "5 pcs")
  const match = raw.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
  if (!match) return fallback;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : fallback;
}

function parseQtyAndUnit(val: unknown): { qty: number; unit: string } {
  const raw = cleanCellText(val);
  const qty = Math.max(0, toNumber(raw, 1));
  const unitToken = raw.replace(/[0-9.,\s-]/g, '').toLowerCase();

  let unit = '';
  if (unitToken.startsWith('strip') || unitToken === 'str') unit = 'Strip';
  else if (unitToken.startsWith('btl') || unitToken.startsWith('bot')) unit = 'Bottle';
  else if (unitToken.startsWith('pc') || unitToken.startsWith('nos') || unitToken.startsWith('sac')) unit = 'Piece';
  else if (unitToken.startsWith('box')) unit = 'Box';
  else if (unitToken.startsWith('tube') || unitToken.startsWith('tub')) unit = 'Tube';
  else if (unitToken.startsWith('vial')) unit = 'Vial';
  else if (unitToken.startsWith('tab')) unit = 'Tablet';
  else if (unitToken.startsWith('cap')) unit = 'Capsule';

  return { qty, unit };
}

function normalizeGst(val: unknown): GstRate {
  const num = Math.round(toNumber(val, 12));
  if (num === 0 || num === 5 || num === 12 || num === 18 || num === 28) return num;
  return 12;
}

function normalizeSchedule(val: unknown, fallbackText = ''): DrugSchedule {
  const combined = `${cleanCellText(val)} ${fallbackText}`.toUpperCase();
  if (/\bSCH\.?\s*H1\b/.test(combined) || combined.trim() === 'H1') return 'H1';
  if (/\bSCH\.?\s*X\b/.test(combined) || combined.trim() === 'X') return 'X';
  if (/\bSCH\.?\s*H\b/.test(combined) || combined.trim() === 'H') return 'H';
  return 'OTC';
}

function parseDescriptionHints(rawName: string): {
  cleanName: string;
  manufacturerHint: string;
  unitsPerPack: number;
  looseUnit: string;
  packUnitHint: string;
} {
  let text = rawName.trim();
  let manufacturerHint = '';

  // Remove trailing "(Sch. H)" / "(Sch H1)" for cleaner medicine display name
  text = text.replace(/\(\s*sch\.?\s*(h1|h|x)\s*\)/gi, '').trim();

  // Extract manufacturer after en-dash/em-dash/hyphen e.g. "Paracetamol 650 mg, 15 tabs – Sunrise Pharma"
  const dashSplit = text.split(/\s+[–—-]\s+/);
  if (dashSplit.length >= 2) {
    manufacturerHint = dashSplit.slice(1).join(' - ').trim();
    text = dashSplit[0].trim();
  }

  // Detect pack unit count e.g. "15 tabs", "10 caps"
  let unitsPerPack = 10;
  let looseUnit = 'Tablet';
  let packUnitHint = 'Strip';

  const countMatch = text.match(/(\d+)\s*(tabs?|tablets?|caps?|capsules?)/i);
  if (countMatch) {
    unitsPerPack = Math.max(1, Number(countMatch[1]) || 10);
    looseUnit = countMatch[2].toLowerCase().startsWith('cap') ? 'Capsule' : 'Tablet';
  } else if (/\b(syrup|ml|drops|gel|cream|ointment|sachet|powder|vial|inj)\b/i.test(text)) {
    unitsPerPack = 1;
    if (/\bsachet\b/i.test(text)) {
      packUnitHint = 'Sachet';
      looseUnit = 'Sachet';
    } else if (/\b(cream|gel|ointment)\b/i.test(text)) {
      packUnitHint = 'Tube';
      looseUnit = 'Tube';
    } else {
      packUnitHint = 'Bottle';
      looseUnit = 'Bottle';
    }
  }

  return {
    cleanName: text,
    manufacturerHint,
    unitsPerPack,
    looseUnit,
    packUnitHint,
  };
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function lastDayIso(year: number, month1to12: number): string {
  const m = Math.min(12, Math.max(1, month1to12));
  const lastDay = new Date(year, m, 0).getDate();
  return `${year}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function normalizeDateIso(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';

  // Excel serial date
  if (typeof val === 'number' && val > 20000 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }

  const raw = cleanCellText(val);
  if (!raw) return '';

  // ISO YYYY-MM-DD
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const yRaw = Number(dmyMatch[3]);
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // MM/YY or MM/YYYY or MM-YY (e.g. 08/2028, 08/27)
  const myMatch = raw.match(/^(\d{1,2})[-/](\d{2,4})$/);
  if (myMatch) {
    const m = Number(myMatch[1]);
    const yRaw = Number(myMatch[2]);
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (m >= 1 && m <= 12) return lastDayIso(y, m);
  }

  // MMM-YY or MMM-YYYY
  const textMonthMatch = raw.match(/^([A-Za-z]{3,4})[-\s/]*(\d{2,4})$/);
  if (textMonthMatch) {
    const m = MONTH_MAP[textMonthMatch[1].toLowerCase()];
    const yRaw = Number(textMonthMatch[2]);
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (m) return lastDayIso(y, m);
  }

  // DD MMM YYYY (e.g. 16 Dec 2026)
  const fullTextMatch = raw.match(/^(\d{1,2})[-\s/]+([A-Za-z]{3,4})[-\s/,]+(\d{2,4})$/);
  if (fullTextMatch) {
    const d = Number(fullTextMatch[1]);
    const m = MONTH_MAP[fullTextMatch[2].toLowerCase()];
    const yRaw = Number(fullTextMatch[3]);
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

export function extractNormalizedImportLines(
  rows: Array<Record<string, unknown>>,
  mapping: ImportColumnMapping
): NormalizedImportLine[] {
  const result: NormalizedImportLine[] = [];

  rows.forEach((row, idx) => {
    const get = (field: ImportColumnField) => {
      const col = mapping[field];
      return col ? row[col] : '';
    };

    const rawItemName = cleanCellText(get('item_name'));
    const barcode = cleanCellText(get('barcode'));
    if (!rawItemName && !barcode) return;
    if (isSummaryLabel(rawItemName)) return;

    const hints = parseDescriptionHints(rawItemName);
    const qtyParsed = parseQtyAndUnit(get('billed_qty'));
    const freeQty = Math.max(0, toNumber(get('free_qty'), 0));

    // Skip spurious footer rows that have neither qty nor batch nor rate
    const batchRaw = cleanCellText(get('batch_no')).toUpperCase();
    const ptrRaw = toNumber(get('ptr'), 0);
    const mrpRaw = toNumber(get('mrp'), 0);
    if (!batchRaw && ptrRaw === 0 && mrpRaw === 0 && cleanCellText(get('billed_qty')) === '') {
      return;
    }

    const gstRate = normalizeGst(get('gst_rate'));
    const discountPct = toNumber(get('discount_pct'), 0);
    const hasExplicitMrp = mrpRaw > 0;

    // If distributor bill doesn't include MRP column, estimate retail MRP from landed PTR + GST + ~25% retail margin
    const ptr = ptrRaw > 0 ? ptrRaw : mrpRaw > 0 ? Math.round(mrpRaw * 0.72 * 100) / 100 : 0;
    const effectiveMrp = hasExplicitMrp
      ? mrpRaw
      : Math.round(ptr * (1 + gstRate / 100) * 1.25 * 100) / 100;

    const saleRateRaw = toNumber(get('sale_rate'), 0);
    const saleRate =
      saleRateRaw > 0
        ? saleRateRaw
        : Math.round(effectiveMrp * 0.92 * 100) / 100;

    const packUnit = qtyParsed.unit || hints.packUnitHint;
    const allowLooseSale = hints.unitsPerPack > 1 && packUnit === 'Strip';

    result.push({
      rowIndex: idx + 1,
      itemName: hints.cleanName || `Scanned Item (${barcode})`,
      genericName: cleanCellText(get('generic_name')),
      manufacturer: cleanCellText(get('manufacturer')) || hints.manufacturerHint,
      barcode,
      sku: cleanCellText(get('sku')),
      hsnCode: cleanCellText(get('hsn_code')) || '30049099',
      gstRate,
      drugSchedule: normalizeSchedule(get('drug_schedule'), rawItemName),
      packUnit,
      looseUnit: hints.looseUnit,
      unitsPerPack: hints.unitsPerPack,
      allowLooseSale,
      batchNo:
        batchRaw || `B${new Date().getFullYear().toString().slice(-2)}${100 + idx}`,
      expiryDate: normalizeDateIso(get('expiry_date')),
      billedQty: qtyParsed.qty,
      freeQty,
      mrp: effectiveMrp,
      hasExplicitMrp,
      ptr,
      saleRate,
      discountPct,
      rateDiff: toNumber(get('rate_diff'), 0),
    });
  });

  return result;
}

export function downloadSamplePurchaseCsv(): void {
  const headers = [
    'Medicine Name',
    'Generic / Salt',
    'Manufacturer',
    'Barcode',
    'HSN',
    'GST %',
    'Schedule',
    'Batch No',
    'Expiry',
    'Qty',
    'Free',
    'PTR',
    'MRP',
    'Disc %',
  ];
  const sampleRows = [
    ['Montair-LC Tablet', 'Montelukast 10mg + Levocetirizine 5mg', 'Cipla Ltd', '890123400501', '30049099', '12', 'H', 'ML2609A', '09/27', '50', '5', '215.00', '330.00', '2'],
    ['Zerodol-SP Tablet', 'Aceclofenac + Paracetamol + Serratiopeptidase', 'Ipca Laboratories', '890123400502', '30049099', '12', 'H', 'ZD2611K', '11/27', '40', '4', '82.00', '128.00', '0'],
    ['Dolo 650 Tablet', 'Paracetamol IP 650mg', 'Micro Labs Ltd', '890123400101', '30049099', '12', 'OTC', 'DL2612M', '12/27', '100', '10', '22.00', '33.75', '0'],
  ];

  const csv = [headers, ...sampleRows]
    .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sample_distributor_purchase_bill.csv';
  a.click();
  URL.revokeObjectURL(url);
}
