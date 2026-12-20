"use client";
import { useSessionSync, signOutEveryTab } from "@/lib/auth/session-sync";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Boxes,
  CalendarCheck,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  RotateCcw,
  Settings,
  ShoppingBag,
  Sparkles,
  Store,
  Truck,
  Users,
  X,
} from "lucide-react";
import { DhandlyLogo } from "@/components/DhandlyLogo";
import { LanguageProvider, useLanguage } from "@/lib/i18n/context";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/i18n/translations";
import { ChatAssistant } from "@/components/ChatAssistant";
import {
  ProInvoicesModule,
  ReturnsModule,
  SuppliersPurchasesModule,
} from "@/components/ErpModules";
import {
  CustomersModule,
  DailyOpsModule,
  ExpensesModule,
  InventoryModule,
  OrdersModule,
  PaymentsModule,
  ProductsModule,
  ReportsModule,
  SettingsModule,
  type SectionKey,
} from "@/components/StructuredModules";
import type { ActivityLog, CustomerWithBalance, Order, Product, Shop } from "@/lib/types";
import type { IntegrationStatus } from "@/lib/env";

interface DashboardData {
  shop: Shop;
  user: { id: string; email: string; role: string };
  mode: "supabase" | "local_demo";
  integrations: IntegrationStatus;
  summary: {
    kpis: {
      todaysSales: number;
      todaysOrderCount: number;
      todaysPaymentsReceived: number;
      totalOutstanding: number;
      customersWithDuesCount: number;
      lowStockCount: number;
      pendingDeliveriesCount: number;
      totalExpenses: number;
      totalInvoices: number;
    };
    customersWithDues: CustomerWithBalance[];
    lowStockProducts: Product[];
    overdueDeliveries: Order[];
    todaysDeliveries: Order[];
    todaysCollections: Array<{
      customerId: string;
      customerName: string;
      phone: string | null;
      outstandingBalance: number;
    }>;
    recentActivity: ActivityLog[];
  };
}

const NAV_ITEMS: Array<{ key: SectionKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "overview", label: "Overview", icon: LayoutDashboard },
  { key: "assistant", label: "AI Assistant", icon: Sparkles },
  { key: "customers", label: "Customers", icon: Users },
  { key: "products", label: "Products", icon: Package },
  { key: "orders", label: "Orders", icon: ShoppingBag },
  { key: "invoices", label: "Invoices", icon: FileText },
  { key: "payments", label: "Digital Khata", icon: BookOpen },
  { key: "returns", label: "Returns", icon: RotateCcw },
  { key: "inventory", label: "Inventory", icon: Boxes },
  { key: "suppliers", label: "Suppliers", icon: Truck },
  { key: "expenses", label: "Expenses", icon: Receipt },
  { key: "daily", label: "Daily Ops", icon: CalendarCheck },
  { key: "reports", label: "Reports", icon: BarChart3 },
  { key: "settings", label: "Settings", icon: Settings },
];

