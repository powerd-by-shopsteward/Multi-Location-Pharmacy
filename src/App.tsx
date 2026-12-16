import React, { useMemo, useState } from 'react';
import type { AppPage } from './types/erp';
import { ErpProvider, useErp } from './store/erpStore';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { Dashboard } from './pages/Dashboard';
import { PosPage } from './pages/PosPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { InventoryPage } from './pages/InventoryPage';
import { TransfersPage } from './pages/TransfersPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SuppliersCustomersPage } from './pages/SuppliersCustomersPage';
import { SettingsPage } from './pages/SettingsPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ProfitLossPage } from './pages/ProfitLossPage';
import { CrmPage } from './pages/CrmPage';

function ErpRouter() {
  const { session, authLoading, isAdminSession } = useErp();
  const [page, setPage] = useState<AppPage>('overview');
  const [globalSearch, setGlobalSearch] = useState('');
  const [pagePrefill, setPagePrefill] = useState<{
    page: AppPage;
    query: string;
    nonce: number;
  } | null>(null);

  const isGodownUser = session?.assignedLocationCode === 'GDN';

  const safePage: AppPage = useMemo(() => {
    if (
      isGodownUser &&
      (page === 'pos' || page === 'invoices' || page === 'crm' || page === 'expenses' || page === 'profit_loss')
    ) {
      return 'overview';
    }
    if (!isAdminSession && !isGodownUser && (page === 'purchases' || page === 'expenses' || page === 'profit_loss')) {
      return 'overview';
    }
    return page;
  }, [page, isAdminSession, isGodownUser]);

  const handleNavigateWithSearch = (targetPage: AppPage, query?: string) => {
    setPage(targetPage);
    if (query) {
      setPagePrefill({ page: targetPage, query, nonce: Date.now() });
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center text-xs font-medium text-[#6B7280]">
        Loading workspace...
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  return (
    <Layout
      activePage={safePage}
      onNavigate={setPage}
      onNavigateWithSearch={handleNavigateWithSearch}
      globalSearch={globalSearch}
      onGlobalSearchChange={setGlobalSearch}
    >
      {safePage === 'overview' && <Dashboard onNavigate={setPage} globalSearch={globalSearch} />}
      {safePage === 'pos' && <PosPage />}
      {safePage === 'purchases' && <PurchasesPage />}
      {safePage === 'inventory' && (
        <InventoryPage
          prefillSearch={pagePrefill?.page === 'inventory' ? pagePrefill : undefined}
        />
      )}
      {safePage === 'transfers' && <TransfersPage />}
      {safePage === 'invoices' && (
        <InvoicesPage
          prefillSearch={pagePrefill?.page === 'invoices' ? pagePrefill : undefined}
        />
      )}
      {safePage === 'crm' && (
        <CrmPage
          prefillSearch={pagePrefill?.page === 'crm' ? pagePrefill : undefined}
        />
      )}
      {safePage === 'reports' && <ReportsPage />}
      {safePage === 'profit_loss' && <ProfitLossPage />}
      {safePage === 'expenses' && (
        <ExpensesPage
          prefillSearch={pagePrefill?.page === 'expenses' ? pagePrefill : undefined}
        />
      )}
      {safePage === 'parties' && <SuppliersCustomersPage />}
      {safePage === 'settings' && <SettingsPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <ErpProvider>
      <ErpRouter />
    </ErpProvider>
  );
}
