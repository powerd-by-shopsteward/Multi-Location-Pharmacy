import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Plus, Send, Truck } from 'lucide-react';
import type { TransferStatus, TransferType } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatQty } from '../lib/gst';

export const TransfersPage: React.FC = () => {
  const {
    isAdminSession,
    isAllBranchesView,
    activeLocationId,
    locations,
    items,
    batches,
    stock,
    transfers,
    getLocationById,
    getItemById,
    getBatchById,
    createTransferRequest,
    transitionTransfer,
    pushToast,
  } = useErp();

  const [statusFilter, setStatusFilter] = useState<'all' | TransferStatus>('all');
  const [transferType, setTransferType] = useState<TransferType>('godown_to_shop');
  const [fromLocId, setFromLocId] = useState(
    locations.find((l) => l.location_type === 'godown')?.id ?? locations[0]?.id ?? ''
  );
  const [toLocId, setToLocId] = useState(
    locations.find((l) => l.code === 'S1')?.id ?? locations[1]?.id ?? ''
  );
  const [notes, setNotes] = useState('');
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [reqQty, setReqQty] = useState(10);
  const [draftLines, setDraftLines] = useState<
    Array<{ item_id: string; batch_id: string; requested_qty: number }>
  >([]);

  const sourceAvailableBatches = useMemo(() => {
    return stock
      .filter((s) => s.location_id === fromLocId && s.qty_available > 0)
      .map((s) => {
        const item = getItemById(s.item_id);
        const batch = getBatchById(s.batch_id);
        return item && batch ? { stock: s, item, batch } : null;
      })
      .filter(
        (x): x is { stock: (typeof stock)[number]; item: NonNullable<ReturnType<typeof getItemById>>; batch: NonNullable<ReturnType<typeof getBatchById>> } =>
          x !== null
      );
  }, [stock, fromLocId, getItemById, getBatchById]);

  const effectiveBatchId =
    sourceAvailableBatches.find((b) => b.batch.id === selectedBatchId)?.batch.id ??
    sourceAvailableBatches[0]?.batch.id ??
    '';

  const handleAddTransferLine = () => {
    const found = sourceAvailableBatches.find((b) => b.batch.id === effectiveBatchId);
    if (!found) {
      pushToast('No available stock batch selected at source location.', 'error');
      return;
    }
    const qty = Math.min(found.stock.qty_available, Math.max(1, reqQty));
    setDraftLines((prev) => {
      if (prev.some((p) => p.batch_id === found.batch.id)) {
        return prev.map((p) =>
          p.batch_id === found.batch.id ? { ...p, requested_qty: qty } : p
        );
      }
      return [...prev, { item_id: found.item.id, batch_id: found.batch.id, requested_qty: qty }];
    });
  };

  const handleSubmitTransfer = () => {
    const res = createTransferRequest({
      transfer_type: transferType,
      from_location_id: fromLocId,
      to_location_id: toLocId,
      notes,
      items: draftLines,
    });
    if (!res.ok || !res.transfer) {
      pushToast(res.error ?? 'Failed to create transfer.', 'error');
      return;
    }
    pushToast(`Created transfer ${res.transfer.transfer_no}.`, 'success');
    setDraftLines([]);
    setNotes('');
  };

  const handleTransition = (id: string, next: TransferStatus) => {
    const res = transitionTransfer({ transfer_id: id, next_status: next });
    if (!res.ok) {
      pushToast(res.error ?? 'Unable to update transfer status.', 'error');
      return;
    }
    pushToast(`Transfer updated to "${next}".`, 'success');
  };

  const filteredTransfers = transfers.filter((t) => {
    const matchesStatus = statusFilter === 'all' ? true : t.status === statusFilter;
    const matchesBranch =
      isAllBranchesView || t.from_location_id === activeLocationId || t.to_location_id === activeLocationId;
    return matchesStatus && matchesBranch;
  });

  return (
    <div className="space-y-6">
      {/* Create Godown->Shop or Shop->Shop Transfer */}
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E9EAF0]">
          <div>
            <h2 className="text-sm font-semibold text-[#111827]">
              Create Godown Distribution or Shop-to-Shop Transfer
            </h2>
            <p className="text-xs text-[#6B7280]">
              Workflow: Requested → Approved → Dispatched (deducts source) → Received (credits destination)
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTransferType('godown_to_shop');
                const gdn = locations.find((l) => l.location_type === 'godown');
                if (gdn) setFromLocId(gdn.id);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                transferType === 'godown_to_shop'
                  ? 'bg-[#5B5BD6] text-white'
                  : 'bg-[#F7F7FB] text-[#4B5563]'
              }`}
            >
              Godown → Shop
            </button>
            <button
              type="button"
              onClick={() => {
                setTransferType('shop_to_shop');
                const s2 = locations.find((l) => l.code === 'S2');
                if (s2) setFromLocId(s2.id);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                transferType === 'shop_to_shop'
                  ? 'bg-[#5B5BD6] text-white'
                  : 'bg-[#F7F7FB] text-[#4B5563]'
              }`}
            >
              Shop ↔ Shop
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-[#6B7280] mb-1">From Branch</label>
            <select
              value={fromLocId}
              onChange={(e) => {
                setFromLocId(e.target.value);
                setDraftLines([]);
              }}
              className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-white"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code} · {l.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[#6B7280] mb-1">To Branch</label>
            <select
              value={toLocId}
              onChange={(e) => setToLocId(e.target.value)}
              className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg bg-white"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.code} · {l.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-[#6B7280] mb-1">Transfer Reason / Dispatch Note</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Weekend replenishment / urgent counter request..."
              className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
            />
          </div>
        </div>

        {/* Batch Picker */}
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="flex-1 min-w-[260px]">
            <label className="block text-[11px] font-medium text-[#6B7280] mb-1">
              Available Source Batches at {getLocationById(fromLocId)?.code}
            </label>
            <select
              value={effectiveBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E9EAF0] rounded-lg bg-white"
            >
              {sourceAvailableBatches.map(({ stock: s, item, batch }) => (
                <option key={batch.id} value={batch.id}>
                  {item.name} · Batch {batch.batch_no} · Exp {batch.expiry_date ?? 'N/A'} (Avl{' '}
                  {formatQty(s.qty_available)})
                </option>
              ))}
            </select>
          </div>
          <div className="w-24">
            <label className="block text-[11px] font-medium text-[#6B7280] mb-1">Qty</label>
            <input
              type="number"
              min={1}
              value={reqQty}
              onChange={(e) => setReqQty(Number(e.target.value) || 1)}
              className="w-full px-3 py-2 text-xs tabular-nums border border-[#E9EAF0] rounded-lg"
            />
          </div>
          <button
            type="button"
            onClick={handleAddTransferLine}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" /> Add Batch
          </button>
        </div>

        {draftLines.length > 0 && (
          <div className="border border-[#E9EAF0] rounded-lg p-3 bg-[#F7F7FB] flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 text-xs">
              {draftLines.map((dl) => {
                const it = items.find((i) => i.id === dl.item_id);
                const bt = batches.find((b) => b.id === dl.batch_id);
                return (
                  <div key={dl.batch_id} className="font-medium text-[#111827]">
                    {it?.name} <span className="tabular-nums text-[#6B7280]">({bt?.batch_no})</span> ×{' '}
                    <span className="tabular-nums font-bold">{dl.requested_qty}</span>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={handleSubmitTransfer}
              className="px-4 py-2 rounded-lg bg-[#5B5BD6] text-white text-xs font-semibold hover:bg-[#4A4AC4]"
            >
              Submit Transfer Request
            </button>
          </div>
        )}
      </div>

      {/* Active & Historical Transfers */}
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#111827]">Inter-Branch Transfer Queue</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'requested', 'approved', 'dispatched', 'received'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize ${
                  statusFilter === st
                    ? 'bg-[#1E1E3A] text-white'
                    : 'bg-[#F7F7FB] text-[#4B5563]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-[#E9EAF0]">
          {filteredTransfers.map((trf) => {
            const fromLoc = getLocationById(trf.from_location_id);
            const toLoc = getLocationById(trf.to_location_id);
            return (
              <div key={trf.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="tabular-nums font-bold text-[#111827]">{trf.transfer_no}</span>
                    <span className="text-[#9CA3AF]">·</span>
                    <span className="font-semibold text-[#5B5BD6]">
                      {trf.transfer_type === 'godown_to_shop' ? 'Godown Distribution' : 'Shop-to-Shop'}
                    </span>
                    <span className="text-[#9CA3AF]">·</span>
                    <span
                      className={`font-semibold uppercase text-[11px] ${
                        trf.status === 'received'
                          ? 'text-emerald-700'
                          : trf.status === 'dispatched'
                          ? 'text-amber-700'
                          : 'text-[#5B5BD6]'
                      }`}
                    >
                      {trf.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-medium text-[#111827]">
                    <span>{fromLoc?.name}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#6B7280]" />
                    <span>{toLoc?.name}</span>
                  </div>

                  <div className="text-[11px] text-[#6B7280]">
                    {trf.items.map((line) => {
                      const it = getItemById(line.item_id);
                      const bt = getBatchById(line.batch_id);
                      return (
                        <span key={line.id} className="mr-3 tabular-nums">
                          {it?.name} ({bt?.batch_no}) × Req {line.requested_qty}
                          {line.dispatched_qty > 0 ? ` / Disp ${line.dispatched_qty}` : ''}
                          {line.received_qty > 0 ? ` / Rec ${line.received_qty}` : ''}
                        </span>
                      );
                    })}
                  </div>
                  {trf.notes && <div className="text-[11px] text-[#6B7280]">Note: {trf.notes}</div>}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {trf.status === 'requested' && (isAdminSession || trf.from_location_id === activeLocationId) && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleTransition(trf.id, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EEEEFB] text-[#5B5BD6] text-xs font-semibold hover:bg-[#5B5BD6] hover:text-white"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTransition(trf.id, 'dispatched')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold"
                      >
                        <Send className="w-3.5 h-3.5" /> Dispatch Now
                      </button>
                    </>
                  )}
                  {trf.status === 'approved' && (isAdminSession || trf.from_location_id === activeLocationId) && (
                    <button
                      type="button"
                      onClick={() => handleTransition(trf.id, 'dispatched')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold"
                    >
                      <Truck className="w-3.5 h-3.5" /> Dispatch Stock
                    </button>
                  )}
                  {trf.status === 'dispatched' && (isAdminSession || trf.to_location_id === activeLocationId) && (
                    <button
                      type="button"
                      onClick={() => handleTransition(trf.id, 'received')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                    >
                      <Check className="w-3.5 h-3.5" /> Receive at {toLoc?.code}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
