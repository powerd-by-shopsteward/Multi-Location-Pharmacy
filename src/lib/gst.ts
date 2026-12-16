import type { GstRate, PurchaseInvoice, SalesInvoice, Item } from '../types/erp';

export function formatINR(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatQty(qty: number): string {
  if (Number.isInteger(qty)) return String(qty);
  return qty.toFixed(2).replace(/\.?0+$/, '');
}

export function daysUntilExpiry(expiryDate: string | null): number | null {
  if (!expiryDate) return null;
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const exp = new Date(expiryDate);
  exp.setHours(0, 0, 0, 0);
  return Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function getExpiryStatus(expiryDate: string | null): {
  label: string;
  tone: 'neutral' | 'safe' | 'warning' | 'danger';
  days: number | null;
} {
  const days = daysUntilExpiry(expiryDate);
  if (days === null) return { label: 'Non-Expiry', tone: 'neutral', days: null };
  if (days < 0) return { label: `Expired (${Math.abs(days)}d ago)`, tone: 'danger', days };
  if (days <= 30) return { label: `Expiring (${days}d)`, tone: 'danger', days };
  if (days <= 90) return { label: `Near Expiry (${days}d)`, tone: 'warning', days };
  return { label: 'Safe', tone: 'safe', days };
}

/**
 * In Indian retail pharmacy POS, MRP / Sale Rate is inclusive of GST.
 * Extract taxable value and split GST equally into CGST + SGST (single GSTIN intra-state).
 */
export function computeInclusiveGstLine(params: {
  inclusiveLineTotal: number;
  gstRate: GstRate;
}) {
  const { inclusiveLineTotal, gstRate } = params;
  const divisor = 1 + gstRate / 100;
  const taxableValue = round2(inclusiveLineTotal / divisor);
  const totalGst = round2(inclusiveLineTotal - taxableValue);
  const cgstAmount = round2(totalGst / 2);
  const sgstAmount = round2(totalGst - cgstAmount);
  return {
    taxableValue,
    cgstAmount,
    sgstAmount,
    lineTotal: round2(inclusiveLineTotal),
  };
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface HsnSummaryRow {
  hsn_code: string;
  gst_rate: number;
  total_qty: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  total_tax: number;
  gross_value: number;
}

export function buildHsnSummary(invoices: SalesInvoice[]): HsnSummaryRow[] {
  const map = new Map<string, HsnSummaryRow>();
  for (const inv of invoices) {
    const sign = inv.doc_type === 'return' || inv.doc_type === 'credit_note' ? -1 : 1;
    for (const line of inv.items) {
      const key = `${line.hsn_code}|${line.gst_rate}`;
      const existing = map.get(key) ?? {
        hsn_code: line.hsn_code,
        gst_rate: line.gst_rate,
        total_qty: 0,
        taxable_value: 0,
        cgst_amount: 0,
        sgst_amount: 0,
        total_tax: 0,
        gross_value: 0,
      };
      existing.total_qty = round2(existing.total_qty + sign * line.qty_packs);
      existing.taxable_value = round2(existing.taxable_value + sign * line.taxable_value);
      existing.cgst_amount = round2(existing.cgst_amount + sign * line.cgst_amount);
      existing.sgst_amount = round2(existing.sgst_amount + sign * line.sgst_amount);
      existing.total_tax = round2(existing.cgst_amount + existing.sgst_amount);
      existing.gross_value = round2(existing.gross_value + sign * line.line_total);
      map.set(key, existing);
    }
  }
  return Array.from(map.values()).sort((a, b) => a.hsn_code.localeCompare(b.hsn_code));
}

export interface Gstr3BSummary {
  outwardTaxableSupplies: number;
  outwardCgst: number;
  outwardSgst: number;
  inwardPurchaseTaxable: number;
  itcCgst: number;
  itcSgst: number;
  itcIgst: number;
  netCgstPayable: number;
  netSgstPayable: number;
  totalNetTaxPayable: number;
}

export function buildGstr3BSummary(
  salesInvoices: SalesInvoice[],
  purchaseInvoices: PurchaseInvoice[]
): Gstr3BSummary {
  let outwardTaxable = 0;
  let outwardCgst = 0;
  let outwardSgst = 0;

  for (const inv of salesInvoices) {
    const sign = inv.doc_type === 'return' || inv.doc_type === 'credit_note' ? -1 : 1;
    outwardTaxable += sign * inv.taxable_total;
    outwardCgst += sign * inv.cgst_total;
    outwardSgst += sign * inv.sgst_total;
  }

  let inwardTaxable = 0;
  let itcCgst = 0;
  let itcSgst = 0;
  let itcIgst = 0;

  for (const pur of purchaseInvoices) {
    const sign = pur.entry_type === 'purchase_return' ? -1 : 1;
    inwardTaxable += sign * pur.subtotal;
    itcCgst += sign * pur.cgst_total;
    itcSgst += sign * pur.sgst_total;
    itcIgst += sign * pur.igst_total;
  }

  const netCgstPayable = round2(outwardCgst - itcCgst);
  const netSgstPayable = round2(outwardSgst - itcSgst);

  return {
    outwardTaxableSupplies: round2(outwardTaxable),
    outwardCgst: round2(outwardCgst),
    outwardSgst: round2(outwardSgst),
    inwardPurchaseTaxable: round2(inwardTaxable),
    itcCgst: round2(itcCgst),
    itcSgst: round2(itcSgst),
    itcIgst: round2(itcIgst),
    netCgstPayable,
    netSgstPayable,
    totalNetTaxPayable: round2(netCgstPayable + netSgstPayable - itcIgst),
  };
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function resolveItemName(items: Item[], itemId: string): string {
  return items.find((i) => i.id === itemId)?.name ?? 'Unknown Item';
}
