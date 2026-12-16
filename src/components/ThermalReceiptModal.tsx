import React, { useEffect, useState } from 'react';
import { FileDown, Printer, Usb, X } from 'lucide-react';
import type { SalesInvoice } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatQty } from '../lib/gst';
import { generateA4TaxInvoicePdf, generateUpiQrDataUrl, sendEscPosViaWebUsb } from '../lib/printers';

interface ThermalReceiptModalProps {
  invoice: SalesInvoice | null;
  onClose: () => void;
}

export const ThermalReceiptModal: React.FC<ThermalReceiptModalProps> = ({ invoice, onClose }) => {
  const { getLocationById, getItemById, settings, items, pushToast } = useErp();
  const [qrUrl, setQrUrl] = useState<string>('');
  const [usbBusy, setUsbBusy] = useState(false);

  const invoiceLocation = invoice ? getLocationById(invoice.location_id) : undefined;
  const effectiveUpiId = invoiceLocation?.upi_id_override?.trim() || settings.upi_id;

  useEffect(() => {
    let active = true;
    if (invoice && invoice.grand_total > 0 && effectiveUpiId) {
      generateUpiQrDataUrl({
        upiId: effectiveUpiId,
        payeeName: settings.upi_payee_name,
        amount: invoice.grand_total,
        invoiceNo: invoice.invoice_no,
      })
        .then((url) => {
          if (active) setQrUrl(url);
        })
        .catch(() => {
          if (active) setQrUrl('');
        });
    } else {
      setQrUrl('');
    }
    return () => {
      active = false;
    };
  }, [invoice, effectiveUpiId, settings.upi_payee_name]);

  if (!invoice) return null;

  const location = invoiceLocation;
  if (!location) return null;

  const handleBrowserPrint = () => {
    window.print();
  };

  const handleUsbPrint = async () => {
    setUsbBusy(true);
    const res = await sendEscPosViaWebUsb({ invoice, location, settings, items });
    setUsbBusy(false);
    pushToast(res.message, res.ok ? 'success' : 'error');
  };

  const handleA4Pdf = async () => {
    await generateA4TaxInvoicePdf({ invoice, location, settings, items });
    pushToast(`Downloaded A4 Tax Invoice PDF (${invoice.invoice_no})`, 'success');
  };

  const docTitle =
    invoice.doc_type === 'return' || invoice.doc_type === 'credit_note'
      ? 'CREDIT NOTE / RETURN'
      : invoice.doc_type === 'debit_note'
      ? 'DEBIT NOTE'
      : 'GST TAX INVOICE';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white border border-[#E9EAF0] rounded-xl shadow-xl max-w-lg w-full flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E9EAF0]">
          <div>
            <h3 className="text-sm font-semibold text-[#111827]">
              Print &amp; Export Receipt · <span className="font-mono">{invoice.invoice_no}</span>
            </h3>
            <p className="text-xs text-[#6B7280]">
              Supports 80mm thermal driver print, WebUSB ESC/POS, and A4 laser PDF
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F7F7FB] hover:text-[#111827]"
            aria-label="Close receipt modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-3 bg-[#F7F7FB] border-b border-[#E9EAF0]">
          <button
            type="button"
            onClick={handleBrowserPrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#5B5BD6] text-white text-xs font-semibold hover:bg-[#4A4AC4] transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print 80mm Thermal
          </button>
          <button
            type="button"
            onClick={handleA4Pdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E9EAF0] text-[#111827] text-xs font-semibold hover:bg-gray-50 transition-colors"
          >
            <FileDown className="w-3.5 h-3.5" />
            A4 Laser PDF
          </button>
          <button
            type="button"
            onClick={handleUsbPrint}
            disabled={usbBusy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E9EAF0] text-[#111827] text-xs font-medium hover:bg-gray-50 transition-colors disabled:opacity-60"
          >
            <Usb className="w-3.5 h-3.5" />
            {usbBusy ? 'Connecting...' : 'USB ESC/POS'}
          </button>
        </div>

        {/* Scrollable 80mm Preview */}
        <div className="overflow-y-auto p-5 bg-[#EEEEFB]/40 flex justify-center">
          <div
            id="thermal-print-area"
            className="bg-white border border-[#E9EAF0] w-[302px] p-3.5 font-mono text-[11px] text-[#111827] leading-snug shadow-sm"
          >
            <div className="text-center border-b border-dashed border-gray-400 pb-2 mb-2">
              {settings.logo_data_url && (
                <img
                  src={settings.logo_data_url}
                  alt={settings.trade_name}
                  className="w-11 h-11 mx-auto mb-1 object-contain"
                />
              )}
              <div className="font-bold text-[13px] tracking-tight">{settings.trade_name}</div>
              <div className="text-[10px] font-semibold">{location.name}</div>
              <div className="text-[10px]">
                {location.address}, {location.city} - {location.pincode}
              </div>
              <div className="text-[10px]">Ph: {location.phone}</div>
              <div className="text-[10px] font-semibold mt-0.5">GSTIN: {settings.gstin}</div>
              <div className="text-[10px]">
                DL: {location.drug_license_retail || location.drug_license_wholesale}
              </div>
              <div className="font-bold text-[11px] mt-1 tracking-wider">{docTitle}</div>
            </div>

            <div className="text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2 space-y-0.5">
              <div className="flex justify-between">
                <span>Bill: {invoice.invoice_no}</span>
              </div>
              <div className="flex justify-between">
                <span>Date: {new Date(invoice.invoice_date).toLocaleString('en-IN')}</span>
              </div>
              <div>
                Patient: {invoice.customer_name}
                {invoice.customer_phone ? ` (${invoice.customer_phone})` : ''}
              </div>
              {invoice.has_schedule_h_h1 && (
                <div className="text-[9.5px] pt-0.5">
                  Dr: {invoice.doctor_name || 'Self'} ({invoice.doctor_reg_no || 'N/A'}) · Rx:{' '}
                  {invoice.prescription_no || 'N/A'}
                </div>
              )}
            </div>

            <table className="w-full text-[10px] border-b border-dashed border-gray-400 pb-2 mb-2">
              <thead>
                <tr className="border-b border-gray-300 text-left">
                  <th className="py-1">Item</th>
                  <th className="py-1 text-right">Qty</th>
                  <th className="py-1 text-right">Rate</th>
                  <th className="py-1 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((line) => {
                  const item = getItemById(line.item_id);
                  const qtyStr = line.sold_in_loose
                    ? `${line.loose_units_qty}${item?.loose_unit.slice(0, 1) ?? 'T'}`
                    : formatQty(line.qty_packs);
                  return (
                    <React.Fragment key={line.id}>
                      <tr>
                        <td className="pt-1 font-semibold pr-1">{item?.name ?? 'Medicine'}</td>
                        <td className="pt-1 text-right tabular-nums">{qtyStr}</td>
                        <td className="pt-1 text-right tabular-nums">{line.final_sale_rate.toFixed(0)}</td>
                        <td className="pt-1 text-right tabular-nums font-semibold">
                          {line.line_total.toFixed(2)}
                        </td>
                      </tr>
                      <tr className="text-[9px] text-gray-600">
                        <td colSpan={4} className="pb-1">
                          B:{line.batch_no} · Exp:{line.expiry_date ?? '-'} · HSN:{line.hsn_code} · GST:
                          {line.gst_rate}%
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>

            <div className="text-[10px] space-y-0.5 border-b border-dashed border-gray-400 pb-2 mb-2">
              <div className="flex justify-between">
                <span>MRP Subtotal:</span>
                <span className="tabular-nums">₹{invoice.subtotal_mrp.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Discount / Saved:</span>
                <span className="tabular-nums">-₹{invoice.discount_total.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxable Value:</span>
                <span className="tabular-nums">₹{invoice.taxable_total.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>CGST + SGST:</span>
                <span className="tabular-nums">
                  ₹{invoice.cgst_total.toFixed(2)} + ₹{invoice.sgst_total.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-[12px] pt-1 border-t border-gray-300">
                <span>NET PAYABLE:</span>
                <span className="tabular-nums">₹{invoice.grand_total.toFixed(2)}</span>
              </div>
              <div className="text-[9.5px] pt-0.5">
                Paid via {invoice.payment_mode.toUpperCase()} · Cashier: {invoice.cashier_name}
              </div>
            </div>

            {qrUrl && (
              <div className="flex flex-col items-center my-2">
                <img src={qrUrl} alt="UPI QR" className="w-24 h-24" />
                <div className="text-[9px] text-gray-600">Scan UPI to Pay ({effectiveUpiId})</div>
              </div>
            )}

            <div className="text-center text-[9px] text-gray-600 mt-1.5">
              <div>{settings.default_terms}</div>
              <div className="font-semibold mt-1 text-[#111827]">
                {location.receipt_footer_note?.trim() || 'Thank you! Wishing you good health.'}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
