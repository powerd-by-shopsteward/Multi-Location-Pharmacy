import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  Save,
  Search,
  Store,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { Customer, SalesInvoice } from '../types/erp';
import { normalizePhoneKey, useErp } from '../store/erpStore';
import { exportToCsv, formatINR, round2 } from '../lib/gst';
import { ThermalReceiptModal } from '../components/ThermalReceiptModal';

type CrmTab = 'refills' | 'directory' | 'credit_loyalty';
type SegmentFilter = 'all' | 'repeat_vip' | 'new_once' | 'credit_due' | 'inactive_30';
type RefillWindowFilter = 'all_tracked' | 'due_soon' | 'overdue';

interface CustomerStats {
  customer: Customer;
  invoices: SalesInvoice[];
  visitCount: number;
  lifetimeSpend: number;
  lastVisitIso: string;
  daysSinceLastVisit: number;
  preferredLocationCode: string;
  topMedicines: Array<{ name: string; packs: number }>;
  segmentLabel: 'VIP / Repeat' | 'New Patient' | 'Credit Due' | 'Lead (No Bills)';
}

interface RefillReminderRow {
  key: string;
  customer: Customer;
  customerName: string;
  phone: string;
  phone10: string;
  itemId: string;
  medicineName: string;
  genericName: string;
  drugSchedule: string;
  lastQtyLabel: string;
  lastBoughtIso: string;
  dueDateIso: string;
  daysSinceBuy: number;
  daysUntilDue: number;
  branchCode: string;
  branchName: string;
  invoiceNo: string;
  status: 'overdue' | 'due_soon' | 'active_supply';
  whatsAppMessage: string;
}