function formatInr(val: number) {
  return `₹${val.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function DhandlyWorkspace() {
  return (
    <LanguageProvider>
      <DhandlyWorkspaceInner />
    </LanguageProvider>
  );
}

function DhandlyWorkspaceInner() {
  useSessionSync();
  const { language, setLanguage, t } = useLanguage();
  const navLabel = (key: SectionKey, fallback: string): string => {
    const map: Record<SectionKey, string> = {
      overview: t.nav.overview,
      assistant: t.nav.assistant,
      customers: t.nav.customers,
      products: t.nav.products,
      orders: t.nav.orders,
      invoices: t.nav.invoices,
      payments: t.nav.payments,
      returns: t.nav.returns,
      inventory: t.nav.inventory,
      suppliers: t.nav.suppliers,
      expenses: t.nav.expenses,
      daily: t.nav.dailyOps,
      reports: t.nav.reports,
      settings: t.nav.settings,
    };
    return map[key] || fallback;
  };
  const [section, setSection] = useState<SectionKey>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const notify = useCallback((msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4500);
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/dashboard");
      const json = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        throw new Error(json.error || "Failed to load workspace");
      }
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspace");
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50">
        <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-6 space-y-3">
          <DhandlyLogo />
          <h1 className="text-base font-semibold text-slate-900">Workspace Configuration Needed</h1>
          <p className="text-xs text-red-700 leading-relaxed">{error}</p>
          <a
            href="/login"
            className="inline-block rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white"
          >
            Go to Sign In
          </a>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        Loading DHANDLY workspace...
      </div>
    );
  }

  const { shop, summary, integrations, mode } = data;
  const accountControls = (id: string) => (<>
          <div className="mb-2">
            <label htmlFor={id} className="sr-only">
              {t.common.selectLanguage}
            </label>
            <select
              id={id}
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={signOutEveryTab}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t.nav.logout}
          </button>
  </>);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col border-r border-slate-200 bg-white">
        <div className="h-14 flex items-center px-4 border-b border-slate-200">
          <DhandlyLogo />
        </div>
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-teal-50 text-teal-800 border border-teal-200/70"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{navLabel(item.key, item.label)}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-slate-200 text-[11px] text-slate-500 space-y-2">
          <div>
            <div className="font-medium text-slate-700 truncate">{shop.name}</div>
            <div>
              {t.dashboard.modeLabel}:{" "}
              <span className={mode === "supabase" ? "text-emerald-700 font-medium" : "text-amber-700 font-medium"}>
                {mode === "supabase" ? t.dashboard.modeSupabase : t.dashboard.modeDemo}
              </span>
            </div>
          </div>
          {accountControls("dhandly-lang-select")}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200">
              <DhandlyLogo />
              <button type="button" onClick={() => setMobileNavOpen(false)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setSection(item.key);
                      setMobileNavOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium ${
                      section === item.key ? "bg-teal-50 text-teal-800" : "text-slate-600"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{navLabel(item.key, item.label)}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t p-3">{accountControls("mobile-lang")}</div>
          </div>
          <div className="flex-1 bg-slate-900/30" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 border-b border-slate-200 bg-white px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="md:hidden rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-xs">
              <Store className="h-4 w-4 text-teal-700" />
              <span className="font-semibold text-slate-900">{shop.name}</span>
              <span className="hidden sm:inline text-slate-400">|</span>
              <span className="hidden sm:inline text-slate-500">{t.dashboard.tagline}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px]">
            <span
              className={`rounded-full px-2.5 py-0.5 font-medium ${
                integrations.geniffyConfigured
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}
            >
              Geniffy: {integrations.geniffyConfigured ? t.dashboard.active : t.dashboard.noKey}
            </span>
            <span
              className={`hidden sm:inline-block rounded-full px-2.5 py-0.5 font-medium ${
                integrations.aiConfigured
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-amber-50 text-amber-700 border border-amber-200"
              }`}
            >
              AI: {integrations.aiConfigured ? integrations.aiProvider : t.dashboard.noKey}
            </span>
          </div>
        </header>

        {/* Notification Toast */}
        {toast && (
          <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-xs text-white shadow-lg">
            {toast.msg}
          </div>
        )}

        {/* Workspace Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-6">
          {section === "overview" && (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">{t.dashboard.todaysSales}</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                    {formatInr(summary.kpis.todaysSales)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {summary.kpis.todaysOrderCount} {t.dashboard.ordersTodaySuffix}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">{t.dashboard.totalOutstanding}</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-amber-700">
                    {formatInr(summary.kpis.totalOutstanding)}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {summary.kpis.customersWithDuesCount} {t.dashboard.customersPendingSuffix}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">{t.dashboard.pendingDeliveries}</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                    {summary.kpis.pendingDeliveriesCount}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{t.dashboard.scheduledDispatches}</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">{t.dashboard.lowStock}</div>
                  <div className="mt-1 text-xl font-bold tabular-nums text-red-700">
                    {summary.kpis.lowStockCount}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{t.dashboard.needsRestocking}</div>
                </div>
              </div>

              {/* Central Chat-First Control Centre + Operational Sidebar */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2">
                  <ChatAssistant onDataChanged={loadDashboard} onNotify={notify} />
                </div>

                <div className="space-y-4">
                  {/* Pending Collections */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">{t.dashboard.paymentsToCollect}</h3>
                      <button
                        type="button"
                        onClick={() => setSection("daily")}
                        className="text-[11px] font-medium text-teal-700 hover:underline"
                      >
                        {t.dashboard.viewAll}
                      </button>
                    </div>
                    {summary.todaysCollections.length === 0 ? (
                      <p className="text-xs text-slate-400">{t.dashboard.noPendingCollections}</p>
                    ) : (
                      <div className="space-y-2">
                        {summary.todaysCollections.slice(0, 4).map((c) => (
                          <div
                            key={c.customerId}
                            className="flex items-center justify-between text-xs rounded-lg bg-amber-50/50 border border-amber-200/60 px-3 py-2"
                          >
                            <span className="font-medium text-slate-800">{c.customerName}</span>
                            <span className="tabular-nums font-semibold text-amber-800">
                              {formatInr(c.outstandingBalance)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Low Stock */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      {t.dashboard.lowStockAlerts}
                    </h3>
                    {summary.lowStockProducts.length === 0 ? (
                      <p className="text-xs text-slate-400">{t.dashboard.allWellStocked}</p>
                    ) : (
                      summary.lowStockProducts.map((p) => (
                        <div key={p.id} className="flex items-center justify-between text-xs py-1">
                          <span className="text-slate-700">{p.name}</span>
                          <span className="font-medium text-red-700 tabular-nums">
                            {p.stock_qty} {p.unit}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Recent Activity */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-900">{t.dashboard.recentActivity}</h3>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {summary.recentActivity.slice(0, 6).map((a) => (
                        <div key={a.id} className="text-xs border-l-2 border-teal-600 pl-2.5 py-0.5">
                          <div className="text-slate-700">{a.summary}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {section === "assistant" && (
            <ChatAssistant onDataChanged={loadDashboard} onNotify={notify} />
          )}
          {section === "customers" && (
            <CustomersModule onNotify={notify} onRefresh={loadDashboard} />
          )}
          {section === "products" && (
            <ProductsModule onNotify={notify} onRefresh={loadDashboard} />
          )}
          {section === "orders" && <OrdersModule />}
          {section === "invoices" && (
            <ProInvoicesModule onNotify={notify} onRefresh={loadDashboard} />
          )}
          {section === "payments" && (
            <PaymentsModule onNotify={notify} onRefresh={loadDashboard} />
          )}
          {section === "returns" && (
            <ReturnsModule onNotify={notify} onRefresh={loadDashboard} />
          )}
          {section === "inventory" && <InventoryModule />}
          {section === "suppliers" && (
            <SuppliersPurchasesModule onNotify={notify} onRefresh={loadDashboard} />
          )}
          {section === "expenses" && (
            <ExpensesModule onNotify={notify} onRefresh={loadDashboard} />
          )}
          {section === "daily" && (
            <DailyOpsModule
              overdue={summary.overdueDeliveries}
              deliveries={summary.todaysDeliveries}
              collections={summary.todaysCollections}
              onNotify={notify}
            />
          )}
          {section === "reports" && <ReportsModule kpis={summary.kpis} />}
          {section === "settings" && (
            <div className="space-y-3">
              <p className="break-all text-sm">{data.user.email} · {data.user.role} · {shop.name}</p>
              <SettingsModule shop={shop} integrations={integrations} onNotify={notify} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
