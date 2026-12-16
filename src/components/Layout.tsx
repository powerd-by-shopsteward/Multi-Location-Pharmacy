import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  CornerDownLeft,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  TrendingUp,
  Truck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { AppPage } from '../types/erp';
import { useErp } from '../store/erpStore';
import { formatINR } from '../lib/gst';

interface LayoutProps {
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  onNavigateWithSearch: (page: AppPage, query?: string) => void;
  globalSearch: string;
  onGlobalSearchChange: (val: string) => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.FC<{ className?: string }>;
}

export const Layout: React.FC<LayoutProps> = ({
  activePage,
  onNavigate,
  onNavigateWithSearch,
  globalSearch,
  onGlobalSearchChange,
  children,
}) => {
  const {
    session,
    isAdminSession,
    isAllBranchesView,
    locations,
    activeLocationId,
    setActiveLocationId,
    signOut,
    settings,
    toasts,
    dismissToast,
    transfers,
    items,
    batches,
    invoices,
    purchases,
    expenses,
    suppliers,
    customers,
    getItemStockAtLocation,
    getLocationById,
  } = useErp();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeLocation =
    activeLocationId === 'all' ? null : locations.find((l) => l.id === activeLocationId) ?? locations[0];
  const isGodownUser = session?.assignedLocationCode === 'GDN';

  const navGroups = useMemo<Array<{ title: string; items: NavItem[] }>>(() => {
    if (isGodownUser) {
      return [
        {
          title: 'Godown Hub',
          items: [
            { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'purchases', label: 'Purchases (GRN)', icon: Truck },
            { id: 'inventory', label: 'Central Stock', icon: Package },
            { id: 'transfers', label: 'Shop Dispatches', icon: ArrowLeftRight },
          ],
        },
        {
          title: 'Directory & Reports',
          items: [
            { id: 'parties', label: 'Suppliers', icon: Users },
            { id: 'reports', label: 'Purchase & GST', icon: FileText },
            { id: 'settings', label: 'Godown Settings', icon: Settings },
          ],
        },
      ];
    }

    if (!isAdminSession) {
      // Individual Shop 1 / Shop 2 / Shop 3 (or future shop) workspace
      return [
        {
          title: 'Main',
          items: [
            { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'pos', label: 'POS Billing', icon: ShoppingCart },
            { id: 'invoices', label: 'Invoices & Returns', icon: Receipt },
          ],
        },
        {
          title: 'Store Stock',
          items: [
            { id: 'inventory', label: 'Shop Inventory', icon: Package },
            { id: 'transfers', label: 'Stock Requests', icon: ArrowLeftRight },
          ],
        },
        {
          title: 'Records & Setup',
          items: [
            { id: 'crm', label: 'CRM & Refills', icon: UserCheck },
            { id: 'parties', label: 'Customers', icon: Users },
            { id: 'reports', label: 'Shop Reports', icon: FileText },
            { id: 'settings', label: 'Shop Profile', icon: Settings },
          ],
        },
      ];
    }

    // Owner / Admin full multi-branch navigation
    return [
      {
        title: 'Main',
        items: [
          { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
          { id: 'pos', label: 'POS Billing', icon: ShoppingCart },
          { id: 'invoices', label: 'Invoices', icon: Receipt },
          { id: 'crm', label: 'CRM & Refills', icon: UserCheck },
        ],
      },
      {
        title: 'Godown & Stock',
        items: [
          { id: 'purchases', label: 'Godown Purchases', icon: Truck },
          { id: 'inventory', label: 'Inventory', icon: Package },
          { id: 'transfers', label: 'Stock Transfers', icon: ArrowLeftRight },
        ],
      },
      {
        title: 'Compliance',
        items: [
          { id: 'reports', label: 'Reports & GST', icon: FileText },
          { id: 'profit_loss', label: 'Profit & Loss', icon: TrendingUp },
          { id: 'expenses', label: 'Expenses', icon: Wallet },
          { id: 'parties', label: 'Suppliers & Customers', icon: Users },
          { id: 'settings', label: 'Settings', icon: Settings },
        ],
      },
    ];
  }, [isAdminSession, isGodownUser]);

  const topTabs = useMemo<Array<{ id: AppPage; label: string }>>(() => {
    if (isGodownUser) {
      return [
        { id: 'overview', label: 'Overview' },
        { id: 'purchases', label: 'Purchases' },
        { id: 'inventory', label: 'Inventory' },
        { id: 'transfers', label: 'Dispatches' },
        { id: 'reports', label: 'Reports' },
      ];
    }
    if (!isAdminSession) {
      return [
        { id: 'overview', label: 'Overview' },
        { id: 'pos', label: 'POS Billing' },
        { id: 'invoices', label: 'Invoices' },
        { id: 'inventory', label: 'Inventory' },
        { id: 'crm', label: 'CRM' },
        { id: 'reports', label: 'Reports' },
      ];
    }
    return [
      { id: 'overview', label: 'Overview' },
      { id: 'pos', label: 'POS' },
      { id: 'invoices', label: 'Invoices' },
      { id: 'inventory', label: 'Inventory' },
      { id: 'crm', label: 'CRM' },
      { id: 'reports', label: 'Reports' },
      { id: 'profit_loss', label: 'P&L' },
      { id: 'expenses', label: 'Expenses' },
    ];
  }, [isAdminSession, isGodownUser]);

  const pendingTransferCount = transfers.filter(
    (t) =>
      (t.status === 'requested' || t.status === 'approved' || t.status === 'dispatched') &&
      (isAllBranchesView || t.from_location_id === activeLocationId || t.to_location_id === activeLocationId)
  ).length;

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchFocused(true);
      } else if (e.key === 'Escape') {
        setSearchFocused(false);
        searchInputRef.current?.blur();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  interface QuickSearchHit {
    id: string;
    group: string;
    title: string;
    subtitle: string;
    page: AppPage;
    prefill?: string;
    badge?: string;
  }

  const searchResults = useMemo<QuickSearchHit[]>(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];

    const hits: QuickSearchHit[] = [];

    // 1. Quick Pages & Shortcuts (filtered by role)
    const pageShortcuts: Array<{ page: AppPage; title: string; keywords: string }> = [
      { page: 'overview', title: 'Dashboard Overview', keywords: 'dashboard home overview summary sales' },
      ...(isGodownUser
        ? []
        : [
            { page: 'pos' as AppPage, title: 'POS Billing Counter', keywords: 'pos billing checkout sell receipt' },
            { page: 'invoices' as AppPage, title: 'Invoices & Returns', keywords: 'invoices bills return credit note' },
            { page: 'crm' as AppPage, title: 'CRM & Refill Reminders', keywords: 'crm refill reminder whatsapp loyalty patient customer' },
          ]),
      ...(isAdminSession || isGodownUser
        ? [{ page: 'purchases' as AppPage, title: 'Godown Purchases (GRN)', keywords: 'purchase grn distributor bill import pdf csv' }]
        : []),
      { page: 'inventory', title: 'Inventory & Stock Matrix', keywords: 'inventory stock medicines expiry batch adjustment' },
      { page: 'transfers', title: 'Stock Transfers & Dispatches', keywords: 'transfer dispatch request branch' },
      { page: 'reports', title: 'Reports & GST (GSTR-1 / 3B)', keywords: 'reports gst gstr hsn schedule h1 audit' },
      ...(isAdminSession
        ? [
            { page: 'profit_loss' as AppPage, title: 'Profit & Loss (P&L)', keywords: 'profit loss p&l margin cogs net profit' },
            { page: 'expenses' as AppPage, title: 'Branch & Godown Expenses', keywords: 'expenses salary rent electricity bill maintenance' },
          ]
        : []),
      { page: 'parties', title: 'Suppliers & Customers', keywords: 'suppliers distributors customers patients phone' },
      { page: 'settings', title: 'Profile & Settings', keywords: 'settings profile logo gstin upi shop add branch' },
    ];

    for (const p of pageShortcuts) {
      if (p.title.toLowerCase().includes(q) || p.keywords.includes(q)) {
        hits.push({
          id: `page-${p.page}`,
          group: 'Go to Page',
          title: p.title,
          subtitle: 'Open workspace',
          page: p.page,
        });
      }
      if (hits.length >= 3) break;
    }

    // 2. Medicines & Stock (matches item fields or batch numbers)
    for (const item of items) {
      const itemBatches = batches.filter((b) => b.item_id === item.id);
      const batchMatch = itemBatches.find((b) => b.batch_no.toLowerCase().includes(q));
      const matched =
        item.name.toLowerCase().includes(q) ||
        item.generic_name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.manufacturer.toLowerCase().includes(q) ||
        item.hsn_code.toLowerCase().includes(q) ||
        Boolean(batchMatch);
      if (!matched) continue;

      const qty = isAllBranchesView
        ? locations.reduce((acc, loc) => acc + getItemStockAtLocation(item.id, loc.id), 0)
        : getItemStockAtLocation(item.id, activeLocationId);
      const mrp = itemBatches[0]?.mrp;
      hits.push({
        id: `item-${item.id}`,
        group: 'Medicines & Stock',
        title: item.name,
        subtitle: `${item.generic_name || item.sku}${batchMatch ? ` · Batch ${batchMatch.batch_no}` : ''} · Stock: ${qty} ${item.pack_unit}`,
        badge: mrp ? formatINR(mrp) : undefined,
        page: 'inventory',
        prefill: batchMatch ? batchMatch.batch_no : item.name,
      });
      if (hits.filter((h) => h.group === 'Medicines & Stock').length >= 5) break;
    }

    // 3. Sales Invoices (not for Godown user)
    if (!isGodownUser) {
      for (const inv of invoices) {
        if (!isAllBranchesView && inv.location_id !== activeLocationId) continue;
        const matched =
          inv.invoice_no.toLowerCase().includes(q) ||
          inv.customer_name.toLowerCase().includes(q) ||
          inv.customer_phone.toLowerCase().includes(q) ||
          inv.doctor_name.toLowerCase().includes(q);
        if (!matched) continue;
        const loc = getLocationById(inv.location_id);
        hits.push({
          id: `inv-${inv.id}`,
          group: 'Invoices',
          title: `${inv.invoice_no} · ${inv.customer_name}`,
          subtitle: `${loc?.code ?? ''} · ${inv.payment_mode.toUpperCase()}`,
          badge: formatINR(inv.grand_total),
          page: 'invoices',
          prefill: inv.invoice_no,
        });
        if (hits.filter((h) => h.group === 'Invoices').length >= 4) break;
      }
    }

    // 4. Purchases (Admin & Godown)
    if (isAdminSession || isGodownUser) {
      for (const pur of purchases) {
        const sup = suppliers.find((s) => s.id === pur.supplier_id);
        const matched =
          pur.grn_no.toLowerCase().includes(q) ||
          pur.supplier_invoice_no.toLowerCase().includes(q) ||
          (sup?.name.toLowerCase().includes(q) ?? false);
        if (!matched) continue;
        hits.push({
          id: `pur-${pur.id}`,
          group: 'Purchases (GRN)',
          title: `${pur.grn_no} (${pur.supplier_invoice_no})`,
          subtitle: sup?.name ?? 'Supplier',
          badge: formatINR(pur.net_total),
          page: 'purchases',
        });
        if (hits.filter((h) => h.group === 'Purchases (GRN)').length >= 3) break;
      }
    }

    // 5. Expenses (Admin only)
    if (isAdminSession) {
      for (const exp of expenses) {
        if (!isAllBranchesView && exp.location_id !== activeLocationId && exp.location_id !== 'shared') {
          continue;
        }
        const matched =
          exp.expense_no.toLowerCase().includes(q) ||
          exp.title.toLowerCase().includes(q) ||
          exp.vendor_or_staff.toLowerCase().includes(q) ||
          exp.category.toLowerCase().includes(q);
        if (!matched) continue;
        const loc = exp.location_id === 'shared' ? null : getLocationById(exp.location_id);
        hits.push({
          id: `exp-${exp.id}`,
          group: 'Expenses',
          title: exp.title,
          subtitle: `${exp.expense_no} · ${loc ? loc.code : 'HQ Shared'} · ${exp.payment_status.toUpperCase()}`,
          badge: formatINR(exp.amount),
          page: 'expenses',
          prefill: exp.title,
        });
        if (hits.filter((h) => h.group === 'Expenses').length >= 3) break;
      }
    }

    // 6. Suppliers & Customers
    for (const sup of suppliers) {
      if (
        sup.name.toLowerCase().includes(q) ||
        sup.phone.toLowerCase().includes(q) ||
        sup.gstin.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `sup-${sup.id}`,
          group: 'Suppliers & Customers',
          title: sup.name,
          subtitle: `Supplier · ${sup.phone || sup.gstin}`,
          page: 'parties',
        });
      }
      if (hits.filter((h) => h.group === 'Suppliers & Customers').length >= 3) break;
    }
    if (!isGodownUser) {
      for (const cust of customers) {
        if (
          cust.name.toLowerCase().includes(q) ||
          cust.phone.toLowerCase().includes(q)
        ) {
          hits.push({
            id: `cust-${cust.id}`,
            group: 'CRM Patients',
            title: cust.name,
            subtitle: `${cust.phone} · ${cust.loyalty_points} pts`,
            page: 'crm',
            prefill: cust.phone || cust.name,
          });
        }
        if (hits.filter((h) => h.group === 'CRM Patients').length >= 4) break;
      }
    }

    // 7. Stock Transfers
    for (const trf of transfers) {
      if (
        trf.transfer_no.toLowerCase().includes(q) ||
        trf.notes.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `trf-${trf.id}`,
          group: 'Stock Transfers',
          title: trf.transfer_no,
          subtitle: `${trf.status.toUpperCase()} · ${trf.items.length} line(s)`,
          page: 'transfers',
        });
      }
      if (hits.filter((h) => h.group === 'Stock Transfers').length >= 2) break;
    }

    return hits;
  }, [
    globalSearch,
    isAdminSession,
    isGodownUser,
    isAllBranchesView,
    activeLocationId,
    items,
    batches,
    locations,
    invoices,
    purchases,
    expenses,
    suppliers,
    customers,
    transfers,
    getItemStockAtLocation,
    getLocationById,
  ]);

  const handleSelectSearchHit = (hit: QuickSearchHit) => {
    onNavigateWithSearch(hit.page, hit.prefill);
    setSearchFocused(false);
    setMobileOpen(false);
  };

  const handleNav = (page: AppPage) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F7F7FB] text-[#111827]">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[236px] bg-white border-r border-[#E9EAF0] flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {settings.logo_data_url ? (
              <img
                src={settings.logo_data_url}
                alt={settings.trade_name}
                className="w-8 h-8 rounded-lg object-contain bg-white border border-[#E9EAF0] p-0.5 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#1E1E3A] text-white flex items-center justify-center font-bold text-xs shrink-0">
                Rx
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[15px] font-bold tracking-tight text-[#111827] truncate">
                {settings.trade_name}
              </div>
              {!isAdminSession && (
                <div className="text-[11px] text-[#6B7280] truncate">{activeLocation?.name}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-[#6B7280] hover:text-[#111827]"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
          {navGroups.map((group) => (
            <div key={group.title}>
              <div className="px-3 mb-2 text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                {group.title}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activePage === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNav(item.id)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-colors ${
                        active
                          ? 'bg-[#5B5BD6] text-white font-semibold shadow-xs'
                          : 'text-[#4B5563] hover:bg-[#F7F7FB] hover:text-[#111827]'
                      }`}
                    >
                      <span className="flex items-center gap-3 truncate">
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#6B7280]'}`} />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'transfers' && pendingTransferCount > 0 && (
                        <span
                          className={`text-[11px] font-semibold tabular-nums ${
                            active ? 'text-white/90' : 'text-[#5B5BD6]'
                          }`}
                        >
                          {pendingTransferCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Clean Sign Out Footer */}
        <div className="p-3 border-t border-[#E9EAF0] shrink-0">
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-medium text-[#4B5563] hover:bg-[#F7F7FB] hover:text-[#111827] transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <LogOut className="w-3.5 h-3.5 text-[#6B7280]" />
              Sign Out
            </span>
            <span className="text-[11px] text-[#9CA3AF]">
              {isAdminSession ? 'Admin' : activeLocation?.code}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 1-Row Topbar matching Screenshot 3 */}
        <header className="h-16 bg-white border-b border-[#E9EAF0] px-4 lg:px-7 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
          {/* Left Zone: Mobile menu + Horizontal Tabs */}
          <div className="flex items-center gap-4 min-w-0 h-full">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#E9EAF0] text-[#4B5563] hover:bg-[#F7F7FB]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="hidden md:flex items-center gap-2.5 xl:gap-3.5 h-full">
              {topTabs.map((t) => {
                const isActive = activePage === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleNav(t.id)}
                    className={`h-full inline-flex items-center text-[13px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-[#1E1E3A] text-[#111827] font-semibold'
                        : 'border-transparent text-[#6B7280] hover:text-[#111827] font-medium'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Zone: Search + Optional Admin Branch Filter + Profile */}
          {/* Right Zone: Workable Global Search + Optional Admin Branch Filter + Profile Logo */}
          <div className="flex items-center gap-2.5 lg:gap-3 shrink-0">
            <div ref={searchBoxRef} className="relative hidden sm:block w-40 md:w-48 lg:w-56 xl:w-64">
              <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={globalSearch}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  onGlobalSearchChange(e.target.value);
                  setSearchFocused(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    e.preventDefault();
                    handleSelectSearchHit(searchResults[0]);
                  }
                }}
                placeholder="Search medicine, bill, expense..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#F7F7FB] border border-[#E9EAF0] rounded-full focus:bg-white focus:outline-none focus:border-[#5B5BD6]"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => {
                    onGlobalSearchChange('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] hover:text-[#111827]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {/* Live Global Search Dropdown */}
              {searchFocused && globalSearch.trim().length > 0 && (
                <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 max-h-[420px] overflow-y-auto bg-white border border-[#E9EAF0] rounded-2xl shadow-xl z-50 p-2">
                  {searchResults.length === 0 ? (
                    <div className="py-6 px-4 text-center text-xs text-[#6B7280]">
                      No matching medicines, bills, expenses, or pages for &ldquo;{globalSearch.trim()}&rdquo;.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {searchResults.map((hit, idx) => {
                        const showGroupHeader =
                          idx === 0 || searchResults[idx - 1].group !== hit.group;
                        return (
                          <React.Fragment key={hit.id}>
                            {showGroupHeader && (
                              <div className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                                {hit.group}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => handleSelectSearchHit(hit)}
                              className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl hover:bg-[#EEEEFB]/60 text-left transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#111827] truncate">
                                  {hit.title}
                                </div>
                                <div className="text-[11px] text-[#6B7280] truncate">
                                  {hit.subtitle}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {hit.badge && (
                                  <span className="text-[11px] font-semibold text-[#5B5BD6] tabular-nums">
                                    {hit.badge}
                                  </span>
                                )}
                                {idx === 0 && (
                                  <CornerDownLeft className="w-3 h-3 text-[#9CA3AF]" />
                                )}
                              </div>
                            </button>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {isAdminSession && (
              <div className="flex items-center gap-1.5 bg-[#F7F7FB] border border-[#E9EAF0] rounded-lg px-2.5 py-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#5B5BD6] shrink-0" />
                <select
                  aria-label="Admin Branch View"
                  value={activeLocationId}
                  onChange={(e) => setActiveLocationId(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-[#111827] focus:outline-none cursor-pointer max-w-[160px]"
                >
                  <option value="all">All Branches</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.code} · {loc.name.split('—')[0].trim()}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleNav('settings')}
              title="Open Profile & Settings"
              className="flex items-center gap-2.5 pl-1 pr-1.5 py-1 rounded-xl hover:bg-[#F7F7FB] transition-colors text-left"
            >
              {settings.logo_data_url ? (
                <img
                  src={settings.logo_data_url}
                  alt={settings.trade_name}
                  className="w-8 h-8 rounded-full object-contain bg-white border border-[#E9EAF0] p-0.5 shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[#1E1E3A] text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                  Rx
                </div>
              )}
              <div className="hidden xl:block leading-tight">
                <div className="text-xs font-semibold text-[#111827]">
                  {isAdminSession ? settings.trade_name : activeLocation?.name.split('—')[0].trim()}
                </div>
                <div className="text-[11px] text-[#6B7280]">
                  {isAdminSession
                    ? isAllBranchesView
                      ? 'Owner · All Branches'
                      : `Owner · ${activeLocation?.code}`
                    : isGodownUser
                    ? 'Central Warehouse'
                    : activeLocation?.name.split('—')[1]?.trim() || 'Retail Store'}
                </div>
              </div>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 p-4 lg:p-7 max-w-[1520px] w-full mx-auto">{children}</main>
      </div>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-lg border text-xs font-medium bg-white ${
                t.tone === 'error'
                  ? 'border-red-300 text-red-700'
                  : t.tone === 'success'
                  ? 'border-emerald-300 text-emerald-700'
                  : 'border-[#E9EAF0] text-[#111827]'
              }`}
            >
              <span>{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-gray-400 hover:text-gray-700"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
