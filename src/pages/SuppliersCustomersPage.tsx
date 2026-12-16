import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useErp } from '../store/erpStore';
import { formatINR } from '../lib/gst';

export const SuppliersCustomersPage: React.FC = () => {
  const { suppliers, customers, addSupplier, addCustomer, pushToast } = useErp();

  const [tab, setTab] = useState<'suppliers' | 'customers'>('suppliers');
  const [showAdd, setShowAdd] = useState(false);

  const [supForm, setSupForm] = useState({
    name: '',
    gstin: '',
    drug_license_no: '',
    phone: '',
    email: '',
    address: '',
    state: 'Maharashtra',
    credit_days: 30,
    opening_balance: 0,
  });

  const [custForm, setCustForm] = useState({
    name: '',
    phone: '',
    email: '',
    gstin: '',
    address: '',
    pincode: '',
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === 'suppliers') {
      if (!supForm.name.trim()) return;
      const created = addSupplier(supForm);
      pushToast(`Added supplier "${created.name}".`, 'success');
      setSupForm({
        name: '',
        gstin: '',
        drug_license_no: '',
        phone: '',
        email: '',
        address: '',
        state: 'Maharashtra',
        credit_days: 30,
        opening_balance: 0,
      });
    } else {
      if (!custForm.name.trim() || !custForm.phone.trim()) return;
      const created = addCustomer(custForm);
      pushToast(`Added patient/customer "${created.name}".`, 'success');
      setCustForm({ name: '', phone: '', email: '', gstin: '', address: '', pincode: '' });
    }
    setShowAdd(false);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E9EAF0] rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'suppliers' ? 'bg-[#5B5BD6] text-white' : 'bg-[#F7F7FB] text-[#4B5563]'
            }`}
          >
            Pharma Suppliers ({suppliers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('customers')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'customers' ? 'bg-[#5B5BD6] text-white' : 'bg-[#F7F7FB] text-[#4B5563]'
            }`}
          >
            Patients &amp; Credit Accounts ({customers.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1E1E3A] text-white text-xs font-semibold"
        >
          <Plus className="w-3.5 h-3.5" />
          {tab === 'suppliers' ? 'Add Supplier' : 'Add Patient'}
        </button>
      </div>

      {tab === 'suppliers' ? (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Supplier / Stockist</th>
                  <th className="py-3 px-3 font-medium">GSTIN &amp; DL No</th>
                  <th className="py-3 px-3 font-medium">Contact</th>
                  <th className="py-3 px-3 font-medium text-right">Credit Days</th>
                  <th className="py-3 px-4 font-medium text-right">Opening Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#111827]">{s.name}</div>
                      <div className="text-[11px] text-[#6B7280]">{s.address}</div>
                    </td>
                    <td className="py-3 px-3 tabular-nums text-[11px]">
                      <div>{s.gstin}</div>
                      <div className="text-[#6B7280]">DL: {s.drug_license_no}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="tabular-nums">{s.phone}</div>
                      <div className="text-[11px] text-[#6B7280]">{s.email}</div>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">{s.credit_days}d</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold tabular-nums">
                      {formatINR(s.opening_balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E9EAF0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
                  <th className="py-3 px-4 font-medium">Patient / Clinic Name</th>
                  <th className="py-3 px-3 font-medium">Phone &amp; Address</th>
                  <th className="py-3 px-3 font-medium">GSTIN (B2B)</th>
                  <th className="py-3 px-3 font-medium text-right">Loyalty Pts</th>
                  <th className="py-3 px-4 font-medium text-right">Credit Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9EAF0]">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-4 font-semibold text-[#111827]">{c.name}</td>
                    <td className="py-3 px-3">
                      <div className="tabular-nums">{c.phone}</div>
                      <div className="text-[11px] text-[#6B7280]">
                        {c.address} {c.pincode}
                      </div>
                    </td>
                    <td className="py-3 px-3 tabular-nums text-[#6B7280]">{c.gstin || 'B2C Retail'}</td>
                    <td className="py-3 px-3 text-right tabular-nums tabular-nums">
                      {c.loyalty_points}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold tabular-nums">
                      {formatINR(c.outstanding_balance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-[#E9EAF0] rounded-xl shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EAF0]">
              <h3 className="text-sm font-semibold text-[#111827]">
                {tab === 'suppliers' ? 'Add Pharma Supplier' : 'Add Patient / Customer'}
              </h3>
              <button type="button" onClick={() => setShowAdd(false)}>
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>

            {tab === 'suppliers' ? (
              <div className="space-y-3 text-xs">
                <input
                  required
                  placeholder="Supplier Company Name *"
                  value={supForm.name}
                  onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder="GSTIN"
                    value={supForm.gstin}
                    onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value })}
                    className="px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                  <input
                    placeholder="Drug Licence No"
                    value={supForm.drug_license_no}
                    onChange={(e) => setSupForm({ ...supForm, drug_license_no: e.target.value })}
                    className="px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder="Phone"
                    value={supForm.phone}
                    onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                    className="px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                  <input
                    type="number"
                    placeholder="Credit Days"
                    value={supForm.credit_days}
                    onChange={(e) =>
                      setSupForm({ ...supForm, credit_days: Number(e.target.value) || 30 })
                    }
                    className="px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                  />
                </div>
                <input
                  placeholder="Address"
                  value={supForm.address}
                  onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <input
                  required
                  placeholder="Patient / Clinic Name *"
                  value={custForm.name}
                  onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
                <input
                  required
                  placeholder="Mobile Number *"
                  value={custForm.phone}
                  onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                />
                <input
                  placeholder="Address"
                  value={custForm.address}
                  onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-lg"
                />
                <input
                  placeholder="B2B GSTIN (Optional)"
                  value={custForm.gstin}
                  onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-lg"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E9EAF0]">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-3 py-1.5 rounded-lg border border-[#E9EAF0] text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#5B5BD6] text-white text-xs font-semibold"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
