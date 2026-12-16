import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { BranchExpense, ExpenseCategory } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatINR, round2 } from '../lib/gst';

const CATEGORY_META: Record<ExpenseCategory, { label: string; short: string; tone: string }> = {
  salary: { label: 'Staff Salary & Wages', short: 'Salary', tone: 'text-[#5B5BD6] bg-[#EEEEFB]' },
  rent: { label: 'Shop / Godown Rent', short: 'Rent', tone: 'text-indigo-700 bg-indigo-50' },
  electricity_water: {
    label: 'Electricity & Water Bills',
    short: 'Power & Water',
    tone: 'text-amber-700 bg-amber-50',
  },
  internet_software: {
    label: 'Internet, Phone & Software',
    short: 'Internet & IT',
    tone: 'text-sky-700 bg-sky-50',
  },
  maintenance: {
    label: 'Repairs, AC & Cold-Chain Service',
    short: 'Maintenance',
    tone: 'text-orange-700 bg-orange-50',
  },
  transport_delivery: {
    label: 'Transport, Fuel & Dispatch',
    short: 'Transport',
    tone: 'text-emerald-700 bg-emerald-50',
  },
  packaging_supplies: {
    label: 'Carry Bags, Thermal Rolls & Stationery',
    short: 'Supplies',
    tone: 'text-teal-700 bg-teal-50',
  },
  other: { label: 'Miscellaneous Expense', short: 'Other', tone: 'text-[#4B5563] bg-[#F7F7FB]' },
};

const PAYMENT_MODE_LABELS: Record<BranchExpense['payment_mode'], string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank_transfer: 'Bank / NEFT',
};

