import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Barcode,
  CheckCircle2,
  FileWarning,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CrossLocationBatchView,
  Item,
  ItemBatch,
  PaymentMode,
  SalesDocType,
  SalesInvoice,
} from '../types/erp';
import { normalizePhoneKey, useErp } from '../store/erpStore';
import {
  computeInclusiveGstLine,
  daysUntilExpiry,
  formatINR,
  formatQty,
  round2,
} from '../lib/gst';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';

interface CartLine {
  key: string;
  item: Item;
  batch: ItemBatch;
  soldInLoose: boolean;
  qtyInput: number; // packs if !soldInLoose, loose units if soldInLoose
  finalSaleRate: number; // per pack rate
  overrideReason: string;
}

export const PosPage: React.FC = () => {
  const {
    isAdminSession,
    locations,
    activeLocationId,
    setActiveLocationId,
    items,
    batches,
    stock,
    customers,
    getCrossLocationStock,
    getItemStockAtLocation,
    createPosInvoice,
    createTransferRequest,
    pushToast,
  } = useErp();

  const shops = useMemo(
    () => locations.filter((l) => l.location_type === 'shop'),
    [locations]
  );

  // POS can only bill at a retail shop; if Godown is selected globally, default POS view to Shop 1
  const activeShop = useMemo(() => {
    const found = shops.find((s) => s.id === activeLocationId);
    return found ?? shops[0];
  }, [shops, activeLocationId]);

  const barcodeRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);

  // Cross-shop modal state
  const [crossShopItem, setCrossShopItem] = useState<Item | null>(null);
  const [transferQuantities, setTransferQuantities] = useState<Record<string, number>>({});

  // Customer & Compliance State
  const [docType, setDocType] = useState<SalesDocType>('sale');
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerId, setCustomerId] = useState<string | undefined>(undefined);
  const [patientAddress, setPatientAddress] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [doctorRegNo, setDoctorRegNo] = useState('');
  const [prescriptionNo, setPrescriptionNo] = useState('');
  const [notes, setNotes] = useState('');

  // Payment State
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [cashPaid, setCashPaid] = useState<number>(0);
  const [upiPaid, setUpiPaid] = useState<number>(0);
  const [cardPaid, setCardPaid] = useState<number>(0);

  // Completed Receipt Modal
  const [completedInvoice, setCompletedInvoice] = useState<SalesInvoice | null>(null);

  const getAvailableBatchesForShop = (itemId: string, shopId: string) => {
    const shopStock = stock.filter(
      (s) => s.location_id === shopId && s.item_id === itemId && s.qty_available > 0
    );
    const list = shopStock
      .map((s) => {
        const batch = batches.find((b) => b.id === s.batch_id);
        return batch ? { batch, available: s.qty_available } : null;
      })
      .filter((x): x is { batch: ItemBatch; available: number } => x !== null)
      .sort((a, b) =>
        (a.batch.expiry_date ?? '9999-12-31').localeCompare(b.batch.expiry_date ?? '9999-12-31')
      );
    return list;
  };

  const addItemToCart = (item: Item, preferredBatch?: ItemBatch) => {
    if (!activeShop) return;
    const availBatches = getAvailableBatchesForShop(item.id, activeShop.id);

    // Filter out already expired batches when selling
    const validBatches =
      docType === 'return' || docType === 'credit_note'
        ? batches.filter((b) => b.item_id === item.id).map((b) => ({ batch: b, available: 999 }))
        : availBatches.filter((b) => {
            const d = daysUntilExpiry(b.batch.expiry_date);
            return d === null || d >= 0;
          });

    if (validBatches.length === 0) {
      // Open cross-shop availability modal automatically
      setCrossShopItem(item);
      pushToast(`${item.name} has 0 sellable stock at ${activeShop.code}. Showing other branches.`, 'info');
      return;
    }

    const picked =
      validBatches.find((b) => b.batch.id === preferredBatch?.id)?.batch ?? validBatches[0].batch;

    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (c) => c.item.id === item.id && c.batch.id === picked.id && !c.soldInLoose
      );
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          qtyInput: updated[existingIdx].qtyInput + 1,
        };
        return updated;
      }
      return [
        ...prev,
        {
          key: `${item.id}-${picked.id}-${Date.now()}`,
          item,
          batch: picked,
          soldInLoose: false,
          qtyInput: 1,
          finalSaleRate: picked.sale_rate,
          overrideReason: '',
        },
      ];
    });
  };

  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;
    const match = items.find(
      (i) => i.barcode.toLowerCase() === code || i.sku.toLowerCase() === code
    );
    if (!match) {
      pushToast(`No medicine matched barcode/SKU "${barcodeInput}".`, 'error');
      return;
    }
    addItemToCart(match);
    setBarcodeInput('');
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.generic_name.toLowerCase().includes(q) ||
        i.barcode.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.hsn_code.includes(q)
    );
  }, [items, searchQuery]);

  // Cart Financial Summary
  const cartSummary = useMemo(() => {
    let subtotalMrp = 0;
    let lineSum = 0;
    let taxableTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let hasScheduleH = false;
    let hasScheduleH1OrX = false;
    let hasOverride = false;

    const computedLines = cart.map((line) => {
      const qtyPacks = line.soldInLoose
        ? round2(line.qtyInput / Math.max(1, line.item.units_per_pack))
        : line.qtyInput;
      const inclusiveTotal = round2(qtyPacks * line.finalSaleRate);
      const gst = computeInclusiveGstLine({
        inclusiveLineTotal: inclusiveTotal,
        gstRate: line.item.gst_rate,
      });
      const isOverridden = Math.abs(line.finalSaleRate - line.batch.sale_rate) > 0.01;
      const discPct =
        line.batch.mrp > 0
          ? round2(Math.max(0, ((line.batch.mrp - line.finalSaleRate) / line.batch.mrp) * 100))
          : 0;

      subtotalMrp += line.batch.mrp * qtyPacks;
      lineSum += gst.lineTotal;
      taxableTotal += gst.taxableValue;
      cgstTotal += gst.cgstAmount;
      sgstTotal += gst.sgstAmount;
      if (line.item.drug_schedule !== 'OTC') hasScheduleH = true;
      if (line.item.drug_schedule === 'H1' || line.item.drug_schedule === 'X') {
        hasScheduleH1OrX = true;
      }
      if (isOverridden) hasOverride = true;

      return {
        line,
        qtyPacks,
        discPct,
        isOverridden,
        ...gst,
      };
    });

    const grandTotal = Math.round(lineSum);
    const roundOff = round2(grandTotal - lineSum);
    const discountTotal = round2(Math.max(0, subtotalMrp - lineSum));

    return {
      computedLines,
      subtotalMrp: round2(subtotalMrp),
      discountTotal,
      taxableTotal: round2(taxableTotal),
      cgstTotal: round2(cgstTotal),
      sgstTotal: round2(sgstTotal),
      roundOff,
      grandTotal,
      hasScheduleH,
      hasScheduleH1OrX,
      hasOverride,
    };
  }, [cart]);

  const handleCheckout = () => {
    if (!activeShop) return;
    if (cart.length === 0) {
      pushToast('Add at least one medicine to generate a bill.', 'error');
      return;
    }

    if (cartSummary.hasScheduleH1OrX && (!doctorName.trim() || !prescriptionNo.trim())) {
      pushToast(
        'Schedule H1 / X medicine in cart requires Doctor Name and Prescription No.',
        'error'
      );
      return;
    }

    const total = cartSummary.grandTotal;
    const resolvedCash = paymentMode === 'cash' ? total : paymentMode === 'split' ? cashPaid : 0;
    const resolvedUpi = paymentMode === 'upi' ? total : paymentMode === 'split' ? upiPaid : 0;
    const resolvedCard = paymentMode === 'card' ? total : paymentMode === 'split' ? cardPaid : 0;

    if (paymentMode === 'split' && Math.abs(resolvedCash + resolvedUpi + resolvedCard - total) > 1) {
      pushToast(`Split payments must equal ₹${total}.`, 'error');
      return;
    }

    const res = createPosInvoice({
      location_id: activeShop.id,
      customer_id: customerId,
      customer_name: customerName,
      customer_phone: customerPhone,
      doc_type: docType,
      payment_mode: paymentMode,
      cash_paid: resolvedCash,
      upi_paid: resolvedUpi,
      card_paid: resolvedCard,
      doctor_name: doctorName,
      doctor_reg_no: doctorRegNo,
      prescription_no: prescriptionNo,
      patient_address: patientAddress,
      notes,
      items: cartSummary.computedLines.map((cl) => ({
        item_id: cl.line.item.id,
        batch_id: cl.line.batch.id,
        batch_no: cl.line.batch.batch_no,
        expiry_date: cl.line.batch.expiry_date,
        hsn_code: cl.line.item.hsn_code,
        drug_schedule: cl.line.item.drug_schedule,
        qty_packs: cl.qtyPacks,
        sold_in_loose: cl.line.soldInLoose,
        loose_units_qty: cl.line.soldInLoose ? cl.line.qtyInput : 0,
        mrp: cl.line.batch.mrp,
        base_sale_rate: cl.line.batch.sale_rate,
        final_sale_rate: cl.line.finalSaleRate,
        discount_pct: cl.discPct,
        is_rate_overridden: cl.isOverridden,
        override_reason: cl.line.overrideReason,
        gst_rate: cl.line.item.gst_rate,
        taxable_value: cl.taxableValue,
        cgst_amount: cl.cgstAmount,
        sgst_amount: cl.sgstAmount,
        line_total: cl.lineTotal,
      })),
    });

    if (!res.ok || !res.invoice) {
      pushToast(res.error ?? 'Failed to save POS bill.', 'error');
      return;
    }

    pushToast(`Invoice ${res.invoice.invoice_no} saved at ${activeShop.code}.`, 'success');
    setCompletedInvoice(res.invoice);
    setCart([]);
    setCustomerName('Walk-in Customer');
    setCustomerPhone('');
    setCustomerId(undefined);
    setPatientAddress('');
    setDoctorName('');
    setDoctorRegNo('');
    setPrescriptionNo('');
    setNotes('');
  };

  const handleRequestTransferFromModal = (entry: CrossLocationBatchView) => {
    if (!activeShop || !crossShopItem) return;
    const key = `${entry.location.id}-${entry.batch.id}`;
    const reqQty = Math.max(1, Math.min(entry.qty_available, transferQuantities[key] ?? 2));
    const res = createTransferRequest({
      transfer_type: entry.location.location_type === 'godown' ? 'godown_to_shop' : 'shop_to_shop',
      from_location_id: entry.location.id,
      to_location_id: activeShop.id,
      notes: `POS counter request from ${activeShop.name} for ${crossShopItem.name}`,
      items: [
        {
          item_id: crossShopItem.id,
          batch_id: entry.batch.id,
          requested_qty: reqQty,
        },
      ],
    });
    if (res.ok && res.transfer) {
      pushToast(
        `Transfer ${res.transfer.transfer_no} requested (${reqQty} ${crossShopItem.pack_unit} from ${entry.location.code} -> ${activeShop.code}).`,
        'success'
      );
      setCrossShopItem(null);
    } else {
      pushToast(res.error ?? 'Unable to create transfer request.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Shop Counter Header (Admin sees 3-shop tabs; Shop login sees only its own store) */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {isAdminSession ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#6B7280] mr-1">Billing Counter:</span>
            {shops.map((shop) => {
              const selected = activeShop?.id === shop.id;
              return (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => {
                    setActiveLocationId(shop.id);
                    setCart([]);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    selected
                      ? 'bg-[#5B5BD6] text-white'
                      : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {shop.code} · {shop.name.split('—')[1]?.trim() || shop.name}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
            <span>{activeShop?.name}</span>
          </div>
        )}

        <div className="flex items-center gap-3 text-xs text-[#6B7280] tabular-nums">
          <span>Series: {activeShop?.invoice_prefix}/POS/26-27</span>
          <span className="text-[#D1D5DB]">|</span>
          <span>DL: {activeShop?.drug_license_retail}</span>
        </div>
      </div>

      {/* Main 2-Column POS Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Barcode + Medicine Search Catalog */}
        <div className="xl:col-span-5 bg-white border border-[#E9EAF0] rounded-xl p-4 space-y-3">
          {/* Barcode Scanner Input */}
          <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-[#5B5BD6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={barcodeRef}
                type="text"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder="Scan Barcode or enter SKU + Enter..."
                className="w-full pl-9 pr-3 py-2 text-xs tabular-nums bg-[#F7F7FB] border border-[#E9EAF0] rounded-lg focus:outline-none focus:border-[#5B5BD6] focus:bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold hover:bg-[#2B2B52] shrink-0"
            >
              Scan
            </button>
          </form>

          {/* Search Catalog */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search medicine name, salt, or HSN..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E9EAF0] rounded-lg focus:outline-none focus:border-[#5B5BD6]"
            />
          </div>

          {/* Medicine List with Real-Time Cross-Shop Stock Hint */}
          <div className="divide-y divide-[#E9EAF0] max-h-[600px] overflow-y-auto pr-1">
            {filteredCatalog.map((item) => {
              const localQty = activeShop ? getItemStockAtLocation(item.id, activeShop.id) : 0;
              const crossRows = getCrossLocationStock(item.id);
              const otherShops = crossRows.filter((r) => r.location.id !== activeShop?.id);
              const otherSummary = Array.from(
                otherShops.reduce((m, r) => {
                  m.set(r.location.code, round2((m.get(r.location.code) ?? 0) + r.qty_available));
                  return m;
                }, new Map<string, number>())
              );

              const fefoBatch = getAvailableBatchesForShop(item.id, activeShop?.id ?? '')[0]?.batch;

              return (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-[#111827]">{item.name}</span>
                      {item.drug_schedule !== 'OTC' && (
                        <span
                          className={`text-[10px] tabular-nums font-bold ${
                            item.drug_schedule === 'H1' || item.drug_schedule === 'X'
                              ? 'text-red-600'
                              : 'text-amber-700'
                          }`}
                        >
                          [Sch {item.drug_schedule}]
                        </span>
                      )}
                      {item.storage_condition === 'Cold Chain (2-8°C)' && (
                        <span className="text-[10px] font-medium text-sky-700">2-8°C Cold</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#6B7280] truncate">{item.generic_name}</div>
                    <div className="text-[11px] tabular-nums text-[#6B7280] mt-1 flex flex-wrap items-center gap-x-2">
                      <span>HSN {item.hsn_code}</span>
                      <span>·</span>
                      <span>GST {item.gst_rate}%</span>
                      {fefoBatch && (
                        <>
                          <span>·</span>
                          <span className="text-[#111827] font-medium">
                            MRP ₹{fefoBatch.mrp.toFixed(2)} / Rate ₹{fefoBatch.sale_rate.toFixed(2)}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Local vs Cross-Shop Availability */}
                    <div className="mt-1.5 text-[11px]">
                      {localQty > 0 ? (
                        <span className="tabular-nums font-semibold text-emerald-700">
                          In {activeShop?.code}: {formatQty(localQty)} {item.pack_unit}
                        </span>
                      ) : (
                        <span className="font-semibold text-red-600">
                          0 at {activeShop?.code}
                        </span>
                      )}
                      {otherSummary.length > 0 && (
                        <span className="text-[#6B7280] ml-2 tabular-nums">
                          · Other: {otherSummary.map(([c, q]) => `${c}(${formatQty(q)})`).join(' ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => addItemToCart(item)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        localQty > 0 || docType === 'return' || docType === 'credit_note'
                          ? 'bg-[#EEEEFB] text-[#5B5BD6] hover:bg-[#5B5BD6] hover:text-white'
                          : 'bg-[#F7F7FB] text-[#4B5563] border border-[#E9EAF0] hover:border-[#5B5BD6]'
                      }`}
                    >
                      {localQty > 0 || docType === 'return' || docType === 'credit_note' ? (
                        <>
                          <Plus className="w-3.5 h-3.5" /> Add
                        </>
                      ) : (
                        <>
                          <ArrowLeftRight className="w-3.5 h-3.5" /> Other Shops
                        </>
                      )}
                    </button>
                    {localQty > 0 && otherSummary.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCrossShopItem(item)}
                        className="text-[10px] font-medium text-[#6B7280] hover:text-[#5B5BD6]"
                      >
                        Check Branches
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Active Bill Cart + Rate Override + Schedule H1 + Payment */}
        <div className="xl:col-span-7 space-y-4">
          {/* Customer & Document Type Card */}
          <div className="bg-white border border-[#E9EAF0] rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(['sale', 'return', 'exchange', 'credit_note', 'debit_note'] as SalesDocType[]).map(
                  (dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setDocType(dt)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize transition-colors ${
                        docType === dt
                          ? 'bg-[#1E1E3A] text-white'
                          : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
                      }`}
                    >
                      {dt.replace('_', ' ')}
                    </button>
                  )
                )}
              </div>
              <select
                aria-label="Quick Select Existing Patient"
                value={customerId ?? ''}
                onChange={(e) => {
                  const cust = customers.find((c) => c.id === e.target.value);
                  if (cust) {
                    setCustomerId(cust.id);
                    setCustomerName(cust.name);
                    setCustomerPhone(cust.phone);
                    setPatientAddress(cust.address);
                  } else {
                    setCustomerId(undefined);
                  }
                }}
                className="text-xs border border-[#E9EAF0] rounded-lg px-2.5 py-1.5 bg-[#F7F7FB] text-[#111827]"
              >
                <option value="">-- Walk-in / Saved Patient --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                  Customer / Patient Name
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg focus:outline-none focus:border-[#5B5BD6]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                  Mobile Number (CRM Auto-Save)
                </label>
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomerPhone(val);
                    const key = normalizePhoneKey(val);
                    if (key.length >= 8) {
                      const found = customers.find((c) => normalizePhoneKey(c.phone) === key);
                      if (found) {
                        setCustomerId(found.id);
                        if (!customerName.trim() || customerName === 'Walk-in Customer') {
                          setCustomerName(found.name);
                        }
                        if (!patientAddress.trim() && found.address) {
                          setPatientAddress(found.address);
                        }
                      } else {
                        setCustomerId(undefined);
                      }
                    } else if (customerId) {
                      setCustomerId(undefined);
                    }
                  }}
                  placeholder="10-digit mobile"
                  className="w-full px-3 py-1.5 text-xs tabular-nums border border-[#E9EAF0] rounded-lg focus:outline-none focus:border-[#5B5BD6]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
                  Patient Address / Note
                </label>
                <input
                  type="text"
                  value={patientAddress}
                  onChange={(e) => setPatientAddress(e.target.value)}
                  placeholder="Optional for Rx log"
                  className="w-full px-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg focus:outline-none focus:border-[#5B5BD6]"
                />
              </div>
            </div>
            {(() => {
              const linked = customerId
                ? customers.find((c) => c.id === customerId)
                : normalizePhoneKey(customerPhone).length >= 8
                  ? customers.find((c) => normalizePhoneKey(c.phone) === normalizePhoneKey(customerPhone))
                  : undefined;
              if (linked) {
                return (
                  <div className="mt-2 text-[11px] text-emerald-700 font-medium flex flex-wrap items-center gap-3">
                    <span>CRM Linked: {linked.name}</span>
                    <span>Loyalty Points: {linked.loyalty_points}</span>
                    {linked.outstanding_balance > 0 && (
                      <span className="text-amber-700">
                        Credit Due: {formatINR(linked.outstanding_balance)}
                      </span>
                    )}
                  </div>
                );
              }
              if (normalizePhoneKey(customerPhone).length >= 8) {
                return (
                  <div className="mt-2 text-[11px] text-[#5B5BD6] font-medium">
                    New mobile detected — customer will auto-save to CRM when bill is completed.
                  </div>
                );
              }
              return null;
            })()}
          </div>

          {/* Cart Line Items Table */}
          <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E9EAF0] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111827]">
                Active Bill Lines ({cart.length})
              </h2>
              {cartSummary.hasOverride && (
                <span className="text-[11px] font-semibold text-amber-700">
                  Rate Override Logged in Audit Trail
                </span>
              )}
            </div>

            {cart.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-[#6B7280]">
                Scan a barcode or click <strong>Add</strong> from the catalog to start billing for{' '}
                <strong>{activeShop?.name}</strong>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                      <th className="py-2.5 px-3 font-medium">Medicine &amp; Batch (FEFO)</th>
                      <th className="py-2.5 px-2 font-medium">Unit / Qty</th>
                      <th className="py-2.5 px-2 font-medium text-right">MRP</th>
                      <th className="py-2.5 px-2 font-medium text-right">Sale Rate (Override)</th>
                      <th className="py-2.5 px-3 font-medium text-right">Total</th>
                      <th className="py-2.5 px-2"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EAF0]">
                    {cartSummary.computedLines.map(({ line, isOverridden, lineTotal }) => {
                      const availBatches = getAvailableBatchesForShop(
                        line.item.id,
                        activeShop?.id ?? ''
                      );
                      return (
                        <tr key={line.key} className="align-top">
                          <td className="py-2.5 px-3 min-w-[200px]">
                            <div className="font-semibold text-[#111827]">{line.item.name}</div>
                            <div className="mt-1 flex items-center gap-1.5">
                              <select
                                aria-label="Select Batch"
                                value={line.batch.id}
                                onChange={(e) => {
                                  const nextB = batches.find((b) => b.id === e.target.value);
                                  if (!nextB) return;
                                  setCart((prev) =>
                                    prev.map((c) =>
                                      c.key === line.key
                                        ? { ...c, batch: nextB, finalSaleRate: nextB.sale_rate }
                                        : c
                                    )
                                  );
                                }}
                                className="tabular-nums text-[11px] bg-[#F7F7FB] border border-[#E9EAF0] rounded px-1.5 py-0.5"
                              >
                                {availBatches.map((ab) => (
                                  <option key={ab.batch.id} value={ab.batch.id}>
                                    {ab.batch.batch_no} · Exp {ab.batch.expiry_date ?? '-'} (Avl{' '}
                                    {formatQty(ab.available)})
                                  </option>
                                ))}
                                {!availBatches.some((ab) => ab.batch.id === line.batch.id) && (
                                  <option value={line.batch.id}>
                                    {line.batch.batch_no} · Exp {line.batch.expiry_date ?? '-'}
                                  </option>
                                )}
                              </select>
                            </div>
                          </td>

                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                step={1}
                                value={line.qtyInput}
                                onChange={(e) => {
                                  const val = Math.max(1, Number(e.target.value) || 1);
                                  setCart((prev) =>
                                    prev.map((c) =>
                                      c.key === line.key ? { ...c, qtyInput: val } : c
                                    )
                                  );
                                }}
                                className="w-14 px-2 py-1 text-xs tabular-nums tabular-nums border border-[#E9EAF0] rounded text-right"
                              />
                              {line.item.allow_loose_sale && line.item.units_per_pack > 1 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCart((prev) =>
                                      prev.map((c) =>
                                        c.key === line.key
                                          ? { ...c, soldInLoose: !c.soldInLoose, qtyInput: 1 }
                                          : c
                                      )
                                    )
                                  }
                                  className="px-2 py-1 rounded border border-[#E9EAF0] bg-[#F7F7FB] text-[11px] font-medium hover:border-[#5B5BD6]"
                                  title="Toggle Pack vs Loose Tablets"
                                >
                                  {line.soldInLoose ? line.item.loose_unit : line.item.pack_unit}
                                </button>
                              ) : (
                                <span className="text-[11px] text-[#6B7280]">
                                  {line.item.pack_unit}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-2.5 px-2 text-right tabular-nums tabular-nums text-[#6B7280]">
                            ₹{line.batch.mrp.toFixed(2)}
                          </td>

                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              min={0}
                              step={0.5}
                              value={line.finalSaleRate}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setCart((prev) =>
                                  prev.map((c) =>
                                    c.key === line.key ? { ...c, finalSaleRate: val } : c
                                  )
                                );
                              }}
                              className={`w-20 px-2 py-1 text-xs tabular-nums tabular-nums border rounded text-right ${
                                isOverridden
                                  ? 'border-amber-400 bg-amber-50 text-amber-900 font-semibold'
                                  : 'border-[#E9EAF0]'
                              }`}
                            />
                            {isOverridden && (
                              <input
                                type="text"
                                value={line.overrideReason}
                                onChange={(e) => {
                                  const reason = e.target.value;
                                  setCart((prev) =>
                                    prev.map((c) =>
                                      c.key === line.key ? { ...c, overrideReason: reason } : c
                                    )
                                  );
                                }}
                                placeholder="Override reason..."
                                className="mt-1 w-28 px-1.5 py-0.5 text-[10px] border border-amber-300 rounded block ml-auto"
                              />
                            )}
                          </td>

                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold tabular-nums text-[#111827]">
                            ₹{lineTotal.toFixed(2)}
                          </td>

                          <td className="py-2.5 px-2 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setCart((prev) => prev.filter((c) => c.key !== line.key))
                              }
                              className="p-1 text-[#9CA3AF] hover:text-red-600"
                              aria-label="Remove line"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Schedule H / H1 Compliance Capture Panel */}
          {cartSummary.hasScheduleH && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                <FileWarning className="w-4 h-4 text-amber-700" />
                <span>
                  {cartSummary.hasScheduleH1OrX
                    ? 'Mandatory Schedule H1 / X Narcotic Register Details'
                    : 'Schedule H Prescription Details'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Prescribing Doctor {cartSummary.hasScheduleH1OrX ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    placeholder="Dr. Name"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-[#5B5BD6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Doctor Reg. No.
                  </label>
                  <input
                    type="text"
                    value={doctorRegNo}
                    onChange={(e) => setDoctorRegNo(e.target.value)}
                    placeholder="MMC-2014/..."
                    className="w-full px-3 py-1.5 text-xs tabular-nums bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-[#5B5BD6]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Prescription / Rx No. {cartSummary.hasScheduleH1OrX ? '*' : ''}
                  </label>
                  <input
                    type="text"
                    value={prescriptionNo}
                    onChange={(e) => setPrescriptionNo(e.target.value)}
                    placeholder="RX-..."
                    className="w-full px-3 py-1.5 text-xs tabular-nums bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-[#5B5BD6]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Billing Totals & Payment Bar */}
          <div className="bg-[#1E1E3A] text-white rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-5 items-end">
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-medium text-[#A5A6C8] mb-1.5">Payment Mode</div>
                <div className="flex flex-wrap gap-1.5">
                  {(['cash', 'upi', 'card', 'credit', 'split'] as PaymentMode[]).map((pm) => (
                    <button
                      key={pm}
                      type="button"
                      onClick={() => setPaymentMode(pm)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase transition-colors ${
                        paymentMode === pm
                          ? 'bg-[#5B5BD6] text-white'
                          : 'bg-white/10 text-[#E0E0F5] hover:bg-white/15'
                      }`}
                    >
                      {pm}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMode === 'split' && (
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <label className="block text-[10px] text-[#A5A6C8] mb-1">Cash</label>
                    <input
                      type="number"
                      value={cashPaid}
                      onChange={(e) => setCashPaid(Number(e.target.value) || 0)}
                      className="w-full px-2 py-1 rounded bg-white/10 border border-white/15 tabular-nums text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#A5A6C8] mb-1">UPI</label>
                    <input
                      type="number"
                      value={upiPaid}
                      onChange={(e) => setUpiPaid(Number(e.target.value) || 0)}
                      className="w-full px-2 py-1 rounded bg-white/10 border border-white/15 tabular-nums text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#A5A6C8] mb-1">Card</label>
                    <input
                      type="number"
                      value={cardPaid}
                      onChange={(e) => setCardPaid(Number(e.target.value) || 0)}
                      className="w-full px-2 py-1 rounded bg-white/10 border border-white/15 tabular-nums text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional bill remark..."
                  className="w-full px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#5B5BD6]"
                />
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#A5A6C8]">
                <span>MRP Total / Savings</span>
                <span className="tabular-nums tabular-nums">
                  {formatINR(cartSummary.subtotalMrp)} / -{formatINR(cartSummary.discountTotal)}
                </span>
              </div>
              <div className="flex justify-between text-[#A5A6C8]">
                <span>Taxable + CGST/SGST</span>
                <span className="tabular-nums tabular-nums">
                  {formatINR(cartSummary.taxableTotal)} +{' '}
                  {formatINR(cartSummary.cgstTotal + cartSummary.sgstTotal)}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-2 border-t border-white/15">
                <span className="text-sm font-semibold">Net Payable</span>
                <span className="text-2xl font-bold tabular-nums tabular-nums">
                  {formatINR(cartSummary.grandTotal)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCheckout}
                className="w-full mt-3 py-2.5 px-4 rounded-lg bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                Save Bill &amp; Print 80mm / A4
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Cross-Shop Stock Availability & Instant Transfer Modal */}
      {crossShopItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white border border-[#E9EAF0] rounded-xl shadow-xl max-w-2xl w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E9EAF0] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#111827]">
                  Cross-Branch Stock Availability · {crossShopItem.name}
                </h3>
                <p className="text-xs text-[#6B7280]">
                  Current Counter: {activeShop?.name} ({getItemStockAtLocation(crossShopItem.id, activeShop?.id ?? '')} in stock)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCrossShopItem(null)}
                className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#F7F7FB]"
                aria-label="Close availability dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 max-h-[65vh] overflow-y-auto">
              {getCrossLocationStock(crossShopItem.id).length === 0 ? (
                <div className="py-8 text-center text-xs text-[#6B7280]">
                  Zero stock across Central Godown and all 3 Shops. Raise a Purchase GRN in Godown.
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E9EAF0] text-[#6B7280] text-left">
                      <th className="py-2 font-medium">Location</th>
                      <th className="py-2 font-medium">Batch</th>
                      <th className="py-2 font-medium">Expiry</th>
                      <th className="py-2 font-medium text-right">Available</th>
                      <th className="py-2 font-medium text-right">Transfer to {activeShop?.code}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E9EAF0]">
                    {getCrossLocationStock(crossShopItem.id).map((entry) => {
                      const key = `${entry.location.id}-${entry.batch.id}`;
                      const isCurrent = entry.location.id === activeShop?.id;
                      return (
                        <tr key={key}>
                          <td className="py-2.5 font-semibold text-[#111827]">
                            {entry.location.code} · {entry.location.name}
                          </td>
                          <td className="py-2.5 tabular-nums">{entry.batch.batch_no}</td>
                          <td className="py-2.5 tabular-nums text-[#6B7280]">
                            {entry.batch.expiry_date ?? 'Non-Expiry'}
                          </td>
                          <td className="py-2.5 text-right tabular-nums font-semibold tabular-nums text-emerald-700">
                            {formatQty(entry.qty_available)} {crossShopItem.pack_unit}
                          </td>
                          <td className="py-2.5 text-right">
                            {isCurrent ? (
                              <span className="text-[11px] text-[#6B7280]">Current Shop</span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={1}
                                  max={entry.qty_available}
                                  value={transferQuantities[key] ?? Math.min(2, entry.qty_available)}
                                  onChange={(e) =>
                                    setTransferQuantities((prev) => ({
                                      ...prev,
                                      [key]: Number(e.target.value) || 1,
                                    }))
                                  }
                                  className="w-14 px-2 py-1 border border-[#E9EAF0] rounded text-right tabular-nums text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRequestTransferFromModal(entry)}
                                  className="px-2.5 py-1 rounded-lg bg-[#5B5BD6] text-white text-[11px] font-semibold hover:bg-[#4A4AC4]"
                                >
                                  Request
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <ThermalReceiptModal invoice={completedInvoice} onClose={() => setCompletedInvoice(null)} />
    </div>
  );
};
