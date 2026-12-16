import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { BusinessSettings, Item, Location, SalesInvoice } from '../types/erp';
import { formatQty, round2 } from './gst';

export async function generateUpiQrDataUrl(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  invoiceNo: string;
}): Promise<string> {
  const { upiId, payeeName, amount, invoiceNo } = params;
  const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    payeeName
  )}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Bill ${invoiceNo}`)}`;
  return QRCode.toDataURL(upiUri, { width: 140, margin: 1 });
}

export async function generateA4TaxInvoicePdf(params: {
  invoice: SalesInvoice;
  location: Location;
  settings: BusinessSettings;
  items: Item[];
}): Promise<void> {
  const { invoice, location, settings, items } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Top Header Band
  doc.setFillColor(30, 30, 58);
  doc.rect(0, 0, 210, 28, 'F');

  let headerTextX = 14;
  if (settings.logo_data_url && settings.logo_data_url.startsWith('data:image/')) {
    try {
      const imgType = settings.logo_data_url.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(14, 5, 18, 18, 2, 2, 'F');
      doc.addImage(settings.logo_data_url, imgType, 15, 6, 16, 16);
      headerTextX = 36;
    } catch {
      headerTextX = 14;
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(settings.legal_name, headerTextX, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `${location.name} · ${location.address}, ${location.city} - ${location.pincode}`,
    headerTextX,
    18
  );
  doc.text(
    `GSTIN: ${settings.gstin}   |   DL No: ${location.drug_license_retail || location.drug_license_wholesale || 'Applied'}   |   Ph: ${location.phone}`,
    headerTextX,
    23
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  const titleMap: Record<SalesInvoice['doc_type'], string> = {
    sale: 'TAX INVOICE',
    return: 'SALES RETURN',
    exchange: 'EXCHANGE BILL',
    credit_note: 'CREDIT NOTE',
    debit_note: 'DEBIT NOTE',
  };
  doc.text(titleMap[invoice.doc_type], 196, 13, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Invoice No: ${invoice.invoice_no}`, 196, 19, { align: 'right' });
  doc.text(`Date: ${new Date(invoice.invoice_date).toLocaleString('en-IN')}`, 196, 24, { align: 'right' });

  // Customer & Compliance Box
  doc.setTextColor(17, 24, 39);
  doc.setDrawColor(225, 228, 236);
  doc.rect(14, 34, 182, invoice.has_schedule_h_h1 ? 26 : 18);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('BILL TO / PATIENT', 18, 40);
  doc.setFont('helvetica', 'normal');
  doc.text(`${invoice.customer_name} ${invoice.customer_phone ? `(${invoice.customer_phone})` : ''}`, 18, 46);
  if (invoice.patient_address) {
    doc.text(`Address: ${invoice.patient_address}`, 18, 51);
  }

  doc.setFont('helvetica', 'bold');
  doc.text('PAYMENT & COUNTER', 125, 40);
  doc.setFont('helvetica', 'normal');
  doc.text(`Mode: ${invoice.payment_mode.toUpperCase()}  |  Cashier: ${invoice.cashier_name}`, 125, 46);

  if (invoice.has_schedule_h_h1) {
    doc.setFont('helvetica', 'bold');
    doc.text(
      `Rx Compliance (Sch H/H1): Dr. ${invoice.doctor_name || 'N/A'} (Reg: ${invoice.doctor_reg_no || 'N/A'}) · Rx No: ${invoice.prescription_no || 'N/A'}`,
      18,
      57
    );
  }

  // Line Items Table
  const tableStartY = invoice.has_schedule_h_h1 ? 65 : 57;
  const rows = invoice.items.map((line, idx) => {
    const item = items.find((i) => i.id === line.item_id);
    const qtyText = line.sold_in_loose
      ? `${line.loose_units_qty} ${item?.loose_unit ?? 'Tabs'}`
      : `${formatQty(line.qty_packs)} ${item?.pack_unit ?? 'Strip'}`;
    return [
      String(idx + 1),
      `${item?.name ?? 'Medicine'}\n${item?.manufacturer ?? ''}`,
      line.hsn_code,
      `${line.batch_no}\n${line.expiry_date ?? '-'}`,
      qtyText,
      line.mrp.toFixed(2),
      line.final_sale_rate.toFixed(2),
      `${line.gst_rate}%`,
      line.taxable_value.toFixed(2),
      line.line_total.toFixed(2),
    ];
  });

  autoTable(doc, {
    startY: tableStartY,
    head: [['#', 'Particulars', 'HSN', 'Batch / Exp', 'Qty', 'MRP', 'Rate', 'GST%', 'Taxable', 'Total (INR)']],
    body: rows,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [17, 24, 39] },
    headStyles: { fillColor: [91, 91, 214], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 48 },
      2: { cellWidth: 16 },
      3: { cellWidth: 22 },
      4: { cellWidth: 16, halign: 'right' },
      5: { cellWidth: 13, halign: 'right' },
      6: { cellWidth: 14, halign: 'right' },
      7: { cellWidth: 11, halign: 'right' },
      8: { cellWidth: 16, halign: 'right' },
      9: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 150;

  // Tax Summary & Totals
  const summaryY = Math.min(finalY + 8, 240);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('GST Breakup (Intra-State Single GSTIN):', 14, summaryY);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Taxable Value: INR ${invoice.taxable_total.toFixed(2)}   |   CGST: INR ${invoice.cgst_total.toFixed(2)}   |   SGST: INR ${invoice.sgst_total.toFixed(2)}`,
    14,
    summaryY + 5
  );
  doc.text(`Terms: ${settings.default_terms}`, 14, summaryY + 13, { maxWidth: 115 });

  // Grand Total Box
  doc.setFillColor(247, 247, 251);
  doc.setDrawColor(225, 228, 236);
  doc.rect(134, summaryY - 3, 62, 28, 'FD');
  doc.setFontSize(8.5);
  doc.text('MRP Subtotal:', 138, summaryY + 3);
  doc.text(`INR ${invoice.subtotal_mrp.toFixed(2)}`, 192, summaryY + 3, { align: 'right' });

  doc.text('Discount / Savings:', 138, summaryY + 9);
  doc.text(`- INR ${round2(invoice.discount_total).toFixed(2)}`, 192, summaryY + 9, { align: 'right' });

  doc.text('Round Off:', 138, summaryY + 14);
  doc.text(`${invoice.round_off >= 0 ? '+' : ''}${invoice.round_off.toFixed(2)}`, 192, summaryY + 14, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('GRAND TOTAL:', 138, summaryY + 21);
  doc.text(`INR ${invoice.grand_total.toFixed(2)}`, 192, summaryY + 21, { align: 'right' });

  // UPI QR on bottom right if positive total
  if (invoice.grand_total > 0 && settings.upi_id) {
    try {
      const qrData = await generateUpiQrDataUrl({
        upiId: settings.upi_id,
        payeeName: settings.upi_payee_name,
        amount: invoice.grand_total,
        invoiceNo: invoice.invoice_no,
      });
      doc.addImage(qrData, 'PNG', 166, summaryY + 28, 26, 26);
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.text('Scan UPI to Pay', 179, summaryY + 57, { align: 'center' });
    } catch {
      // Ignore QR error in PDF
    }
  }

  doc.setFontSize(8);
  doc.text('Authorized Signatory (For ' + settings.trade_name + ')', 14, 282);
  doc.save(`${invoice.invoice_no.replace(/\//g, '_')}_A4.pdf`);
}

/**
 * Direct WebUSB ESC/POS printing for 80mm thermal printers (Chrome/Edge desktop).
 * Falls back gracefully with clear guidance if browser doesn't expose WebUSB or no device selected.
 */
export async function sendEscPosViaWebUsb(params: {
  invoice: SalesInvoice;
  location: Location;
  settings: BusinessSettings;
  items: Item[];
}): Promise<{ ok: boolean; message: string }> {
  const nav = navigator as Navigator & {
    usb?: {
      requestDevice: (opts: { filters: Array<{ classCode?: number }> }) => Promise<{
        open: () => Promise<void>;
        selectConfiguration: (n: number) => Promise<void>;
        claimInterface: (n: number) => Promise<void>;
        transferOut: (endpoint: number, data: Uint8Array) => Promise<void>;
        close: () => Promise<void>;
        configuration?: { interfaces: Array<{ interfaceNumber: number; alternate: { endpoints: Array<{ direction: string; endpointNumber: number }> } }> };
      }>;
    };
  };

  if (!nav.usb) {
    return {
      ok: false,
      message: 'WebUSB is unavailable in this browser. Use "Print 80mm Thermal" to print via OS thermal driver.',
    };
  }

  try {
    const device = await nav.usb.requestDevice({ filters: [{ classCode: 7 }] });
    await device.open();
    await device.selectConfiguration(1);
    const iface = device.configuration?.interfaces[0];
    const ifaceNo = iface?.interfaceNumber ?? 0;
    await device.claimInterface(ifaceNo);
    const outEp = iface?.alternate.endpoints.find((ep) => ep.direction === 'out')?.endpointNumber ?? 1;

    const { invoice, location, settings, items } = params;
    const lines: string[] = [
      '\x1B@', // ESC @ init
      '\x1Ba\x01', // Center
      `${settings.trade_name}\n`,
      `${location.name}\n`,
      `${location.address}, ${location.city}\n`,
      `GSTIN: ${settings.gstin}\n`,
      `DL: ${location.drug_license_retail || location.drug_license_wholesale}\n`,
      '------------------------------------------\n',
      '\x1Ba\x00', // Left
      `Bill: ${invoice.invoice_no}\n`,
      `Date: ${new Date(invoice.invoice_date).toLocaleString('en-IN')}\n`,
      `Cust: ${invoice.customer_name}\n`,
      '------------------------------------------\n',
      'Item                Qty     Rate    Amount\n',
      '------------------------------------------\n',
    ];

    for (const line of invoice.items) {
      const name = (items.find((i) => i.id === line.item_id)?.name ?? 'Item').slice(0, 18).padEnd(18, ' ');
      const qty = formatQty(line.qty_packs).padStart(5, ' ');
      const rate = line.final_sale_rate.toFixed(0).padStart(7, ' ');
      const amt = line.line_total.toFixed(2).padStart(9, ' ');
      lines.push(`${name}${qty}${rate}${amt}\n`);
      lines.push(`  B:${line.batch_no} Exp:${line.expiry_date ?? '-'} HSN:${line.hsn_code}\n`);
    }

    lines.push('------------------------------------------\n');
    lines.push(`Taxable: ${invoice.taxable_total.toFixed(2)}  CGST:${invoice.cgst_total.toFixed(2)} SGST:${invoice.sgst_total.toFixed(2)}\n`);
    lines.push('\x1Ba\x02'); // Right
    lines.push(`NET PAYABLE: INR ${invoice.grand_total.toFixed(2)}\n`);
    lines.push('\x1Ba\x01'); // Center
    lines.push('\nThank you! Get well soon.\n\n\n\n\x1DV\x41\x03'); // Cut

    const encoder = new TextEncoder();
    const bytes = encoder.encode(lines.join(''));
    await device.transferOut(outEp, bytes);
    await device.close();

    return { ok: true, message: 'Sent receipt directly to USB ESC/POS printer.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'USB printer cancelled or disconnected.',
    };
  }
}
