import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  Warehouse,
  X,
} from 'lucide-react';
import type { Location } from '../types/erp';
import { useErp } from '../store/erpStore';

type SettingsTab = 'godown' | 'shops' | 'business' | 'migration';

function suggestNextShopCode(locations: Location[]): string {
  const nums = locations
    .filter((l) => l.location_type === 'shop')
    .map((l) => {
      const m = l.code.match(/^S(\d+)$/i);
      return m ? Number(m[1]) : 0;
    });
  const maxNum = nums.length > 0 ? Math.max(...nums) : 3;
  return `S${Math.max(4, maxNum + 1)}`;
}

/* -------------------------------------------------------------------------- */
/* Reusable Sub-Editor: Retail Shop Profile & Operational Settings            */
/* -------------------------------------------------------------------------- */
const ShopSettingsEditor: React.FC<{
  shop: Location;
  sharedGstin: string;
  sharedLegalName: string;
  sharedUpi: string;
  canEditAdminFields: boolean;
  onSave: (updated: Location) => void;
}> = ({ shop, sharedGstin, sharedLegalName, sharedUpi, canEditAdminFields, onSave }) => {
  const [form, setForm] = useState<Location>(shop);

  useEffect(() => {
    setForm(shop);
  }, [shop]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onSave({
      ...form,
      name: form.name.trim(),
      invoice_prefix: (form.invoice_prefix || form.code).trim().toUpperCase(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 text-xs">
      {/* Header Banner */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EEEEFB] text-[#5B5BD6] flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#111827]">{shop.name}</h3>
              <span className="text-[11px] font-semibold text-[#5B5BD6]">
                Code: {shop.code}
              </span>
              <span
                className={`text-[11px] font-semibold ${
                  form.is_active ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                · {form.is_active ? 'Active Store' : 'Paused'}
              </span>
            </div>
            <p className="text-[11px] text-[#6B7280] mt-0.5">
              {sharedLegalName} · Shared GSTIN: <span className="font-semibold text-[#111827] tabular-nums">{sharedGstin}</span> · Bill Series: <span className="font-semibold text-[#111827]">{form.invoice_prefix}/POS</span>
            </p>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          Save Shop Settings
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Shop Profile & Contact */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between pb-2 border-b border-[#E9EAF0]">
            <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider">
              Shop Profile &amp; Contact
            </h4>
            {canEditAdminFields && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-medium text-[#374151]">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                  className="accent-[#5B5BD6]"
                />
                Shop Active
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[#6B7280] mb-1">Shop Display Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Phone Number</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Branch Email</label>
              <input
                type="email"
                value={form.email ?? ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="shop1@yourpharmacy.com"
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Branch Manager</label>
              <input
                type="text"
                value={form.manager_name ?? ''}
                onChange={(e) => setForm({ ...form, manager_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Store Hours</label>
              <input
                type="text"
                value={form.opening_hours ?? ''}
                onChange={(e) => setForm({ ...form, opening_hours: e.target.value })}
                placeholder="08:30 AM – 11:00 PM"
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[#6B7280] mb-1">Street Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[#6B7280] mb-1">State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pincode</label>
                <input
                  type="text"
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Pharmacy Licence, Pharmacist & POS Counter Settings */}
        <div className="space-y-5">
          <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAF0]">
              <ShieldCheck className="w-4 h-4 text-[#5B5BD6]" />
              <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider">
                Drug Licence &amp; Pharmacist Compliance
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[#6B7280] mb-1">
                  Retail Drug Licence (Form 20 / 21)
                </label>
                <input
                  type="text"
                  value={form.drug_license_retail}
                  onChange={(e) => setForm({ ...form, drug_license_retail: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pharmacist In-Charge</label>
                <input
                  type="text"
                  value={form.pharmacist_name ?? ''}
                  onChange={(e) => setForm({ ...form, pharmacist_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pharmacist Reg. No.</label>
                <input
                  type="text"
                  value={form.pharmacist_reg_no ?? ''}
                  onChange={(e) => setForm({ ...form, pharmacist_reg_no: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">FSSAI No. (Nutraceuticals)</label>
                <input
                  type="text"
                  value={form.fssai_no ?? ''}
                  onChange={(e) => setForm({ ...form, fssai_no: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Invoice Prefix</label>
                <input
                  type="text"
                  disabled={!canEditAdminFields}
                  value={form.invoice_prefix}
                  onChange={(e) =>
                    setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })
                  }
                  className={`w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl ${
                    !canEditAdminFields ? 'bg-[#F7F7FB] text-[#6B7280]' : ''
                  }`}
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAF0]">
              <Settings2 className="w-4 h-4 text-[#5B5BD6]" />
              <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider">
                POS Counter &amp; Receipt Preferences
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[#6B7280] mb-1">Default Bill Printer</label>
                <select
                  value={form.default_print_format ?? '80mm'}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      default_print_format: e.target.value as '80mm' | 'a4' | 'ask',
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  <option value="80mm">80mm Thermal Receipt</option>
                  <option value="a4">A4 Laser Tax Invoice</option>
                  <option value="ask">Ask on Every Print</option>
                </select>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Default Payment Mode</label>
                <select
                  value={form.default_payment_mode ?? 'cash'}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      default_payment_mode: e.target.value as 'cash' | 'upi' | 'card',
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI QR</option>
                  <option value="card">Card</option>
                </select>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Max Cashier Discount (%)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={form.max_discount_pct ?? 10}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      max_discount_pct: Math.max(0, Math.min(50, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">
                  Shop UPI ID (Optional Override)
                </label>
                <input
                  type="text"
                  value={form.upi_id_override ?? ''}
                  onChange={(e) => setForm({ ...form, upi_id_override: e.target.value })}
                  placeholder={`Default: ${sharedUpi}`}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer text-[#111827] font-medium">
                  <input
                    type="checkbox"
                    checked={form.allow_rate_override ?? true}
                    onChange={(e) => setForm({ ...form, allow_rate_override: e.target.checked })}
                    className="accent-[#5B5BD6]"
                  />
                  Allow POS Rate Override (Audit Logged)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer text-[#111827] font-medium">
                  <input
                    type="checkbox"
                    checked={form.allow_loose_sale_default ?? true}
                    onChange={(e) =>
                      setForm({ ...form, allow_loose_sale_default: e.target.checked })
                    }
                    className="accent-[#5B5BD6]"
                  />
                  Enable Loose Tablet / Capsule Billing
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[#6B7280] mb-1">Thermal Receipt Footer Greeting</label>
                <input
                  type="text"
                  value={form.receipt_footer_note ?? ''}
                  onChange={(e) => setForm({ ...form, receipt_footer_note: e.target.value })}
                  placeholder="Thank you! Home delivery available."
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};

/* -------------------------------------------------------------------------- */
/* Reusable Sub-Editor: Central Godown Full Settings (Every Small Setting)    */
/* -------------------------------------------------------------------------- */
const GodownFullSettingsEditor: React.FC<{
  godown: Location;
  sharedGstin: string;
  sharedLegalName: string;
  onSave: (updated: Location) => void;
}> = ({ godown, sharedGstin, sharedLegalName, onSave }) => {
  const [form, setForm] = useState<Location>(godown);

  useEffect(() => {
    setForm(godown);
  }, [godown]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onSave({
      ...form,
      name: form.name.trim(),
      invoice_prefix: (form.invoice_prefix || 'GDN').trim().toUpperCase(),
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5 text-xs">
      <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1E1E3A] text-white flex items-center justify-center shrink-0">
            <Warehouse className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-[#111827]">{godown.name}</h3>
              <span className="text-[11px] font-semibold text-[#5B5BD6]">
                Hub Code: {godown.code}
              </span>
            </div>
            <p className="text-[11px] text-[#6B7280] mt-0.5">
              {sharedLegalName} · GSTIN: <span className="font-semibold text-[#111827] tabular-nums">{sharedGstin}</span> · GRN Series: <span className="font-semibold text-[#111827]">{form.invoice_prefix}/GRN</span>
            </p>
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold transition-colors"
        >
          <Save className="w-3.5 h-3.5" />
          Save Godown Settings
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Warehouse Identity & Contact */}
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 space-y-3.5">
          <div className="pb-2 border-b border-[#E9EAF0]">
            <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider">
              Godown Identity, Address &amp; Dispatch Contact
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[#6B7280] mb-1">Central Godown Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">GRN / Challan Prefix</label>
              <input
                type="text"
                value={form.invoice_prefix}
                onChange={(e) =>
                  setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })
                }
                className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Warehouse Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Godown Manager Name</label>
              <input
                type="text"
                value={form.manager_name ?? ''}
                onChange={(e) => setForm({ ...form, manager_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Warehouse Email</label>
              <input
                type="email"
                value={form.email ?? ''}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[#6B7280] mb-1">Receiving &amp; Dispatch Hours</label>
              <input
                type="text"
                value={form.opening_hours ?? ''}
                onChange={(e) => setForm({ ...form, opening_hours: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[#6B7280] mb-1">Warehouse Full Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">City</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[#6B7280] mb-1">State</label>
                <input
                  type="text"
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pincode</label>
                <input
                  type="text"
                  value={form.pincode}
                  onChange={(e) => setForm({ ...form, pincode: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 2: Wholesale Licences, Inventory Thresholds & GRN Rules */}
        <div className="space-y-5">
          <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAF0]">
              <ShieldCheck className="w-4 h-4 text-[#5B5BD6]" />
              <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider">
                Wholesale Drug Licences &amp; Cold-Chain
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[#6B7280] mb-1">
                  Wholesale Drug Licence (Form 20B / 21B)
                </label>
                <input
                  type="text"
                  value={form.drug_license_wholesale}
                  onChange={(e) =>
                    setForm({ ...form, drug_license_wholesale: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Competent Person / Pharmacist</label>
                <input
                  type="text"
                  value={form.pharmacist_name ?? ''}
                  onChange={(e) => setForm({ ...form, pharmacist_name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pharmacist Reg. No.</label>
                <input
                  type="text"
                  value={form.pharmacist_reg_no ?? ''}
                  onChange={(e) => setForm({ ...form, pharmacist_reg_no: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">FSSAI Wholesale Licence</label>
                <input
                  type="text"
                  value={form.fssai_no ?? ''}
                  onChange={(e) => setForm({ ...form, fssai_no: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Cold-Chain Storage Temp</label>
                <input
                  type="text"
                  value={form.cold_chain_temp_range ?? '2°C – 8°C'}
                  onChange={(e) => setForm({ ...form, cold_chain_temp_range: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center gap-2 pb-2 border-b border-[#E9EAF0]">
              <Settings2 className="w-4 h-4 text-[#5B5BD6]" />
              <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider">
                GRN, Stock Thresholds &amp; Dispatch Rules
              </h4>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[#6B7280] mb-1">Near-Expiry Alert (Days)</label>
                <input
                  type="number"
                  min={15}
                  max={365}
                  value={form.near_expiry_days ?? 90}
                  onChange={(e) =>
                    setForm({ ...form, near_expiry_days: Number(e.target.value) || 90 })
                  }
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Default Low-Stock Qty</label>
                <input
                  type="number"
                  min={1}
                  value={form.low_stock_alert_qty ?? 40}
                  onChange={(e) =>
                    setForm({ ...form, low_stock_alert_qty: Number(e.target.value) || 40 })
                  }
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Default Credit (Days)</label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={form.default_credit_days ?? 30}
                  onChange={(e) =>
                    setForm({ ...form, default_credit_days: Number(e.target.value) || 30 })
                  }
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Est. MRP Markup (%)</label>
                <input
                  type="number"
                  min={5}
                  max={100}
                  value={form.default_markup_pct ?? 25}
                  onChange={(e) =>
                    setForm({ ...form, default_markup_pct: Number(e.target.value) || 25 })
                  }
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[#6B7280] mb-1">Dispatch Challan Print Format</label>
                <select
                  value={form.default_print_format ?? 'a4'}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      default_print_format: e.target.value as '80mm' | 'a4' | 'ask',
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  <option value="a4">A4 Laser Challan / GRN</option>
                  <option value="80mm">80mm Thermal Slip</option>
                  <option value="ask">Ask on Print</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#111827] font-medium">
                <input
                  type="checkbox"
                  checked={form.require_batch_expiry_on_grn ?? true}
                  onChange={(e) =>
                    setForm({ ...form, require_batch_expiry_on_grn: e.target.checked })
                  }
                  className="accent-[#5B5BD6]"
                />
                Require Batch &amp; Expiry on Every GRN Line
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer text-[#111827] font-medium">
                <input
                  type="checkbox"
                  checked={form.auto_approve_transfers ?? false}
                  onChange={(e) =>
                    setForm({ ...form, auto_approve_transfers: e.target.checked })
                  }
                  className="accent-[#5B5BD6]"
                />
                Auto-Approve Shop Indents on Request
              </label>
            </div>

            <div>
              <label className="block text-[#6B7280] mb-1">Dispatch &amp; GRN Challan Note</label>
              <input
                type="text"
                value={form.receipt_footer_note ?? ''}
                onChange={(e) => setForm({ ...form, receipt_footer_note: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};

/* -------------------------------------------------------------------------- */
/* Main Role-Aware SettingsPage                                               */
/* -------------------------------------------------------------------------- */
export const SettingsPage: React.FC = () => {
  const {
    session,
    isAdminSession,
    activeLocationId,
    setActiveLocationId,
    settings,
    updateSettings,
    locations,
    updateLocation,
    addLocation,
    resetDemoWorkspace,
    pushToast,
  } = useErp();

  const isGodownUser = session?.assignedLocationCode === 'GDN';
  const isShopUser = !isAdminSession && !isGodownUser;

  const godownLoc = useMemo(
    () => locations.find((l) => l.location_type === 'godown') ?? locations[0],
    [locations]
  );
  const shopLocations = useMemo(
    () => locations.filter((l) => l.location_type === 'shop'),
    [locations]
  );
  const activeShopForBranchUser = useMemo(
    () => shopLocations.find((s) => s.id === activeLocationId) ?? shopLocations[0],
    [shopLocations, activeLocationId]
  );

  const [tab, setTab] = useState<SettingsTab>(() => {
    if (isGodownUser) return 'godown';
    if (activeLocationId !== 'all') {
      const sel = locations.find((l) => l.id === activeLocationId);
      if (sel?.location_type === 'godown') return 'godown';
      if (sel?.location_type === 'shop') return 'shops';
    }
    return 'business';
  });

  const [selectedShopId, setSelectedShopId] = useState<string>(() => {
    const activeShop = shopLocations.find((s) => s.id === activeLocationId);
    return activeShop?.id ?? shopLocations[0]?.id ?? '';
  });

  useEffect(() => {
    const activeShop = shopLocations.find((s) => s.id === activeLocationId);
    if (activeShop) {
      setSelectedShopId(activeShop.id);
    } else if (!shopLocations.some((s) => s.id === selectedShopId) && shopLocations[0]) {
      setSelectedShopId(shopLocations[0].id);
    }
  }, [activeLocationId, shopLocations, selectedShopId]);

  const [bizForm, setBizForm] = useState(settings);
  useEffect(() => {
    setBizForm(settings);
  }, [settings]);

  // Add New Shop Modal State
  const [showAddShop, setShowAddShop] = useState(false);
  const [newShopForm, setNewShopForm] = useState(() => {
    const nextCode = suggestNextShopCode(locations);
    return {
      code: nextCode,
      name: `Shop ${nextCode.replace(/^S/, '')} — `,
      invoice_prefix: nextCode,
      phone: '',
      email: `${nextCode.toLowerCase()}@medistore.in`,
      manager_name: '',
      pharmacist_name: '',
      pharmacist_reg_no: '',
      drug_license_retail: '',
      fssai_no: '',
      address: '',
      city: 'Pune',
      state: settings.state_name || 'Maharashtra',
      pincode: '',
      opening_hours: '08:30 AM – 11:00 PM (All Days)',
      default_print_format: '80mm' as '80mm' | 'a4' | 'ask',
      default_payment_mode: 'cash' as 'cash' | 'upi' | 'card',
      max_discount_pct: 10,
    };
  });

  // Migration CSV preview
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRowCount, setCsvRowCount] = useState(0);

  const openAddShopModal = () => {
    const nextCode = suggestNextShopCode(locations);
    const num = nextCode.replace(/^S/i, '');
    setNewShopForm({
      code: nextCode,
      name: `Shop ${num} — New Branch`,
      invoice_prefix: nextCode,
      phone: '',
      email: `shop${num}@medistore.in`,
      manager_name: '',
      pharmacist_name: '',
      pharmacist_reg_no: '',
      drug_license_retail: '',
      fssai_no: '',
      address: '',
      city: godownLoc?.city || 'Pune',
      state: settings.state_name || 'Maharashtra',
      pincode: '',
      opening_hours: '08:30 AM – 11:00 PM (All Days)',
      default_print_format: '80mm',
      default_payment_mode: 'cash',
      max_discount_pct: 10,
    });
    setShowAddShop(true);
  };

  const handleCreateNewShop = (e: React.FormEvent) => {
    e.preventDefault();
    const res = addLocation({
      code: newShopForm.code,
      name: newShopForm.name,
      location_type: 'shop',
      address: newShopForm.address.trim() || 'Address Pending',
      city: newShopForm.city.trim() || 'Pune',
      state: newShopForm.state.trim() || 'Maharashtra',
      pincode: newShopForm.pincode.trim(),
      phone: newShopForm.phone.trim(),
      email: newShopForm.email.trim(),
      manager_name: newShopForm.manager_name.trim(),
      pharmacist_name: newShopForm.pharmacist_name.trim(),
      pharmacist_reg_no: newShopForm.pharmacist_reg_no.trim(),
      drug_license_retail: newShopForm.drug_license_retail.trim() || 'Applied',
      drug_license_wholesale: '',
      fssai_no: newShopForm.fssai_no.trim(),
      invoice_prefix: newShopForm.invoice_prefix,
      is_pos_enabled: true,
      is_active: true,
      opening_hours: newShopForm.opening_hours.trim(),
      default_print_format: newShopForm.default_print_format,
      default_payment_mode: newShopForm.default_payment_mode,
      max_discount_pct: newShopForm.max_discount_pct,
      allow_rate_override: true,
      allow_loose_sale_default: true,
      upi_id_override: '',
      receipt_footer_note: `Thank you for visiting ${newShopForm.name.trim()}!`,
    });

    if (!res.ok || !res.location) {
      pushToast(res.error ?? 'Could not add new shop.', 'error');
      return;
    }

    setShowAddShop(false);
    setTab('shops');
    setSelectedShopId(res.location.id);
    pushToast(
      `Opened new branch "${res.location.name}" (${res.location.code}). Ready for POS, stock transfers & Supabase login!`,
      'success'
    );
  };

  const handleSaveBusiness = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(bizForm);
    pushToast('Saved Single GSTIN, Tax & UPI settings.', 'success');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      pushToast('Please select a valid image file (PNG, JPG, WebP, or SVG).', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawUrl) return;

      const img = new Image();
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const width = Math.max(1, Math.round((img.width || maxDim) * scale));
        const height = Math.max(1, Math.round((img.height || maxDim) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const pngDataUrl = canvas.toDataURL('image/png');
          const next = { ...bizForm, logo_data_url: pngDataUrl };
          setBizForm(next);
          updateSettings(next);
          pushToast('Pharmacy logo updated across sidebar, login & bills.', 'success');
          return;
        }
        const next = { ...bizForm, logo_data_url: rawUrl };
        setBizForm(next);
        updateSettings(next);
        pushToast('Pharmacy logo updated across sidebar, login & bills.', 'success');
      };
      img.onerror = () => {
        pushToast('Could not read selected image file.', 'error');
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    const next = { ...bizForm, logo_data_url: '' };
    setBizForm(next);
    updateSettings(next);
    pushToast('Removed custom logo. Reverted to default Rx mark.', 'info');
  };

  const handleCsvPreview = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) return;
    setCsvHeaders(lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, '')));
    setCsvRowCount(Math.max(0, lines.length - 1));
    pushToast(`Parsed ${file.name} (${Math.max(0, lines.length - 1)} data rows).`, 'info');
  };

  /* ------------------------------------------------------------------------ */
  /* 1. Individual Shop Login (Shop 1, Shop 2, Shop 3, or any future shop)    */
  /* ------------------------------------------------------------------------ */
  if (isShopUser && activeShopForBranchUser) {
    return (
      <div className="space-y-5">
        <ShopSettingsEditor
          shop={activeShopForBranchUser}
          sharedGstin={settings.gstin}
          sharedLegalName={settings.legal_name}
          sharedUpi={settings.upi_id}
          canEditAdminFields={false}
          onSave={(updated) => {
            updateLocation(updated);
            pushToast(`Updated ${updated.name} profile & POS settings.`, 'success');
          }}
        />
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* 2. Central Godown Login OR Owner / Admin Panel                           */
  /* ------------------------------------------------------------------------ */
  const selectedShop =
    shopLocations.find((s) => s.id === selectedShopId) ?? shopLocations[0];

  const availableTabs: Array<{ id: SettingsTab; label: string; icon: React.FC<{ className?: string }> }> =
    isGodownUser
      ? [
          { id: 'godown', label: 'Godown Full Settings', icon: Warehouse },
          { id: 'business', label: 'Single GSTIN & UPI', icon: Building2 },
          { id: 'shops', label: `All Shops (${shopLocations.length})`, icon: Store },
          { id: 'migration', label: 'Migration', icon: FileText },
        ]
      : [
          { id: 'business', label: 'Single GSTIN & UPI', icon: Building2 },
          { id: 'shops', label: `Shops (${shopLocations.length}) & Add Shop`, icon: Store },
          { id: 'godown', label: 'Central Godown Settings', icon: Warehouse },
          { id: 'migration', label: 'Migration', icon: FileText },
        ];

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {availableTabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  tab === t.id
                    ? 'bg-[#5B5BD6] text-white'
                    : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddShopModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E1E3A] hover:bg-[#2B2B52] text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add New Shop
          </button>
          {isAdminSession && (
            <button
              type="button"
              onClick={() => {
                resetDemoWorkspace();
                pushToast('Reset local workspace to clean initial seed data.', 'info');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E9EAF0] text-xs font-medium text-[#4B5563] hover:text-red-600"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Data
            </button>
          )}
        </div>
      </div>

      {/* Tab: Central Godown Full Settings */}
      {tab === 'godown' && godownLoc && (
        <GodownFullSettingsEditor
          godown={godownLoc}
          sharedGstin={settings.gstin}
          sharedLegalName={settings.legal_name}
          onSave={(updated) => {
            updateLocation(updated);
            pushToast('Saved Central Godown profile & warehouse settings.', 'success');
          }}
        />
      )}

      {/* Tab: Shops Management (Shop 1, Shop 2, Shop 3 + Any Future Shops) */}
      {tab === 'shops' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {shopLocations.map((s) => {
                const isSelected = selectedShop?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSelectedShopId(s.id);
                      if (isAdminSession && activeLocationId !== 'all') {
                        setActiveLocationId(s.id);
                      }
                    }}
                    className={`px-3.5 py-2 rounded-xl border text-left transition-colors ${
                      isSelected
                        ? 'border-[#5B5BD6] bg-[#EEEEFB] text-[#111827]'
                        : 'border-[#E9EAF0] bg-[#F7F7FB] text-[#4B5563] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <span>{s.code}</span>
                      <span>·</span>
                      <span>{s.name.split('—')[0].trim()}</span>
                      {!s.is_active && (
                        <span className="text-[10px] font-semibold text-amber-700">(Paused)</span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#6B7280] mt-0.5 truncate max-w-[180px]">
                      {s.name.includes('—') ? s.name.split('—')[1].trim() : s.city}
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={openAddShopModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#5B5BD6]/30 bg-[#EEEEFB] text-[#5B5BD6] hover:bg-[#5B5BD6] hover:text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Open Future Shop
            </button>
          </div>

          {selectedShop && (
            <ShopSettingsEditor
              shop={selectedShop}
              sharedGstin={settings.gstin}
              sharedLegalName={settings.legal_name}
              sharedUpi={settings.upi_id}
              canEditAdminFields={true}
              onSave={(updated) => {
                updateLocation(updated);
                pushToast(`Updated settings for ${updated.name}.`, 'success');
              }}
            />
          )}
        </div>
      )}

      {/* Tab: Single GSTIN & Business Profile */}
      {tab === 'business' && (
        <form
          onSubmit={handleSaveBusiness}
          className="bg-white border border-[#E9EAF0] rounded-2xl p-6 space-y-5 max-w-3xl text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#111827]">
              Single GSTIN, Brand Logo &amp; Invoice Configuration
            </h3>
          </div>

          {isAdminSession && (
            <div className="p-4 rounded-2xl border border-[#E9EAF0] bg-[#F7F7FB] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl border border-[#E9EAF0] bg-white flex items-center justify-center overflow-hidden shrink-0">
                  {bizForm.logo_data_url ? (
                    <img
                      src={bizForm.logo_data_url}
                      alt="Pharmacy Brand Logo"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <div className="w-full h-full bg-[#1E1E3A] text-white flex flex-col items-center justify-center">
                      <ImageIcon className="w-5 h-5 opacity-90" />
                    </div>
                  )}
                </div>
                <div>
                  <div className="text-xs font-bold text-[#111827]">
                    Pharmacy Brand Logo
                  </div>
                  <p className="text-[11px] text-[#6B7280] mt-0.5 max-w-sm">
                    Appears in the sidebar, login screen, 80mm thermal receipts, and A4 PDF invoices across all branches.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white font-semibold cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  {bizForm.logo_data_url ? 'Change Logo' : 'Upload Logo'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
                {bizForm.logo_data_url && (
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#E9EAF0] bg-white text-[#6B7280] hover:text-red-600 font-medium transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[#6B7280] mb-1">Legal Entity Name</label>
              <input
                type="text"
                value={bizForm.legal_name}
                onChange={(e) => setBizForm({ ...bizForm, legal_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Trade / Display Name</label>
              <input
                type="text"
                value={bizForm.trade_name}
                onChange={(e) => setBizForm({ ...bizForm, trade_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">
                Single GSTIN (Shared Across All Branches)
              </label>
              <input
                type="text"
                value={bizForm.gstin}
                onChange={(e) => setBizForm({ ...bizForm, gstin: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">PAN Number</label>
              <input
                type="text"
                value={bizForm.pan}
                onChange={(e) => setBizForm({ ...bizForm, pan: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">State Name</label>
              <input
                type="text"
                value={bizForm.state_name}
                onChange={(e) => setBizForm({ ...bizForm, state_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Fiscal Year Series</label>
              <input
                type="text"
                value={bizForm.fiscal_year}
                onChange={(e) => setBizForm({ ...bizForm, fiscal_year: e.target.value })}
                className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">Primary UPI ID (For Bill QR)</label>
              <input
                type="text"
                value={bizForm.upi_id}
                onChange={(e) => setBizForm({ ...bizForm, upi_id: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-[#6B7280] mb-1">UPI Payee Name</label>
              <input
                type="text"
                value={bizForm.upi_payee_name}
                onChange={(e) => setBizForm({ ...bizForm, upi_payee_name: e.target.value })}
                className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-[#6B7280] mb-1">Invoice Terms &amp; Return Policy</label>
            <textarea
              rows={2}
              value={bizForm.default_terms}
              onChange={(e) => setBizForm({ ...bizForm, default_terms: e.target.value })}
              className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold"
          >
            <Save className="w-3.5 h-3.5" />
            Save GSTIN &amp; Print Settings
          </button>
        </form>
      )}

      {/* Tab: Migration */}
      {tab === 'migration' && (
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-6 space-y-4 max-w-3xl text-xs">
          <div>
            <h3 className="text-sm font-bold text-[#111827]">
              Migration (Opening Stock, Items &amp; Suppliers)
            </h3>
            <p className="text-[#6B7280] mt-1">
              Upload any exported CSV file from your previous billing software to inspect columns before importing opening stock, batches, and suppliers into Central Godown and your Shops.
            </p>
          </div>

          <label className="flex items-center justify-center gap-2 border border-dashed border-[#5B5BD6]/50 bg-[#EEEEFB]/40 rounded-xl py-8 px-4 cursor-pointer hover:bg-[#EEEEFB]/70 transition-colors">
            <Upload className="w-4 h-4 text-[#5B5BD6]" />
            <span className="font-semibold text-[#5B5BD6]">
              Select Export CSV to Inspect Columns
            </span>
            <input type="file" accept=".csv" onChange={handleCsvPreview} className="hidden" />
          </label>

          {csvHeaders.length > 0 && (
            <div className="p-4 rounded-xl bg-[#F7F7FB] border border-[#E9EAF0] space-y-2">
              <div className="font-semibold text-[#111827]">
                Detected {csvHeaders.length} columns across {csvRowCount} rows:
              </div>
              <div className="text-[11px] text-[#4B5563]">
                {csvHeaders.join(' · ')}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Open Future Shop (e.g., Shop 4, Shop 5) */}
      {showAddShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateNewShop}
            className="bg-white border border-[#E9EAF0] rounded-2xl shadow-xl max-w-2xl w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EAF0]">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  Open New Retail Shop Branch
                </h3>
                <p className="text-[11px] text-[#6B7280]">
                  Adds a new shop under {settings.trade_name} ({settings.gstin}) with its own POS billing counter, stock ledger &amp; transfers
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddShop(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium text-[#374151] mb-1">Shop Code *</label>
                <input
                  type="text"
                  required
                  value={newShopForm.code}
                  onChange={(e) =>
                    setNewShopForm({
                      ...newShopForm,
                      code: e.target.value.toUpperCase(),
                      invoice_prefix: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="S4"
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl font-semibold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-[#374151] mb-1">
                  Shop Name &amp; Area *
                </label>
                <input
                  type="text"
                  required
                  value={newShopForm.name}
                  onChange={(e) => setNewShopForm({ ...newShopForm, name: e.target.value })}
                  placeholder="Shop 4 — Baner High Street"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">Invoice Prefix</label>
                <input
                  type="text"
                  value={newShopForm.invoice_prefix}
                  onChange={(e) =>
                    setNewShopForm({
                      ...newShopForm,
                      invoice_prefix: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Phone</label>
                <input
                  type="text"
                  value={newShopForm.phone}
                  onChange={(e) => setNewShopForm({ ...newShopForm, phone: e.target.value })}
                  placeholder="+91 98201 11004"
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Branch Login Email</label>
                <input
                  type="email"
                  value={newShopForm.email}
                  onChange={(e) => setNewShopForm({ ...newShopForm, email: e.target.value })}
                  placeholder="shop4@medistore.in"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">Branch Manager</label>
                <input
                  type="text"
                  value={newShopForm.manager_name}
                  onChange={(e) =>
                    setNewShopForm({ ...newShopForm, manager_name: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pharmacist Name</label>
                <input
                  type="text"
                  value={newShopForm.pharmacist_name}
                  onChange={(e) =>
                    setNewShopForm({ ...newShopForm, pharmacist_name: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pharmacist Reg. No.</label>
                <input
                  type="text"
                  value={newShopForm.pharmacist_reg_no}
                  onChange={(e) =>
                    setNewShopForm({ ...newShopForm, pharmacist_reg_no: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[#6B7280] mb-1">
                  Retail Drug Licence (Form 20 / 21)
                </label>
                <input
                  type="text"
                  value={newShopForm.drug_license_retail}
                  onChange={(e) =>
                    setNewShopForm({ ...newShopForm, drug_license_retail: e.target.value })
                  }
                  placeholder="MH-PZ4-20-XXXXX / 21-XXXXX"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Default Printer</label>
                <select
                  value={newShopForm.default_print_format}
                  onChange={(e) =>
                    setNewShopForm({
                      ...newShopForm,
                      default_print_format: e.target.value as '80mm' | 'a4' | 'ask',
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  <option value="80mm">80mm Thermal</option>
                  <option value="a4">A4 Laser</option>
                  <option value="ask">Ask</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[#6B7280] mb-1">Full Shop Address</label>
                <input
                  type="text"
                  value={newShopForm.address}
                  onChange={(e) => setNewShopForm({ ...newShopForm, address: e.target.value })}
                  placeholder="Shop 2, Baner Road, Near Jupiter Hospital"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">City</label>
                <input
                  type="text"
                  value={newShopForm.city}
                  onChange={(e) => setNewShopForm({ ...newShopForm, city: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">State</label>
                <input
                  type="text"
                  value={newShopForm.state}
                  onChange={(e) => setNewShopForm({ ...newShopForm, state: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Pincode</label>
                <input
                  type="text"
                  value={newShopForm.pincode}
                  onChange={(e) => setNewShopForm({ ...newShopForm, pincode: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>
            </div>

            <div className="bg-[#F7F7FB] border border-[#E9EAF0] rounded-xl px-3.5 py-2.5 text-[11px] text-[#4B5563]">
              Tip: When you add a Supabase Auth user with an email matching{' '}
              <span className="font-semibold text-[#111827]">{newShopForm.email || `shop${newShopForm.code.replace(/^S/i, '')}@...`}</span>,
              they will log straight into this new shop workspace automatically.
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E9EAF0]">
              <button
                type="button"
                onClick={() => setShowAddShop(false)}
                className="px-4 py-2 rounded-xl border border-[#E9EAF0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Open New Shop ({newShopForm.code})
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
