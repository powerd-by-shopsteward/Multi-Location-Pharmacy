import React, { Component, useMemo, useState } from 'react';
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

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center p-6">
          <div className="bg-white border border-[#E9EAF0] rounded-2xl p-6 max-w-md w-full space-y-3 text-xs">
            <h1 className="text-base font-bold text-[#111827]">Unable to load MediStore ERP</h1>
            <p className="text-[#6B7280]">{this.state.message}</p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-[#5B5BD6] text-white font-semibold"
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('medistore_erp_state_v1');
                  window.location.reload();
                }}
                className="px-4 py-2 rounded-xl border border-[#E9EAF0] text-[#4B5563] font-medium"
              >
                Reset Local Cache
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ErpProvider>
        <ErpRouter />
      </ErpProvider>
    </AppErrorBoundary>
  );
}
