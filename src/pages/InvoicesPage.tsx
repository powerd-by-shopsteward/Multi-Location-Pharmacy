import React, { useEffect, useMemo, useState } from 'react';
import { Printer, RotateCcw, Search } from 'lucide-react';
import type { SalesDocType, SalesInvoice } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatINR } from '../lib/gst';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';

export const InvoicesPage: React.FC<{
  prefillSearch?: { query: string; nonce: number };
}> = ({ prefillSearch }) => {
  const {
    isAdminSession,
    isAllBranchesView,
    activeLocationId,
    setActiveLocationId,
    locations,
    invoices,
    getLocationById,
    getItemById,
    createPosInvoice,
    pushToast,
  } = useErp();

  const [docFilter, setDocFilter] = useState<'all' | SalesDocType>('all');
  const [search, setSearch] = useState('');
  const [printInvoice, setPrintInvoice] = useState<SalesInvoice | null>(null);

  useEffect(() => {
    if (prefillSearch?.query) {
      setSearch(prefillSearch.query);
    }
  }, [prefillSearch?.nonce, prefillSearch?.query]);

  const shops = locations.filter((l) => l.location_type === 'shop');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (!isAllBranchesView && inv.location_id !== activeLocationId) return false;
      if (docFilter !== 'all' && inv.doc_type !== docFilter) return false;
      if (!q) return true;
      return (
        inv.invoice_no.toLowerCase().includes(q) ||
        inv.customer_name.toLowerCase().includes(q) ||
        inv.customer_phone.toLowerCase().includes(q) ||
        inv.doctor_name.toLowerCase().includes(q)
      );
    });
  }, [invoices, isAllBranchesView, activeLocationId, docFilter, search]);

  const handleIssueCreditReturn = (orig: SalesInvoice) => {
    const res = createPosInvoice({
      location_id: orig.location_id,
      customer_id: orig.customer_id,
      customer_name: orig.customer_name,
      customer_phone: orig.customer_phone,
      doc_type: 'credit_note',
      original_invoice_id: orig.id,
      payment_mode: orig.payment_mode,
      cash_paid: orig.cash_paid,
      upi_paid: orig.upi_paid,
      card_paid: orig.card_paid,
      doctor_name: orig.doctor_name,
      doctor_reg_no: orig.doctor_reg_no,
      prescription_no: orig.prescription_no,
      patient_address: orig.patient_address,
      notes: `Full return / Credit Note against ${orig.invoice_no}`,
      items: orig.items.map(({ id: _id, ...rest }) => rest),
    });

    if (!res.ok || !res.invoice) {
      pushToast(res.error ?? 'Failed to issue credit note.', 'error');
      return;
    }
    pushToast(
      `Issued Credit Note ${res.invoice.invoice_no} and restored stock to ${getLocationById(orig.location_id)?.code}.`,
      'success'
    );
    setPrintInvoice(res.invoice);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {isAdminSession && (
            <select
              aria-label="Filter by Shop"
              value={activeLocationId}
              onChange={(e) => setActiveLocationId(e.target.value)}
              className="px-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg bg-[#F7F7FB] font-medium"
            >
              <option value="all">All 3 Shops</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filter by Document Type"
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value as 'all' | SalesDocType)}
            className="px-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg bg-[#F7F7FB] font-medium"
          >
            <option value="all">All Doc Types</option>
            <option value="sale">POS Sales</option>
            <option value="return">Sales Returns</option>
            <option value="credit_note">Credit Notes</option>
            <option value="debit_note">Debit Notes</option>
            <option value="exchange">Exchanges</option>
          </select>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bill no, patient, doctor..."
            className="pl-8 pr-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg bg-[#F7F7FB] focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
          />
        </div>
      </div>

      <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                <th className="py-3 px-4 font-medium">Invoice No</th>
                <th className="py-3 px-3 font-medium">Branch</th>
                <th className="py-3 px-3 font-medium">Patient &amp; Rx</th>
                <th className="py-3 px-3 font-medium">Items</th>
                <th className="py-3 px-3 font-medium">Mode</th>
                <th className="py-3 px-3 font-medium text-right">GST</th>
                <th className="py-3 px-3 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAF0]">
              {filtered.map((inv) => {
                const loc = getLocationById(inv.location_id);
                const isCredit = inv.doc_type === 'return' || inv.doc_type === 'credit_note';
                return (
                  <tr key={inv.id} className="hover:bg-[#F7F7FB]/50">
                    <td className="py-3 px-4">
                      <div className="tabular-nums font-semibold text-[#111827]">{inv.invoice_no}</div>
                      <div className="text-[11px] text-[#6B7280] capitalize">
                        {inv.doc_type.replace('_', ' ')} ·{' '}
                        {new Date(inv.invoice_date).toLocaleDateString('en-IN')}
                      </div>
                    </td>
                    <td className="py-3 px-3 tabular-nums font-semibold text-[#5B5BD6]">
                      {loc?.code}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-[#111827]">{inv.customer_name}</div>
                      <div className="text-[11px] text-[#6B7280]">
                        {inv.customer_phone || 'No phone'}
                        {inv.has_schedule_h_h1 && inv.doctor_name ? ` · Dr. ${inv.doctor_name}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-[11px] text-[#4B5563]">
                      {inv.items.map((l) => getItemById(l.item_id)?.name).join(', ')}
                    </td>
                    <td className="py-3 px-3 uppercase tabular-nums text-[11px] text-[#4B5563]">
                      {inv.payment_mode}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums tabular-nums text-[#6B7280]">
                      {formatINR(inv.cgst_total + inv.sgst_total)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right tabular-nums font-bold tabular-nums ${
                        isCredit ? 'text-red-600' : 'text-[#111827]'
                      }`}
                    >
                      {isCredit ? '-' : ''}
                      {formatINR(inv.grand_total)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPrintInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EEEEFB] text-[#5B5BD6] font-semibold hover:bg-[#5B5BD6] hover:text-white"
                        >
                          <Printer className="w-3 h-3" /> Print
                        </button>
                        {inv.doc_type === 'sale' && (
                          <button
                            type="button"
                            onClick={() => handleIssueCreditReturn(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E9EAF0] text-[#4B5563] font-medium hover:text-red-600 hover:border-red-300"
                            title="Issue Credit Note & Return Stock"
                          >
                            <RotateCcw className="w-3 h-3" /> Return
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ThermalReceiptModal invoice={printInvoice} onClose={() => setPrintInvoice(null)} />
    </div>
  );
};
