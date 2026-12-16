import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, PackagePlus, Search, Sparkles, X } from 'lucide-react';
import type { AdjustmentReason, DrugSchedule, GstRate, StorageCondition } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatINR, formatQty, getExpiryStatus } from '../lib/gst';
import {
  INDIAN_MEDICINE_CATALOG,
  searchIndianMedicineCatalog,
} from '../data/indianMedicineCatalog';

type InventoryTab = 'matrix' | 'batches' | 'ledger';

export const InventoryPage: React.FC<{
  prefillSearch?: { query: string; nonce: number };
}> = ({ prefillSearch }) => {
  const {
    isAdminSession,
    isAllBranchesView,
    activeLocationId,
    locations,
    items,
    batches,
    stock,
    ledger,
    adjustments,
    getItemStockAtLocation,
    getItemById,
    getBatchById,
    getLocationById,
    addItemMaster,
    createStockAdjustment,
    pushToast,
  } = useErp();

  const activeLocation =
    activeLocationId === 'all' ? locations[0] : getLocationById(activeLocationId) ?? locations[0];

  const [tab, setTab] = useState<InventoryTab>('matrix');
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (prefillSearch?.query) {
      setSearch(prefillSearch.query);
    }
  }, [prefillSearch?.nonce, prefillSearch?.query]);

  const [showNewItem, setShowNewItem] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [showAdjustModal, setShowAdjustModal] = useState(false);

  // New Item Form
  const [newItemForm, setNewItemForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    generic_name: '',
    manufacturer: '',
    category: 'Tablets',
    hsn_code: '30049099',
    gst_rate: 12 as GstRate,
    drug_schedule: 'OTC' as DrugSchedule,
    storage_condition: 'Ambient' as StorageCondition,
    pack_unit: 'Strip',
    loose_unit: 'Tablet',
    units_per_pack: 10,
    allow_loose_sale: true,
    is_batch_tracked: true,
    reorder_level_godown: 50,
    reorder_level_shop: 10,
    is_ecommerce_listed: true,
  });

  // Adjustment Form
  const [adjLocationId, setAdjLocationId] = useState(locations[0]?.id ?? '');
  const [adjItemId, setAdjItemId] = useState(items[0]?.id ?? '');
  const [adjBatchId, setAdjBatchId] = useState('');
  const [adjReason, setAdjReason] = useState<AdjustmentReason>('damage');
  const [adjDelta, setAdjDelta] = useState(-1);
  const [adjNotes, setAdjNotes] = useState('');

  const itemBatchesForAdj = useMemo(() => {
    const list = batches.filter((b) => b.item_id === adjItemId);
    return list;
  }, [batches, adjItemId]);

  const effectiveAdjBatchId =
    itemBatchesForAdj.find((b) => b.id === adjBatchId)?.id ?? itemBatchesForAdj[0]?.id ?? '';

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.generic_name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.barcode.toLowerCase().includes(q) ||
        i.hsn_code.includes(q)
    );
  }, [items, search]);

  const batchRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stock
      .filter((s) => s.qty_on_hand > 0 && (isAllBranchesView || s.location_id === activeLocationId))
      .map((s) => {
        const item = getItemById(s.item_id);
        const batch = getBatchById(s.batch_id);
        const loc = getLocationById(s.location_id);
        return { stock: s, item, batch, loc };
      })
      .filter((r) => {
        if (!r.item || !r.batch || !r.loc) return false;
        if (!q) return true;
        return (
          r.item.name.toLowerCase().includes(q) ||
          r.batch.batch_no.toLowerCase().includes(q) ||
          r.loc.code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) =>
        (a.batch?.expiry_date ?? '9999-12-31').localeCompare(b.batch?.expiry_date ?? '9999-12-31')
      );
  }, [stock, search, isAllBranchesView, activeLocationId, getItemById, getBatchById, getLocationById]);

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemForm.name.trim() || !newItemForm.sku.trim()) {
      pushToast('Item Name and SKU are required.', 'error');
      return;
    }
    const created = addItemMaster(newItemForm);
    pushToast(`Added "${created.name}" to unified Item Master.`, 'success');
    setShowNewItem(false);
    setNewItemForm({ ...newItemForm, sku: '', barcode: '', name: '', generic_name: '' });
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveAdjBatchId) {
      pushToast('Select a batch to adjust.', 'error');
      return;
    }
    const res = createStockAdjustment({
      location_id: isAdminSession ? adjLocationId : activeLocationId,
      item_id: adjItemId,
      batch_id: effectiveAdjBatchId,
      reason: adjReason,
      qty_delta: adjDelta,
      notes: adjNotes || `Stock ${adjReason} adjustment`,
    });
    if (!res.ok) {
      pushToast(res.error ?? 'Failed to record adjustment.', 'error');
      return;
    }
    pushToast('Stock adjustment recorded and posted to Stock Ledger.', 'success');
    setShowAdjustModal(false);
    setAdjNotes('');
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'matrix', label: 'Multi-Location Matrix' },
              { id: 'batches', label: 'Batches & Expiry' },
              { id: 'ledger', label: 'Stock Movement Ledger' },
            ] as Array<{ id: InventoryTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[#5B5BD6] text-white'
                  : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search item, SKU, batch..."
              className="pl-8 pr-3 py-1.5 text-xs border border-[#E9EAF0] rounded-lg bg-[#F7F7FB] focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              if (!isAllBranchesView && activeLocationId) {
                setAdjLocationId(activeLocationId);
              }
              setShowAdjustModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E9EAF0] bg-white text-xs font-semibold text-[#111827] hover:bg-[#F7F7FB]"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-[#5B5BD6]" />
            Stock Adjustment
          </button>

          <button
            type="button"
            onClick={() => setShowNewItem(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold hover:bg-[#2A2A52]"
          >
            <PackagePlus className="w-3.5 h-3.5" />
            New Item Master
          </button>
        </div>
      </div>

      {/* Tab 1: Cross-Location Matrix (Admin sees all 4; Branch sees own store + other branches avail) */}
      {tab === 'matrix' && (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Medicine / Salt / HSN</th>
                  <th className="py-3 px-3 font-medium">Schedule &amp; Storage</th>
                  {isAllBranchesView ? (
                    <>
                      {locations.map((loc) => (
                        <th key={loc.id} className="py-3 px-3 font-medium text-right tabular-nums">
                          {loc.code}
                        </th>
                      ))}
                      <th className="py-3 px-4 font-medium text-right">Total</th>
                    </>
                  ) : (
                    <>
                      <th className="py-3 px-3 font-medium text-right">
                        {activeLocation?.code} Stock
                      </th>
                      <th className="py-3 px-4 font-medium text-right">Other Branches</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {filteredItems.map((item) => {
                  const perLoc = locations.map((loc) => ({
                    loc,
                    qty: getItemStockAtLocation(item.id, loc.id),
                  }));
                  const total = perLoc.reduce((acc, x) => acc + x.qty, 0);
                  const ownQty = getItemStockAtLocation(item.id, activeLocation?.id ?? '');
                  const otherBranches = perLoc.filter(
                    (p) => p.loc.id !== activeLocation?.id && p.qty > 0
                  );
                  const ownThreshold =
                    activeLocation?.location_type === 'godown'
                      ? item.reorder_level_godown
                      : item.reorder_level_shop;

                  return (
                    <tr key={item.id} className="hover:bg-[#F7F7FB]/50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#111827]">{item.name}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          {item.generic_name} · <span className="tabular-nums">{item.sku}</span> · HSN{' '}
                          <span className="tabular-nums">{item.hsn_code}</span> ({item.gst_rate}% GST)
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[11px]">
                        <div className="font-semibold text-[#111827]">
                          Sch {item.drug_schedule}
                        </div>
                        <div className="text-[#6B7280]">{item.storage_condition}</div>
                      </td>
                      {isAllBranchesView ? (
                        <>
                          {perLoc.map(({ loc, qty }) => {
                            const reorder =
                              loc.location_type === 'godown'
                                ? item.reorder_level_godown
                                : item.reorder_level_shop;
                            const tone =
                              qty === 0
                                ? 'text-red-600 font-bold'
                                : qty < reorder
                                ? 'text-amber-600 font-semibold'
                                : 'text-[#111827] font-medium';
                            return (
                              <td key={loc.id} className={`py-3 px-3 text-right tabular-nums ${tone}`}>
                                {formatQty(qty)}
                              </td>
                            );
                          })}
                          <td className="py-3 px-4 text-right font-bold tabular-nums text-[#5B5BD6]">
                            {formatQty(total)} {item.pack_unit}
                          </td>
                        </>
                      ) : (
                        <>
                          <td
                            className={`py-3 px-3 text-right tabular-nums font-bold ${
                              ownQty === 0
                                ? 'text-red-600'
                                : ownQty < ownThreshold
                                ? 'text-amber-600'
                                : 'text-[#111827]'
                            }`}
                          >
                            {formatQty(ownQty)} {item.pack_unit}
                          </td>
                          <td className="py-3 px-4 text-right text-[11px] tabular-nums text-[#6B7280]">
                            {otherBranches.length > 0
                              ? otherBranches.map((o) => `${o.loc.code}(${formatQty(o.qty)})`).join(' · ')
                              : 'None'}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Batch & Expiry Ledger */}
      {tab === 'batches' && (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Location</th>
                  <th className="py-3 px-3 font-medium">Medicine</th>
                  <th className="py-3 px-3 font-medium">Batch No</th>
                  <th className="py-3 px-3 font-medium">Expiry</th>
                  <th className="py-3 px-3 font-medium text-right">PTR / MRP</th>
                  <th className="py-3 px-3 font-medium text-right">On Hand</th>
                  <th className="py-3 px-4 font-medium text-right">Shelf Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {batchRows.map(({ stock: s, item, batch, loc }) => {
                  const exp = getExpiryStatus(batch?.expiry_date ?? null);
                  return (
                    <tr key={s.id}>
                      <td className="py-2.5 px-4 tabular-nums font-semibold text-[#111827]">
                        {loc?.code} · <span className="font-sans font-normal text-[#6B7280]">{loc?.name}</span>
                      </td>
                      <td className="py-2.5 px-3 font-medium text-[#111827]">{item?.name}</td>
                      <td className="py-2.5 px-3 tabular-nums">{batch?.batch_no}</td>
                      <td className="py-2.5 px-3 tabular-nums text-[#6B7280]">
                        {batch?.expiry_date ?? 'Non-Expiry'}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums tabular-nums">
                        {formatINR(batch?.purchase_rate ?? 0)} / {formatINR(batch?.mrp ?? 0)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold tabular-nums">
                        {formatQty(s.qty_on_hand)}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          exp.tone === 'danger'
                            ? 'text-red-600'
                            : exp.tone === 'warning'
                            ? 'text-amber-600'
                            : exp.tone === 'safe'
                            ? 'text-emerald-700'
                            : 'text-[#6B7280]'
                        }`}
                      >
                        {exp.label}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Stock Movement Ledger + Adjustments */}
      {tab === 'ledger' && (
        <div className="space-y-5">
          <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E9EAF0] flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#111827]">
                Append-Only Stock Ledger (
                {ledger.filter((e) => isAllBranchesView || e.location_id === activeLocationId).length}{' '}
                entries)
              </h3>
              <span className="text-[11px] text-[#6B7280]">
                Adjustments recorded:{' '}
                {
                  adjustments.filter((a) => isAllBranchesView || a.location_id === activeLocationId)
                    .length
                }
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                    <th className="py-2.5 px-4 font-medium">Timestamp</th>
                    <th className="py-2.5 px-3 font-medium">Branch</th>
                    <th className="py-2.5 px-3 font-medium">Medicine &amp; Batch</th>
                    <th className="py-2.5 px-3 font-medium">Movement</th>
                    <th className="py-2.5 px-3 font-medium">Reference</th>
                    <th className="py-2.5 px-3 font-medium text-right">Delta</th>
                    <th className="py-2.5 px-4 font-medium text-right">Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E9EAF0]">
                  {ledger
                    .filter((e) => isAllBranchesView || e.location_id === activeLocationId)
                    .slice(0, 60)
                    .map((entry) => {
                    const loc = getLocationById(entry.location_id);
                    const item = getItemById(entry.item_id);
                    const batch = getBatchById(entry.batch_id);
                    return (
                      <tr key={entry.id}>
                        <td className="py-2.5 px-4 tabular-nums text-[11px] text-[#6B7280]">
                          {new Date(entry.created_at).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums font-semibold">{loc?.code}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-[#111827]">{item?.name}</div>
                          <div className="text-[10px] tabular-nums text-[#6B7280]">
                            Batch {batch?.batch_no} · {entry.notes}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 capitalize text-[#4B5563]">
                          {entry.movement_type.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-[#5B5BD6]">{entry.reference_no}</td>
                        <td
                          className={`py-2.5 px-3 text-right tabular-nums font-semibold tabular-nums ${
                            entry.qty_delta >= 0 ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {entry.qty_delta >= 0 ? '+' : ''}
                          {formatQty(entry.qty_delta)}
                        </td>
                        <td className="py-2.5 px-4 text-right tabular-nums tabular-nums font-medium">
                          {formatQty(entry.balance_after)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* New Item Master Modal */}
      {showNewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveItem}
            className="bg-white border border-[#E9EAF0] rounded-xl shadow-xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EAF0]">
              <h3 className="text-sm font-semibold text-[#111827]">Add Medicine / Item Master</h3>
              <button
                type="button"
                onClick={() => setShowNewItem(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#F7F7FB] border border-[#E9EAF0] rounded-xl p-3 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5B5BD6]">
                <Sparkles className="w-3.5 h-3.5" />
                Autofill from Indian Medicine Library ({INDIAN_MEDICINE_CATALOG.length}+ common medicines)
              </div>
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search brand or salt (e.g. Pan 40, Telma, Montair, Zerodol)..."
                className="w-full px-3 py-1.5 bg-white border border-[#E9EAF0] rounded-lg focus:outline-none focus:border-[#5B5BD6]"
              />
              {catalogSearch.trim().length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {searchIndianMedicineCatalog(catalogSearch, 6).map((entry) => (
                    <button
                      key={entry.sku}
                      type="button"
                      onClick={() => {
                        setNewItemForm((prev) => ({
                          ...prev,
                          sku: entry.sku,
                          name: entry.name,
                          generic_name: entry.generic_name,
                          manufacturer: entry.manufacturer,
                          category: entry.category,
                          hsn_code: entry.hsn_code,
                          gst_rate: entry.gst_rate,
                          drug_schedule: entry.drug_schedule,
                          storage_condition: entry.storage_condition,
                          pack_unit: entry.pack_unit,
                          loose_unit: entry.loose_unit,
                          units_per_pack: entry.units_per_pack,
                          allow_loose_sale: entry.allow_loose_sale,
                          is_batch_tracked: entry.is_batch_tracked,
                        }));
                        setCatalogSearch('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-[#E9EAF0] hover:border-[#5B5BD6] text-[11px] font-medium text-[#111827]"
                    >
                      {entry.name} <span className="text-[#6B7280]">· {entry.manufacturer}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[#6B7280] mb-1">Medicine Brand Name *</label>
                <input
                  required
                  type="text"
                  value={newItemForm.name}
                  onChange={(e) => setNewItemForm({ ...newItemForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Generic / Salt Composition</label>
                <input
                  type="text"
                  value={newItemForm.generic_name}
                  onChange={(e) => setNewItemForm({ ...newItemForm, generic_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">SKU Code *</label>
                <input
                  required
                  type="text"
                  value={newItemForm.sku}
                  onChange={(e) => setNewItemForm({ ...newItemForm, sku: e.target.value })}
                  placeholder="MED-..."
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Barcode (EAN-13)</label>
                <input
                  type="text"
                  value={newItemForm.barcode}
                  onChange={(e) => setNewItemForm({ ...newItemForm, barcode: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Manufacturer</label>
                <input
                  type="text"
                  value={newItemForm.manufacturer}
                  onChange={(e) => setNewItemForm({ ...newItemForm, manufacturer: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">HSN Code &amp; GST %</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newItemForm.hsn_code}
                    onChange={(e) => setNewItemForm({ ...newItemForm, hsn_code: e.target.value })}
                    className="flex-1 px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                  <select
                    value={newItemForm.gst_rate}
                    onChange={(e) =>
                      setNewItemForm({ ...newItemForm, gst_rate: Number(e.target.value) as GstRate })
                    }
                    className="px-2 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                  >
                    <option value={0}>0%</option>
                    <option value={5}>5%</option>
                    <option value={12}>12%</option>
                    <option value={18}>18%</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Drug Schedule</label>
                <select
                  value={newItemForm.drug_schedule}
                  onChange={(e) =>
                    setNewItemForm({ ...newItemForm, drug_schedule: e.target.value as DrugSchedule })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                >
                  <option value="OTC">OTC (General)</option>
                  <option value="H">Schedule H</option>
                  <option value="H1">Schedule H1</option>
                  <option value="X">Schedule X</option>
                </select>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Storage Condition</label>
                <select
                  value={newItemForm.storage_condition}
                  onChange={(e) =>
                    setNewItemForm({
                      ...newItemForm,
                      storage_condition: e.target.value as StorageCondition,
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                >
                  <option value="Ambient">Ambient</option>
                  <option value="Cool & Dry">Cool &amp; Dry</option>
                  <option value="Cold Chain (2-8°C)">Cold Chain (2-8°C)</option>
                  <option value="Narcotic Vault">Narcotic Vault</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E9EAF0]">
              <button
                type="button"
                onClick={() => setShowNewItem(false)}
                className="px-4 py-2 rounded-lg border border-[#E9EAF0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#5B5BD6] text-white text-xs font-semibold"
              >
                Save to Master
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {showAdjustModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveAdjustment}
            className="bg-white border border-[#E9EAF0] rounded-xl shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EAF0]">
              <h3 className="text-sm font-semibold text-[#111827]">
                Stock Adjustment (Audit Logged)
              </h3>
              <button
                type="button"
                onClick={() => setShowAdjustModal(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[#6B7280] mb-1">Location</label>
                {isAdminSession ? (
                  <select
                    value={adjLocationId}
                    onChange={(e) => setAdjLocationId(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                  >
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.code} · {l.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-[#F7F7FB] font-semibold text-[#111827]">
                    {activeLocation?.code} · {activeLocation?.name}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Medicine</label>
                <select
                  value={adjItemId}
                  onChange={(e) => {
                    setAdjItemId(e.target.value);
                    setAdjBatchId('');
                  }}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                >
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Batch</label>
                <select
                  value={effectiveAdjBatchId}
                  onChange={(e) => setAdjBatchId(e.target.value)}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg bg-white"
                >
                  {itemBatchesForAdj.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batch_no} · Exp {b.expiry_date ?? 'Non-Expiry'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#6B7280] mb-1">Reason</label>
                  <select
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value as AdjustmentReason)}
                    className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-white"
                  >
                    <option value="damage">Damaged / Broken</option>
                    <option value="expiry">Expiry Write-off</option>
                    <option value="return_to_company">Return to Company</option>
                    <option value="physical_count">Physical Count Reconcile</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#6B7280] mb-1">Qty Delta (+ / -)</label>
                  <input
                    type="number"
                    step={1}
                    value={adjDelta}
                    onChange={(e) => setAdjDelta(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Audit Notes</label>
                <input
                  type="text"
                  value={adjNotes}
                  onChange={(e) => setAdjNotes(e.target.value)}
                  placeholder="Reason / physical count memo..."
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E9EAF0]">
              <button
                type="button"
                onClick={() => setShowAdjustModal(false)}
                className="px-4 py-2 rounded-lg border border-[#E9EAF0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#5B5BD6] text-white text-xs font-semibold"
              >
                Post Adjustment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