export const ExpensesPage: React.FC<{
  prefillSearch?: { query: string; nonce: number };
}> = ({ prefillSearch }) => {
  const {
    locations,
    activeLocationId,
    expenses,
    addExpense,
    updateExpense,
    deleteExpense,
    getLocationById,
    pushToast,
  } = useErp();

  const [branchFilter, setBranchFilter] = useState<string>(
    activeLocationId === 'all' ? 'all' : activeLocationId
  );
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setBranchFilter(activeLocationId === 'all' ? 'all' : activeLocationId);
  }, [activeLocationId]);

  useEffect(() => {
    if (prefillSearch?.query) {
      setSearchQuery(prefillSearch.query);
    }
  }, [prefillSearch?.nonce, prefillSearch?.query]);

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<BranchExpense | null>(null);
  const [form, setForm] = useState({
    location_id: locations[0]?.id ?? 'loc-gdn',
    category: 'salary' as ExpenseCategory,
    title: '',
    vendor_or_staff: '',
    expense_date: new Date().toISOString().slice(0, 10),
    amount: 0,
    payment_mode: 'bank_transfer' as BranchExpense['payment_mode'],
    payment_status: 'paid' as BranchExpense['payment_status'],
    reference_no: '',
    notes: '',
  });

  const openAddModal = () => {
    setEditingExpense(null);
    setForm({
      location_id:
        branchFilter !== 'all' ? branchFilter : locations[1]?.id ?? locations[0]?.id ?? 'loc-gdn',
      category: 'salary',
      title: '',
      vendor_or_staff: '',
      expense_date: new Date().toISOString().slice(0, 10),
      amount: 0,
      payment_mode: 'bank_transfer',
      payment_status: 'paid',
      reference_no: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEditModal = (exp: BranchExpense) => {
    setEditingExpense(exp);
    setForm({
      location_id: exp.location_id,
      category: exp.category,
      title: exp.title,
      vendor_or_staff: exp.vendor_or_staff,
      expense_date: exp.expense_date,
      amount: exp.amount,
      payment_mode: exp.payment_mode,
      payment_status: exp.payment_status,
      reference_no: exp.reference_no,
      notes: exp.notes,
    });
    setModalOpen(true);
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      pushToast('Enter an expense title or description.', 'error');
      return;
    }
    if (form.amount <= 0) {
      pushToast('Expense amount must be greater than ₹0.', 'error');
      return;
    }

    if (editingExpense) {
      updateExpense({
        ...editingExpense,
        ...form,
        title: form.title.trim(),
        vendor_or_staff: form.vendor_or_staff.trim(),
        reference_no: form.reference_no.trim(),
        notes: form.notes.trim(),
        amount: round2(form.amount),
      });
      pushToast(`Updated ${editingExpense.expense_no}.`, 'success');
    } else {
      const created = addExpense({
        ...form,
        title: form.title.trim(),
        vendor_or_staff: form.vendor_or_staff.trim(),
        reference_no: form.reference_no.trim(),
        notes: form.notes.trim(),
        amount: round2(form.amount),
      });
      pushToast(`Recorded expense ${created.expense_no} (${formatINR(created.amount)}).`, 'success');
    }
    setModalOpen(false);
  };

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses
      .filter((exp) => {
        if (branchFilter !== 'all' && exp.location_id !== branchFilter) return false;
        if (categoryFilter !== 'all' && exp.category !== categoryFilter) return false;
        if (statusFilter !== 'all' && exp.payment_status !== statusFilter) return false;
        if (q) {
          const hay = `${exp.expense_no} ${exp.title} ${exp.vendor_or_staff} ${exp.reference_no} ${exp.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
  }, [expenses, branchFilter, categoryFilter, statusFilter, searchQuery]);

  const summary = useMemo(() => {
    let total = 0;
    let paid = 0;
    let pending = 0;
    let salaries = 0;
    let rentAndBills = 0;

    for (const exp of filteredExpenses) {
      total += exp.amount;
      if (exp.payment_status === 'paid') paid += exp.amount;
      else pending += exp.amount;

      if (exp.category === 'salary') salaries += exp.amount;
      if (
        exp.category === 'rent' ||
        exp.category === 'electricity_water' ||
        exp.category === 'internet_software'
      ) {
        rentAndBills += exp.amount;
      }
    }

    return {
      total: round2(total),
      paid: round2(paid),
      pending: round2(pending),
      salaries: round2(salaries),
      rentAndBills: round2(rentAndBills),
    };
  }, [filteredExpenses]);

  const branchBreakdown = useMemo(() => {
    const list = [
      ...locations.map((loc) => ({
        id: loc.id,
        code: loc.code,
        name: loc.name.split('—')[0].trim(),
        total: expenses
          .filter((e) => e.location_id === loc.id)
          .reduce((s, e) => s + e.amount, 0),
        pendingCount: expenses.filter(
          (e) => e.location_id === loc.id && e.payment_status === 'pending'
        ).length,
      })),
      {
        id: 'shared',
        code: 'HQ',
        name: 'Shared / Head Office',
        total: expenses
          .filter((e) => e.location_id === 'shared')
          .reduce((s, e) => s + e.amount, 0),
        pendingCount: expenses.filter(
          (e) => e.location_id === 'shared' && e.payment_status === 'pending'
        ).length,
      },
    ];
    return list;
  }, [locations, expenses]);

  const locationDisplay = (locId: string) => {
    if (locId === 'shared') return { code: 'HQ', name: 'Shared / Head Office' };
    const loc = getLocationById(locId);
    return loc
      ? { code: loc.code, name: loc.name.split('—')[0].trim() }
      : { code: '—', name: 'Unknown Branch' };
  };

  return (
    <div className="space-y-5">
      {/* Header & Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-[#111827]">
            Branch Expenses (Salaries, Rent &amp; Bills)
          </h1>
          <p className="text-xs text-[#6B7280]">
            Track salaries, shop/godown rent, electricity bills, maintenance, and dispatch expenses across all branches
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold transition-colors"
        >
          <Plus className="w-4 h-4" />
          Record Expense
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Total Expenses</span>
            <Wallet className="w-4 h-4 text-[#5B5BD6]" />
          </div>
          <div className="text-xl font-bold text-[#111827] tabular-nums mt-1.5">
            {formatINR(summary.total)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">
            {filteredExpenses.length} expense entries
          </div>
        </div>

        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Paid Expenses</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-bold text-emerald-700 tabular-nums mt-1.5">
            {formatINR(summary.paid)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Settled via Cash / UPI / Bank</div>
        </div>

        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Pending Bills / Dues</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-xl font-bold text-amber-700 tabular-nums mt-1.5">
            {formatINR(summary.pending)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Unpaid rent, salary or utility bills</div>
        </div>

        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-[#6B7280]">
            <span>Salaries + Rent &amp; Bills</span>
            <Building2 className="w-4 h-4 text-[#5B5BD6]" />
          </div>
          <div className="text-xl font-bold text-[#111827] tabular-nums mt-1.5">
            {formatINR(summary.salaries + summary.rentAndBills)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">
            Salary {formatINR(summary.salaries)} · Rent/Power {formatINR(summary.rentAndBills)}
          </div>
        </div>
      </div>

      {/* Branch Breakdown Quick Filter Strip */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl p-3.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setBranchFilter('all')}
          className={`px-3 py-2 rounded-xl border text-left transition-colors ${
            branchFilter === 'all'
              ? 'border-[#5B5BD6] bg-[#EEEEFB] text-[#111827]'
              : 'border-[#E9EAF0] bg-[#F7F7FB] text-[#4B5563] hover:bg-white'
          }`}
        >
          <div className="text-[11px] font-bold">All Locations</div>
          <div className="text-xs font-bold tabular-nums text-[#5B5BD6]">
            {formatINR(expenses.reduce((s, e) => s + e.amount, 0))}
          </div>
        </button>

        {branchBreakdown.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => setBranchFilter(b.id)}
            className={`px-3 py-2 rounded-xl border text-left transition-colors ${
              branchFilter === b.id
                ? 'border-[#5B5BD6] bg-[#EEEEFB] text-[#111827]'
                : 'border-[#E9EAF0] bg-[#F7F7FB] text-[#4B5563] hover:bg-white'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <span>{b.code}</span>
              <span className="font-normal text-[#6B7280]">· {b.name}</span>
              {b.pendingCount > 0 && (
                <span className="text-[10px] font-semibold text-amber-700">
                  ({b.pendingCount} due)
                </span>
              )}
            </div>
            <div className="text-xs font-bold tabular-nums text-[#111827]">
              {formatINR(b.total)}
            </div>
          </button>
        ))}
      </div>

      {/* Filters & Ledger Table */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-[#E9EAF0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
              className="px-3 py-1.5 rounded-xl border border-[#E9EAF0] bg-[#F7F7FB] text-xs font-medium"
            >
              <option value="all">All Categories</option>
              {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_META[cat].label}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'paid' | 'pending')}
              className="px-3 py-1.5 rounded-xl border border-[#E9EAF0] bg-[#F7F7FB] text-xs font-medium"
            >
              <option value="all">All Status</option>
              <option value="paid">Paid Only</option>
              <option value="pending">Pending Dues Only</option>
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search salary, rent, payee..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#E9EAF0] bg-[#F7F7FB] text-xs focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F7F7FB] border-b border-[#E9EAF0] text-[#6B7280] text-left">
              <tr>
                <th className="py-2.5 px-4 font-medium">Voucher &amp; Date</th>
                <th className="py-2.5 px-3 font-medium">Location</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Expense &amp; Paid To</th>
                <th className="py-2.5 px-3 font-medium">Mode / Ref</th>
                <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EAF0]">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#6B7280]">
                    No expenses recorded for this filter. Click &ldquo;Record Expense&rdquo; to add salary, rent, or bills.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => {
                  const loc = locationDisplay(exp.location_id);
                  const cat = CATEGORY_META[exp.category];
                  return (
                    <tr key={exp.id} className="hover:bg-[#F7F7FB]/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#111827] tabular-nums">
                          {exp.expense_no}
                        </div>
                        <div className="text-[11px] text-[#6B7280] tabular-nums">
                          {exp.expense_date}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-[#5B5BD6]">{loc.code}</span>
                        <div className="text-[11px] text-[#6B7280]">{loc.name}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold ${cat.tone}`}
                        >
                          {cat.short}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#111827]">{exp.title}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          {exp.vendor_or_staff || '—'}
                          {exp.notes ? ` · ${exp.notes}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#111827]">
                          {PAYMENT_MODE_LABELS[exp.payment_mode]}
                        </div>
                        <div className="text-[11px] text-[#6B7280] tabular-nums">
                          {exp.reference_no || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-bold tabular-nums text-[#111827]">
                        {formatINR(exp.amount)}
                      </td>
                      <td className="py-3 px-3">
                        {exp.payment_status === 'paid' ? (
                          <span className="text-[11px] font-semibold text-emerald-700">Paid</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              updateExpense({ ...exp, payment_status: 'paid' });
                              pushToast(`Marked ${exp.expense_no} as Paid.`, 'success');
                            }}
                            className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-700 hover:bg-amber-100"
                          >
                            Pending · Mark Paid
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(exp)}
                            className="p-1.5 rounded-lg text-[#6B7280] hover:bg-[#EEEEFB] hover:text-[#5B5BD6]"
                            title="Edit expense"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              deleteExpense(exp.id);
                              pushToast(`Removed ${exp.expense_no}.`, 'info');
                            }}
                            className="p-1.5 rounded-lg text-[#6B7280] hover:bg-red-50 hover:text-red-600"
                            title="Delete expense"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveExpense}
            className="bg-white border border-[#E9EAF0] rounded-2xl shadow-xl max-w-xl w-full p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E9EAF0]">
              <div>
                <h3 className="text-sm font-bold text-[#111827]">
                  {editingExpense ? `Edit Expense · ${editingExpense.expense_no}` : 'Record Branch Expense'}
                </h3>
                <p className="text-[11px] text-[#6B7280]">
                  Log staff salary, rent, utility bills, or operating expenses for any shop or godown
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#374151] mb-1">
                  Branch / Location *
                </label>
                <select
                  value={form.location_id}
                  onChange={(e) => setForm({ ...form, location_id: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} · {l.name}
                    </option>
                  ))}
                  <option value="shared">HQ · Shared / Head Office</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#374151] mb-1">Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as ExpenseCategory })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  {(Object.keys(CATEGORY_META) as ExpenseCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-medium text-[#374151] mb-1">
                  Expense Description *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Shop 1 Monthly Rent / Staff Salaries / Electricity Bill"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">Paid To (Staff / Landlord / Vendor)</label>
                <input
                  type="text"
                  value={form.vendor_or_staff}
                  onChange={(e) => setForm({ ...form, vendor_or_staff: e.target.value })}
                  placeholder="e.g. Ramesh Kumar / MSEDCL"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div>
                <label className="block font-medium text-[#374151] mb-1">Amount (₹) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  step={0.01}
                  value={form.amount || ''}
                  onChange={(e) => setForm({ ...form, amount: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl font-semibold"
                />
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">Expense Date</label>
                <input
                  type="date"
                  value={form.expense_date}
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                  className="w-full px-3 py-2 tabular-nums border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">Payment Mode</label>
                <select
                  value={form.payment_mode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      payment_mode: e.target.value as BranchExpense['payment_mode'],
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  <option value="bank_transfer">Bank Transfer / NEFT / RTGS</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">Payment Status</label>
                <select
                  value={form.payment_status}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      payment_status: e.target.value as BranchExpense['payment_status'],
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl bg-white"
                >
                  <option value="paid">Paid</option>
                  <option value="pending">Pending (Due)</option>
                </select>
              </div>

              <div>
                <label className="block text-[#6B7280] mb-1">Bill / UTR / Voucher Ref</label>
                <input
                  type="text"
                  value={form.reference_no}
                  onChange={(e) => setForm({ ...form, reference_no: e.target.value })}
                  placeholder="Optional reference no."
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[#6B7280] mb-1">Notes</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional remarks"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E9EAF0]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[#E9EAF0] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {editingExpense ? 'Update Expense' : 'Save Expense'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