function addDaysToIso(iso: string, days: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

function daysBetween(olderIso: string, newerMs: number): number {
  const t = new Date(olderIso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((newerMs - t) / (1000 * 60 * 60 * 24)));
}

export const CrmPage: React.FC<{
  prefillSearch?: { query: string; nonce: number };
}> = ({ prefillSearch }) => {
  const {
    isAdminSession,
    isAllBranchesView,
    activeLocationId,
    customers,
    invoices,
    settings,
    getItemById,
    getLocationById,
    addCustomer,
    updateCustomer,
    recordCustomerCreditPayment,
    markCustomerReminded,
    pushToast,
  } = useErp();

  const [tab, setTab] = useState<CrmTab>(() =>
    prefillSearch?.query ? 'directory' : 'refills'
  );
  const [search, setSearch] = useState(prefillSearch?.query ?? '');
  const [segment, setSegment] = useState<SegmentFilter>('all');
  const [refillCycleDays, setRefillCycleDays] = useState<number>(30);
  const [refillFilter, setRefillFilter] = useState<RefillWindowFilter>('all_tracked');

  const [selectedCustId, setSelectedCustId] = useState<string>(customers[0]?.id ?? '');
  const [printInvoice, setPrintInvoice] = useState<SalesInvoice | null>(null);

  // Add Customer Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCustForm, setNewCustForm] = useState({
    name: '',
    phone: '',
    email: '',
    gstin: '',
    address: '',
    pincode: '',
  });

  // Customer Profile Edit & Credit Payment
  const [notesDraft, setNotesDraft] = useState('');
  const [addressDraft, setAddressDraft] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [creditPayAmt, setCreditPayAmt] = useState('');
  const [creditPayNote, setCreditPayNote] = useState('');

  useEffect(() => {
    if (prefillSearch?.query) {
      setTab('directory');
      setSearch(prefillSearch.query);
    }
  }, [prefillSearch?.nonce, prefillSearch?.query]);

  const nowMs = useMemo(() => Date.now(), []);

  // Scoped invoices (Shop users only see their shop's bills unless Admin is on All Branches)
  const scopedInvoices = useMemo(() => {
    if (isAllBranchesView) return invoices;
    return invoices.filter((inv) => inv.location_id === activeLocationId);
  }, [invoices, isAllBranchesView, activeLocationId]);

  // Build customer stats across invoices
  const customerStatsList = useMemo<CustomerStats[]>(() => {
    return customers.map((cust) => {
      const custPhoneKey = normalizePhoneKey(cust.phone);
      const custInvoices = (isAdminSession && isAllBranchesView ? invoices : scopedInvoices).filter(
        (inv) =>
          inv.customer_id === cust.id ||
          (custPhoneKey.length >= 8 && normalizePhoneKey(inv.customer_phone) === custPhoneKey)
      );

      let lifetimeSpend = 0;
      const locCounts = new Map<string, number>();
      const medMap = new Map<string, { name: string; packs: number }>();

      for (const inv of custInvoices) {
        const sign = inv.doc_type === 'return' || inv.doc_type === 'credit_note' ? -1 : 1;
        lifetimeSpend += sign * inv.grand_total;
        locCounts.set(inv.location_id, (locCounts.get(inv.location_id) ?? 0) + 1);
        for (const line of inv.items) {
          const itemName = getItemById(line.item_id)?.name ?? 'Medicine';
          const prev = medMap.get(line.item_id) ?? { name: itemName, packs: 0 };
          prev.packs = round2(prev.packs + sign * line.qty_packs);
          medMap.set(line.item_id, prev);
        }
      }

      const sortedInvoices = [...custInvoices].sort(
        (a, b) => new Date(b.invoice_date).getTime() - new Date(a.invoice_date).getTime()
      );
      const lastVisitIso = sortedInvoices[0]?.invoice_date ?? '';
      const daysSinceLastVisit = lastVisitIso ? daysBetween(lastVisitIso, nowMs) : 999;

      let preferredLocId = '';
      let maxCount = 0;
      locCounts.forEach((cnt, locId) => {
        if (cnt > maxCount) {
          maxCount = cnt;
          preferredLocId = locId;
        }
      });
      const preferredLocationCode = preferredLocId
        ? getLocationById(preferredLocId)?.code ?? 'POS'
        : 'CRM';

      const visitCount = custInvoices.filter(
        (inv) => inv.doc_type === 'sale' || inv.doc_type === 'exchange'
      ).length;

      let segmentLabel: CustomerStats['segmentLabel'] = 'New Patient';
      if (cust.outstanding_balance > 0) segmentLabel = 'Credit Due';
      else if (visitCount >= 2 || lifetimeSpend >= 1500) segmentLabel = 'VIP / Repeat';
      else if (visitCount === 0) segmentLabel = 'Lead (No Bills)';

      return {
        customer: cust,
        invoices: sortedInvoices,
        visitCount,
        lifetimeSpend: round2(lifetimeSpend),
        lastVisitIso,
        daysSinceLastVisit,
        preferredLocationCode,
        topMedicines: Array.from(medMap.values())
          .filter((m) => m.packs > 0)
          .sort((a, b) => b.packs - a.packs)
          .slice(0, 5),
        segmentLabel,
      };
    });
  }, [
    customers,
    invoices,
    scopedInvoices,
    isAdminSession,
    isAllBranchesView,
    getItemById,
    getLocationById,
    nowMs,
  ]);

  // Smart Refill Reminders built from invoices + customer phone records
  const refillRows = useMemo<RefillReminderRow[]>(() => {
    const latestByPatientMed = new Map<string, RefillReminderRow>();

    const sortedInv = [...scopedInvoices].sort(
      (a, b) => new Date(b.invoice_date).getTime() - new Date(a.invoice_date).getTime()
    );

    for (const inv of sortedInv) {
      if (inv.doc_type !== 'sale' && inv.doc_type !== 'exchange') continue;
      const phoneKey = normalizePhoneKey(inv.customer_phone);
      const matchedCust = customers.find(
        (c) =>
          (inv.customer_id && c.id === inv.customer_id) ||
          (phoneKey.length >= 8 && normalizePhoneKey(c.phone) === phoneKey)
      );
      if (!matchedCust && phoneKey.length < 8) continue;

      const custObj: Customer = matchedCust ?? {
        id: `tmp-${phoneKey}`,
        name: inv.customer_name,
        phone: inv.customer_phone,
        email: '',
        gstin: '',
        address: inv.patient_address,
        pincode: '',
        loyalty_points: 0,
        outstanding_balance: 0,
      };

      const loc = getLocationById(inv.location_id);
      const branchCode = loc?.code ?? 'POS';
      const branchName = loc?.name ?? settings.trade_name;

      for (const line of inv.items) {
        const item = getItemById(line.item_id);
        if (!item) continue;
        // Focus on tablets, capsules, inhalers, insulin, chronic/Rx medicines (still track all sold items with phone)
        const dedupeKey = `${custObj.id}::${item.id}`;
        if (latestByPatientMed.has(dedupeKey)) continue;

        const estDays = Math.max(7, Math.round(refillCycleDays * Math.max(1, Math.min(3, Math.floor(line.qty_packs) || 1))));
        const daysSinceBuy = daysBetween(inv.invoice_date, nowMs);
        const daysUntilDue = estDays - daysSinceBuy;
        const dueDateIso = addDaysToIso(inv.invoice_date, estDays);

        let status: RefillReminderRow['status'] = 'active_supply';
        if (daysUntilDue <= 0) status = 'overdue';
        else if (daysUntilDue <= 7) status = 'due_soon';

        const qtyLabel = line.sold_in_loose
          ? `${line.loose_units_qty} ${item.loose_unit}`
          : `${line.qty_packs} ${item.pack_unit}`;

        const phone10 = normalizePhoneKey(custObj.phone);
        const whatsAppMessage = `Hello ${custObj.name}, warm greetings from ${settings.trade_name} (${branchName}). Your ${item.name} (${qtyLabel} from bill ${inv.invoice_no}) refill is coming up on ${new Date(dueDateIso).toLocaleDateString('en-IN')}. Reply YES if you'd like us to keep it ready for pickup or home delivery!`;

        latestByPatientMed.set(dedupeKey, {
          key: dedupeKey,
          customer: custObj,
          customerName: custObj.name,
          phone: custObj.phone,
          phone10,
          itemId: item.id,
          medicineName: item.name,
          genericName: item.generic_name,
          drugSchedule: item.drug_schedule,
          lastQtyLabel: qtyLabel,
          lastBoughtIso: inv.invoice_date,
          dueDateIso,
          daysSinceBuy,
          daysUntilDue,
          branchCode,
          branchName,
          invoiceNo: inv.invoice_no,
          status,
          whatsAppMessage,
        });
      }
    }

    return Array.from(latestByPatientMed.values()).sort(
      (a, b) => a.daysUntilDue - b.daysUntilDue
    );
  }, [scopedInvoices, customers, getItemById, getLocationById, settings.trade_name, refillCycleDays, nowMs]);

  const filteredRefillRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return refillRows.filter((r) => {
      if (refillFilter === 'overdue' && r.status !== 'overdue') return false;
      if (refillFilter === 'due_soon' && r.status === 'active_supply') return false;
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.medicineName.toLowerCase().includes(q) ||
        r.branchCode.toLowerCase().includes(q)
      );
    });
  }, [refillRows, refillFilter, search]);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerStatsList.filter((cs) => {
      if (segment === 'repeat_vip' && cs.segmentLabel !== 'VIP / Repeat') return false;
      if (segment === 'new_once' && cs.visitCount !== 1) return false;
      if (segment === 'credit_due' && cs.customer.outstanding_balance <= 0) return false;
      if (segment === 'inactive_30' && cs.daysSinceLastVisit < 30) return false;

      if (!q) return true;
      return (
        cs.customer.name.toLowerCase().includes(q) ||
        cs.customer.phone.toLowerCase().includes(q) ||
        cs.customer.address.toLowerCase().includes(q) ||
        cs.topMedicines.some((m) => m.name.toLowerCase().includes(q))
      );
    });
  }, [customerStatsList, segment, search]);

  const selectedCustomerStats = useMemo(() => {
    return (
      filteredCustomers.find((c) => c.customer.id === selectedCustId) ??
      customerStatsList.find((c) => c.customer.id === selectedCustId) ??
      filteredCustomers[0] ??
      customerStatsList[0] ??
      null
    );
  }, [filteredCustomers, customerStatsList, selectedCustId]);

  useEffect(() => {
    if (selectedCustomerStats) {
      setNotesDraft(selectedCustomerStats.customer.notes ?? '');
      setAddressDraft(selectedCustomerStats.customer.address ?? '');
      setEmailDraft(selectedCustomerStats.customer.email ?? '');
      setCreditPayAmt(
        selectedCustomerStats.customer.outstanding_balance > 0
          ? String(selectedCustomerStats.customer.outstanding_balance)
          : ''
      );
    }
  }, [selectedCustomerStats?.customer.id]);

  // Summary KPIs
  const kpis = useMemo(() => {
    const dueCount = refillRows.filter((r) => r.status !== 'active_supply').length;
    const vipCount = customerStatsList.filter((c) => c.segmentLabel === 'VIP / Repeat').length;
    const totalLoyalty = customers.reduce((acc, c) => acc + c.loyalty_points, 0);
    const totalCredit = round2(customers.reduce((acc, c) => acc + c.outstanding_balance, 0));
    return {
      totalCustomers: customers.length,
      dueCount,
      trackedRefills: refillRows.length,
      vipCount,
      totalLoyalty,
      totalCredit,
    };
  }, [customers, customerStatsList, refillRows]);

  const handleCopyMessage = async (msg: string, customerId: string) => {
    try {
      await navigator.clipboard.writeText(msg);
      markCustomerReminded(customerId);
      pushToast('Copied refill reminder message for WhatsApp/SMS.', 'success');
    } catch {
      markCustomerReminded(customerId);
      pushToast('Marked reminder as sent.', 'info');
    }
  };

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustForm.name.trim() || normalizePhoneKey(newCustForm.phone).length < 8) {
      pushToast('Enter patient name and a valid mobile number.', 'error');
      return;
    }
    const created = addCustomer({
      name: newCustForm.name.trim(),
      phone: newCustForm.phone.trim(),
      email: newCustForm.email.trim(),
      gstin: newCustForm.gstin.trim().toUpperCase(),
      address: newCustForm.address.trim(),
      pincode: newCustForm.pincode.trim(),
    });
    setSelectedCustId(created.id);
    setShowAddModal(false);
    setNewCustForm({ name: '', phone: '', email: '', gstin: '', address: '', pincode: '' });
    setTab('directory');
    pushToast(`Saved ${created.name} (${created.phone}) to CRM.`, 'success');
  };

  const handleSaveProfileDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerStats) return;
    updateCustomer({
      ...selectedCustomerStats.customer,
      address: addressDraft.trim(),
      email: emailDraft.trim(),
      notes: notesDraft.trim(),
    });
    pushToast(`Updated CRM profile for ${selectedCustomerStats.customer.name}.`, 'success');
  };

  const handleCollectCredit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomerStats) return;
    const amt = Number(creditPayAmt);
    if (!amt || amt <= 0) {
      pushToast('Enter a valid payment amount.', 'error');
      return;
    }
    recordCustomerCreditPayment(
      selectedCustomerStats.customer.id,
      amt,
      creditPayNote.trim() || 'CRM credit collection'
    );
    setCreditPayAmt('');
    setCreditPayNote('');
    pushToast(
      `Recorded ${formatINR(amt)} credit payment from ${selectedCustomerStats.customer.name}.`,
      'success'
    );
  };

  const handleExportCrmCsv = () => {
    const headers = [
      'Customer Name',
      'Mobile Number',
      'Email',
      'Address',
      'Preferred Branch',
      'Visits',
      'Lifetime Spend',
      'Loyalty Points',
      'Outstanding Credit',
      'Last Visit Date',
      'Top Medicines',
    ];
    const rows = customerStatsList.map((cs) => [
      cs.customer.name,
      cs.customer.phone,
      cs.customer.email,
      cs.customer.address,
      cs.preferredLocationCode,
      cs.visitCount,
      cs.lifetimeSpend,
      cs.customer.loyalty_points,
      cs.customer.outstanding_balance,
      cs.lastVisitIso ? new Date(cs.lastVisitIso).toLocaleDateString('en-IN') : 'Never',
      cs.topMedicines.map((m) => `${m.name} (${m.packs})`).join('; '),
    ]);
    exportToCsv(`MediStore_CRM_Customers_${new Date().toISOString().slice(0, 10)}.csv`, headers, rows);
    pushToast(`Exported ${customerStatsList.length} CRM customers to CSV.`, 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#111827] tracking-tight">
            Customer CRM &amp; Refill Reminders
          </h1>
          <p className="text-xs text-[#6B7280] mt-0.5">
            POS bills with a mobile number auto-save here across all branches — ready for chronic refills, loyalty &amp; future e-commerce.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCrmCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E9EAF0] bg-white hover:bg-[#F7F7FB] text-xs font-semibold text-[#111827]"
          >
            <Download className="w-3.5 h-3.5 text-[#5B5BD6]" />
            Export CRM CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Add CRM Customer
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-[#5B5BD6] to-[#4646B5] rounded-2xl p-5 text-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-white/85">Total CRM Patients</span>
            <span className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center">
              <Users className="w-4 h-4 text-white" />
            </span>
          </div>
          <div className="text-2xl font-bold tabular-nums mt-2.5">{kpis.totalCustomers}</div>
          <div className="text-[11px] text-white/85 mt-1.5">
            Unique mobile profiles · Auto-captured at POS
          </div>
        </div>

        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Refills Tracked / Due</span>
            <span className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center">
              <BellRing className="w-4 h-4 text-amber-600" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-2.5">
            {kpis.dueCount}{' '}
            <span className="text-sm font-medium text-[#6B7280]">/ {kpis.trackedRefills}</span>
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1.5">
            Due/overdue vs total tracked chronic refills
          </div>
        </div>

        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Repeat &amp; VIP Patients</span>
            <span className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center">
              <UserCheck className="w-4 h-4 text-emerald-600" />
            </span>
          </div>
          <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-2.5">
            {kpis.vipCount}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1.5">
            2+ visits or ₹1,500+ lifetime value
          </div>
        </div>

        <div className="bg-white border border-[#E9EAF0] rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#6B7280]">Credit Due &amp; Loyalty</span>
            <span className="w-8 h-8 rounded-full bg-[#EEEEFB] flex items-center justify-center">
              <Award className="w-4 h-4 text-[#5B5BD6]" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#111827] tabular-nums mt-2.5">
            {formatINR(kpis.totalCredit)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-1.5">
            {kpis.totalLoyalty} total loyalty pts across network
          </div>
        </div>
      </div>

      {/* Tabs + Search Bar */}
      <div className="bg-white border border-[#E9EAF0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTab('refills')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'refills'
                ? 'bg-[#5B5BD6] text-white'
                : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Refill Reminders ({refillRows.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('directory')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'directory'
                ? 'bg-[#5B5BD6] text-white'
                : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Customer Directory ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('credit_loyalty')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'credit_loyalty'
                ? 'bg-[#5B5BD6] text-white'
                : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            Credit &amp; Loyalty
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search patient name, mobile, medicine..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#F7F7FB] border border-[#E9EAF0] rounded-lg focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
          />
        </div>
      </div>

      {/* TAB 1: Refill Reminders */}
      {tab === 'refills' && (
        <div className="bg-white border border-[#E9EAF0] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EAF0] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['all_tracked', 'All Tracked Refills'],
                  ['due_soon', 'Due Soon (≤7d)'],
                  ['overdue', 'Overdue Only'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRefillFilter(id)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    refillFilter === id
                      ? 'bg-[#1E1E3A] text-white'
                      : 'bg-[#F7F7FB] text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[#6B7280]">Refill Cycle:</span>
              {[15, 25, 30].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setRefillCycleDays(d)}
                  className={`px-2.5 py-1 rounded-lg font-semibold ${
                    refillCycleDays === d
                      ? 'bg-[#EEEEFB] text-[#5B5BD6]'
                      : 'bg-[#F7F7FB] text-[#6B7280]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          {filteredRefillRows.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-[#6B7280]">
              No refill reminders match this filter. Bills completed with a customer mobile number appear here automatically.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-[#F7F7FB] text-[#6B7280] border-b border-[#E9EAF0]">
                    <th className="py-3 px-4 font-semibold">Patient &amp; Mobile</th>
                    <th className="py-3 px-3 font-semibold">Medicine &amp; Qty</th>
                    <th className="py-3 px-3 font-semibold">Branch / Bill</th>
                    <th className="py-3 px-3 font-semibold">Last Bought</th>
                    <th className="py-3 px-3 font-semibold">Est. Refill Due</th>
                    <th className="py-3 px-4 font-semibold text-right">Send Reminder</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRefillRows.map((row) => (
                    <tr
                      key={row.key}
                      className="border-b border-[#E9EAF0] hover:bg-[#F7F7FB]/70 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCustId(row.customer.id);
                            setTab('directory');
                          }}
                          className="text-left group"
                        >
                          <div className="font-semibold text-[#111827] group-hover:text-[#5B5BD6]">
                            {row.customerName}
                          </div>
                          <div className="text-[11px] text-[#6B7280] tabular-nums">
                            {row.phone}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#111827]">{row.medicineName}</div>
                        <div className="text-[11px] text-[#6B7280]">
                          Qty: {row.lastQtyLabel} · Sch {row.drugSchedule}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-[#111827]">{row.branchCode}</div>
                        <div className="text-[11px] text-[#6B7280] tabular-nums">
                          {row.invoiceNo}
                        </div>
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[#4B5563]">
                        <div>{new Date(row.lastBoughtIso).toLocaleDateString('en-IN')}</div>
                        <div className="text-[11px] text-[#9CA3AF]">
                          {row.daysSinceBuy === 0 ? 'Today' : `${row.daysSinceBuy}d ago`}
                        </div>
                      </td>
                      <td className="py-3 px-3 tabular-nums">
                        <div className="font-semibold text-[#111827]">
                          {new Date(row.dueDateIso).toLocaleDateString('en-IN')}
                        </div>
                        <div
                          className={`text-[11px] font-semibold ${
                            row.status === 'overdue'
                              ? 'text-red-600'
                              : row.status === 'due_soon'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {row.status === 'overdue'
                            ? `Overdue (${Math.abs(row.daysUntilDue)}d)`
                            : `In ${row.daysUntilDue} days`}
                        </div>
                        {row.customer.last_reminded_at && (
                          <div className="text-[10px] text-[#5B5BD6]">
                            Reminded {new Date(row.customer.last_reminded_at).toLocaleDateString('en-IN')}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <a
                            href={`https://wa.me/91${row.phone10}?text=${encodeURIComponent(row.whatsAppMessage)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => markCustomerReminded(row.customer.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(row.whatsAppMessage, row.customer.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E9EAF0] bg-white hover:bg-[#F7F7FB] text-[#111827] text-[11px] font-medium"
                          >
                            <Copy className="w-3 h-3" />
                            Copy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              markCustomerReminded(row.customer.id);
                              pushToast(`Marked ${row.customerName} as reminded.`, 'success');
                            }}
                            title="Mark as Reminded"
                            className="p-1.5 rounded-lg border border-[#E9EAF0] bg-white hover:text-[#5B5BD6] text-[#6B7280]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Customer Directory & 360 Profile */}
      {tab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['all', 'All Customers'],
                ['repeat_vip', 'Repeat / VIP'],
                ['new_once', 'New (1 Visit)'],
                ['credit_due', 'Credit Due'],
                ['inactive_30', 'Inactive (30d+)'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSegment(id)}
                className={`px-3 py-1.5 rounded-lg font-medium border transition-colors ${
                  segment === id
                    ? 'border-[#5B5BD6] bg-[#EEEEFB] text-[#5B5BD6]'
                    : 'border-[#E9EAF0] bg-white text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left List */}
            <div className="lg:col-span-5 bg-white border border-[#E9EAF0] rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E9EAF0] text-xs font-bold text-[#111827]">
                Customers ({filteredCustomers.length})
              </div>
              {filteredCustomers.length === 0 ? (
                <div className="py-12 px-4 text-center text-xs text-[#6B7280]">
                  No customers match this filter.
                </div>
              ) : (
                <div className="divide-y divide-[#E9EAF0] max-h-[600px] overflow-y-auto">
                  {filteredCustomers.map((cs) => {
                    const isSelected = selectedCustomerStats?.customer.id === cs.customer.id;
                    return (
                      <button
                        key={cs.customer.id}
                        type="button"
                        onClick={() => setSelectedCustId(cs.customer.id)}
                        className={`w-full px-4 py-3 text-left transition-colors flex items-center justify-between gap-3 ${
                          isSelected ? 'bg-[#EEEEFB]/65' : 'hover:bg-[#F7F7FB]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#111827] truncate">
                              {cs.customer.name}
                            </span>
                            <span className="text-[10px] font-semibold text-[#5B5BD6]">
                              {cs.preferredLocationCode}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#6B7280] tabular-nums mt-0.5">
                            {cs.customer.phone} · {cs.visitCount} visit(s)
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-bold text-[#111827] tabular-nums">
                            {formatINR(cs.lifetimeSpend)}
                          </div>
                          <div
                            className={`text-[10px] font-semibold ${
                              cs.customer.outstanding_balance > 0
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {cs.customer.outstanding_balance > 0
                              ? `Due ${formatINR(cs.customer.outstanding_balance)}`
                              : `${cs.customer.loyalty_points} pts`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right 360 Profile */}
            <div className="lg:col-span-7">
              {selectedCustomerStats ? (
                <div className="bg-white border border-[#E9EAF0] rounded-2xl p-6 space-y-5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E9EAF0]">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-[#111827]">
                          {selectedCustomerStats.customer.name}
                        </h3>
                        <span className="text-[11px] font-semibold text-[#5B5BD6]">
                          · {selectedCustomerStats.segmentLabel}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B7280] mt-1">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Phone className="w-3 h-3" /> {selectedCustomerStats.customer.phone}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Store className="w-3 h-3" /> Home Branch: {selectedCustomerStats.preferredLocationCode}
                        </span>
                        {selectedCustomerStats.customer.address && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" /> {selectedCustomerStats.customer.address}
                          </span>
                        )}
                      </div>
                    </div>

                    <a
                      href={`https://wa.me/91${normalizePhoneKey(selectedCustomerStats.customer.phone)}?text=${encodeURIComponent(
                        `Hello ${selectedCustomerStats.customer.name}, greetings from ${settings.trade_name}! You have ${selectedCustomerStats.customer.loyalty_points} loyalty points with us.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp Patient
                    </a>
                  </div>

                  {/* Quick Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-[#F7F7FB] border border-[#E9EAF0]">
                      <div className="text-[11px] text-[#6B7280]">Lifetime Spend</div>
                      <div className="text-sm font-bold text-[#111827] tabular-nums mt-0.5">
                        {formatINR(selectedCustomerStats.lifetimeSpend)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F7FB] border border-[#E9EAF0]">
                      <div className="text-[11px] text-[#6B7280]">Total Visits</div>
                      <div className="text-sm font-bold text-[#111827] tabular-nums mt-0.5">
                        {selectedCustomerStats.visitCount}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F7FB] border border-[#E9EAF0]">
                      <div className="text-[11px] text-[#6B7280]">Loyalty Points</div>
                      <div className="text-sm font-bold text-[#5B5BD6] tabular-nums mt-0.5">
                        {selectedCustomerStats.customer.loyalty_points} pts
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#F7F7FB] border border-[#E9EAF0]">
                      <div className="text-[11px] text-[#6B7280]">Credit Due (Udhaar)</div>
                      <div
                        className={`text-sm font-bold tabular-nums mt-0.5 ${
                          selectedCustomerStats.customer.outstanding_balance > 0
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {formatINR(selectedCustomerStats.customer.outstanding_balance)}
                      </div>
                    </div>
                  </div>

                  {/* Collect Credit Payment if Due */}
                  {selectedCustomerStats.customer.outstanding_balance > 0 && (
                    <form
                      onSubmit={handleCollectCredit}
                      className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-end gap-2.5"
                    >
                      <div>
                        <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                          Collect Credit Payment (₹)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={creditPayAmt}
                          onChange={(e) => setCreditPayAmt(e.target.value)}
                          className="w-32 px-3 py-1.5 border border-amber-300 rounded-lg bg-white tabular-nums"
                        />
                      </div>
                      <div className="flex-1 min-w-[140px]">
                        <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                          Mode / Reference Note
                        </label>
                        <input
                          type="text"
                          value={creditPayNote}
                          onChange={(e) => setCreditPayNote(e.target.value)}
                          placeholder="Cash / UPI ref..."
                          className="w-full px-3 py-1.5 border border-amber-300 rounded-lg bg-white"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-semibold"
                      >
                        Record Payment
                      </button>
                    </form>
                  )}

                  {/* Editable CRM Notes & Contact */}
                  <form onSubmit={handleSaveProfileDetails} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-[#6B7280] mb-1">Email</label>
                        <input
                          type="email"
                          value={emailDraft}
                          onChange={(e) => setEmailDraft(e.target.value)}
                          placeholder="patient@email.com"
                          className="w-full px-3 py-1.5 border border-[#E9EAF0] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6B7280] mb-1">Delivery Address</label>
                        <input
                          type="text"
                          value={addressDraft}
                          onChange={(e) => setAddressDraft(e.target.value)}
                          placeholder="Saved for future e-commerce delivery"
                          className="w-full px-3 py-1.5 border border-[#E9EAF0] rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex-1 min-w-[220px]">
                        <label className="block text-[11px] text-[#6B7280] mb-1">
                          CRM Notes / Chronic Conditions / Allergies
                        </label>
                        <input
                          type="text"
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                          placeholder="e.g. Monthly BP & Thyroid refill on 10th, prefers evening delivery"
                          className="w-full px-3 py-1.5 border border-[#E9EAF0] rounded-lg"
                        />
                      </div>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white font-semibold"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save CRM Info
                      </button>
                    </div>
                  </form>

                  {/* Top Medicines Purchased */}
                  {selectedCustomerStats.topMedicines.length > 0 && (
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] mb-2">
                        Frequently Purchased Medicines
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedCustomerStats.topMedicines.map((m) => (
                          <div
                            key={m.name}
                            className="px-3 py-1.5 rounded-lg bg-[#F7F7FB] border border-[#E9EAF0] text-[#111827] font-medium"
                          >
                            {m.name} <span className="text-[#5B5BD6] font-bold">× {m.packs}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Past Invoices */}
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] mb-2">
                      Bill History ({selectedCustomerStats.invoices.length})
                    </div>
                    {selectedCustomerStats.invoices.length === 0 ? (
                      <div className="p-4 rounded-xl bg-[#F7F7FB] text-[#6B7280]">
                        No invoices recorded yet for this patient.
                      </div>
                    ) : (
                      <div className="border border-[#E9EAF0] rounded-xl overflow-hidden">
                        <table className="w-full text-xs text-left">
                          <thead>
                            <tr className="bg-[#F7F7FB] text-[#6B7280] border-b border-[#E9EAF0]">
                              <th className="py-2 px-3">Invoice</th>
                              <th className="py-2 px-3">Date</th>
                              <th className="py-2 px-3">Branch</th>
                              <th className="py-2 px-3 text-right">Amount</th>
                              <th className="py-2 px-3 text-right">Receipt</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedCustomerStats.invoices.map((inv) => {
                              const loc = getLocationById(inv.location_id);
                              return (
                                <tr key={inv.id} className="border-b border-[#E9EAF0] last:border-0">
                                  <td className="py-2 px-3 font-semibold text-[#111827]">
                                    {inv.invoice_no}
                                  </td>
                                  <td className="py-2 px-3 text-[#6B7280]">
                                    {new Date(inv.invoice_date).toLocaleDateString('en-IN')}
                                  </td>
                                  <td className="py-2 px-3 text-[#4B5563]">
                                    {loc?.code ?? ''} · {inv.payment_mode.toUpperCase()}
                                  </td>
                                  <td className="py-2 px-3 text-right font-semibold tabular-nums">
                                    {formatINR(inv.grand_total)}
                                  </td>
                                  <td className="py-2 px-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => setPrintInvoice(inv)}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E9EAF0] hover:bg-[#F7F7FB] text-[11px]"
                                    >
                                      <Printer className="w-3 h-3" /> Print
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
                </div>
              ) : (
                <div className="bg-white border border-[#E9EAF0] rounded-2xl p-12 text-center text-xs text-[#6B7280]">
                  Select a customer to view their CRM profile and purchase history.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Credit & Loyalty Ledger */}
      {tab === 'credit_loyalty' && (
        <div className="bg-white border border-[#E9EAF0] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E9EAF0] flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#111827]">
              Customer Credit (Udhaar) &amp; Loyalty Points Ledger
            </h3>
            <span className="text-xs text-[#6B7280]">
              1 Loyalty Point earned per ₹100 billed at POS
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-[#F7F7FB] text-[#6B7280] border-b border-[#E9EAF0]">
                  <th className="py-3 px-4">Patient Name</th>
                  <th className="py-3 px-3">Mobile</th>
                  <th className="py-3 px-3 text-right">Visits</th>
                  <th className="py-3 px-3 text-right">Lifetime Spend</th>
                  <th className="py-3 px-3 text-right">Loyalty Points</th>
                  <th className="py-3 px-3 text-right">Credit Due</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {customerStatsList.map((cs) => (
                  <tr key={cs.customer.id} className="border-b border-[#E9EAF0] hover:bg-[#F7F7FB]">
                    <td className="py-3 px-4 font-semibold text-[#111827]">
                      {cs.customer.name}
                    </td>
                    <td className="py-3 px-3 tabular-nums text-[#4B5563]">{cs.customer.phone}</td>
                    <td className="py-3 px-3 text-right tabular-nums">{cs.visitCount}</td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium">
                      {formatINR(cs.lifetimeSpend)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-[#5B5BD6]">
                      {cs.customer.loyalty_points} pts
                    </td>
                    <td
                      className={`py-3 px-3 text-right tabular-nums font-bold ${
                        cs.customer.outstanding_balance > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(cs.customer.outstanding_balance)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCustId(cs.customer.id);
                          setTab('directory');
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#E9EAF0] bg-white hover:border-[#5B5BD6] text-[11px] font-semibold text-[#5B5BD6]"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add CRM Customer Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateCustomer}
            className="bg-white rounded-2xl w-full max-w-md border border-[#E9EAF0] p-6 space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111827]">Add Patient / Customer to CRM</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-[#6B7280] hover:text-[#111827]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[#6B7280] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={newCustForm.name}
                  onChange={(e) => setNewCustForm({ ...newCustForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Mobile Number *</label>
                <input
                  type="text"
                  required
                  value={newCustForm.phone}
                  onChange={(e) => setNewCustForm({ ...newCustForm, phone: e.target.value })}
                  placeholder="10-digit mobile number"
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#6B7280] mb-1">Email</label>
                  <input
                    type="email"
                    value={newCustForm.email}
                    onChange={(e) => setNewCustForm({ ...newCustForm, email: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[#6B7280] mb-1">Pincode</label>
                  <input
                    type="text"
                    value={newCustForm.pincode}
                    onChange={(e) => setNewCustForm({ ...newCustForm, pincode: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[#6B7280] mb-1">Address</label>
                <input
                  type="text"
                  value={newCustForm.address}
                  onChange={(e) => setNewCustForm({ ...newCustForm, address: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E9EAF0] rounded-xl"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl border border-[#E9EAF0] font-medium text-[#4B5563]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#5B5BD6] hover:bg-[#4A4AC4] text-white font-semibold"
              >
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}

      {printInvoice && (
        <ThermalReceiptModal
          invoice={printInvoice}
          onClose={() => setPrintInvoice(null)}
        />
      )}
    </div>
  );
};
