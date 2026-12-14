"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Database,
  LogOut,
  Server,
  Settings,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { DhandlyLogo } from "@/components/DhandlyLogo";

type AdminSection = "overview" | "shops" | "users" | "logs" | "health" | "settings";

interface OverviewResponse {
  admin: { id: string; email: string };
  dataSource: "supabase" | "local_demo";
  stats: {
    totalShops: number;
    activeShops: number;
    totalShopOwners: number;
    totalAuthUsers: number;
    totalCustomers: number;
    totalOrders: number;
    totalInvoices: number;
  };
  health: {
    database: { connected: boolean; status: string };
    supabaseAuth: { connected: boolean; status: string };
    geniffy: { connected: boolean; plan: string | null; status: string };
    aiProvider: { configured: boolean; provider: string; model: string };
  };
  activityLogs: Array<{
    id: string;
    shop_id: string;
    action_type: string;
    entity_type: string;
    summary: string;
    created_at: string;
  }>;
  appConfig: {
    appName: string;
    appUrl: string;
    localDemoEnabled: boolean;
  };
}

interface AdminShop {
  id: string;
  name: string;
  slug: string;
  geniffy_space_id: string;
  status: "active" | "suspended" | "deactivated";
  is_active: boolean;
  created_at: string;
}

interface AdminUser {
  id: string;
  email: string;
  role: string;
  shopName: string;
  emailConfirmed: boolean;
  lastSignInAt: string | null;
  createdAt: string;
}

const ADMIN_NAV: Array<{
  key: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "overview", label: "Platform Overview", icon: Server },
  { key: "shops", label: "Shop Management", icon: Store },
  { key: "users", label: "User Management", icon: Users },
  { key: "logs", label: "Platform Activity Logs", icon: Activity },
  { key: "health", label: "System Health", icon: Database },
  { key: "settings", label: "Application Settings", icon: Settings },
];

export function AdminConsole() {
  const [section, setSection] = useState<AdminSection>("overview");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [shops, setShops] = useState<AdminShop[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const ovRes = await fetch("/api/admin/overview");
      const ovJson = await ovRes.json();
      if (!ovRes.ok) {
        if (ovRes.status === 401) {
          window.location.href = "/login";
          return;
        }
        setError({ status: ovRes.status, message: ovJson.error || "Access denied" });
        return;
      }
      setOverview(ovJson);
      setError(null);

      const [sRes, uRes] = await Promise.all([
        fetch("/api/admin/shops"),
        fetch("/api/admin/users"),
      ]);
      if (sRes.ok) setShops((await sRes.json()).shops || []);
      if (uRes.ok) setUsers((await uRes.json()).users || []);
    } catch (err) {
      setError({ status: 500, message: err instanceof Error ? err.message : "Failed to load admin console" });
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function updateShopStatus(shopId: string, status: "active" | "suspended" | "deactivated") {
    const res = await fetch("/api/admin/shops", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ shopId, status }),
    });
    if (res.ok) {
      setToast(`Shop status updated to ${status}`);
      setTimeout(() => setToast(null), 3500);
      await loadAll();
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full rounded-xl border border-red-200 bg-white p-6 space-y-3">
          <DhandlyLogo />
          <div className="flex items-center gap-2 text-red-700 font-semibold text-sm pt-2">
            <ShieldCheck className="h-4 w-4" />
            <span>{error.status === 403 ? "403 Forbidden — Admin Access Required" : "Admin Error"}</span>
          </div>
          <p className="text-xs text-slate-600">{error.message}</p>
          <div className="flex gap-2 pt-1">
            <Link href="/app" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white">
              Go to Shop Dashboard
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-xs text-slate-500">
        Verifying admin session &amp; loading platform telemetry...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Sidebar */}
      <aside className="w-64 border-r border-slate-200 bg-slate-900 text-slate-100 flex flex-col">
        <div className="h-14 flex items-center justify-between px-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-600 text-white font-bold text-xs">
              D
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight">DHANDLY</div>
              <div className="text-[10px] text-teal-400 uppercase tracking-wider">Platform Admin</div>
            </div>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            const active = section === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setSection(item.key)}
                className={`w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? "bg-teal-700 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-2">
          <div className="truncate">{overview.admin.email}</div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 border-b border-slate-200 bg-white px-6 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <ShieldCheck className="h-4 w-4 text-teal-700" />
            <span>DHANDLY Platform Administration</span>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
            Data Source: {overview.dataSource === "supabase" ? "Supabase PostgreSQL" : "Local Store (DB not migrated)"}
          </span>
        </header>

        {toast && (
          <div className="fixed bottom-4 right-4 z-50 rounded-xl bg-slate-900 px-4 py-2.5 text-xs text-white shadow-lg">
            {toast}
          </div>
        )}

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-6">
          {section === "overview" && (
            <>
              <div>
                <h1 className="text-lg font-semibold text-slate-900">Platform Overview</h1>
                <p className="text-xs text-slate-500">
                  Real-time platform metrics across registered shops, users, and integrations.
                </p>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Registered Shops</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums">{overview.stats.totalShops}</div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">{overview.stats.activeShops} active</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Shop Owners</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums">{overview.stats.totalShopOwners}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{overview.stats.totalAuthUsers} auth users</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Total Customers</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums">{overview.stats.totalCustomers}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Across all shops</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="text-xs text-slate-500">Orders &amp; Invoices</div>
                  <div className="mt-1 text-2xl font-bold tabular-nums">{overview.stats.totalOrders}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{overview.stats.totalInvoices} invoices</div>
                </div>
              </div>
            </>
          )}

          {section === "shops" && (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-semibold text-slate-900">Shop Management</h1>
                <p className="text-xs text-slate-500">Activate, suspend, or deactivate registered shops.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Shop Name</th>
                      <th className="px-4 py-2.5 font-medium">Geniffy Space</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shops.map((s) => (
                      <tr key={s.id}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{s.name}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">{s.geniffy_space_id}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              s.status === "active"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right space-x-2">
                          {s.status !== "active" ? (
                            <button
                              type="button"
                              onClick={() => updateShopStatus(s.id, "active")}
                              className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] text-emerald-800 hover:bg-emerald-100"
                            >
                              Activate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateShopStatus(s.id, "deactivated")}
                              className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-800 hover:bg-red-100"
                            >
                              Deactivate
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === "users" && (
            <div className="space-y-4">
              <div>
                <h1 className="text-lg font-semibold text-slate-900">User Management</h1>
                <p className="text-xs text-slate-500">Registered Supabase Auth accounts and assigned platform roles.</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Email</th>
                      <th className="px-4 py-2.5 font-medium">Role</th>
                      <th className="px-4 py-2.5 font-medium">Shop</th>
                      <th className="px-4 py-2.5 font-medium">Confirmed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5 font-medium text-slate-900">{u.email}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              u.role === "admin"
                                ? "bg-purple-100 text-purple-800"
                                : "bg-teal-100 text-teal-800"
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600">{u.shopName}</td>
                        <td className="px-4 py-2.5">{u.emailConfirmed ? "Yes" : "No"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === "logs" && (
            <div className="space-y-4">
              <h1 className="text-lg font-semibold text-slate-900">Platform Activity &amp; Audit Logs</h1>
              <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
                {overview.activityLogs.map((log) => (
                  <div key={log.id} className="px-4 py-3 text-xs flex items-center justify-between gap-4">
                    <div>
                      <span className="font-mono text-[10px] uppercase text-slate-400 mr-2">
                        [{log.action_type}]
                      </span>
                      <span className="text-slate-800">{log.summary}</span>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {new Date(log.created_at).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === "health" && (
            <div className="space-y-4 max-w-2xl">
              <h1 className="text-lg font-semibold text-slate-900">System Health</h1>
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                {[
                  {
                    label: "PostgreSQL Database",
                    ok: overview.health.database.connected,
                    detail: overview.health.database.status,
                  },
                  {
                    label: "Supabase Authentication",
                    ok: overview.health.supabaseAuth.connected,
                    detail: overview.health.supabaseAuth.status,
                  },
                  {
                    label: "Geniffy Memory API",
                    ok: overview.health.geniffy.connected,
                    detail: overview.health.geniffy.status,
                  },
                  {
                    label: `AI Provider (${overview.health.aiProvider.provider})`,
                    ok: overview.health.aiProvider.configured,
                    detail: overview.health.aiProvider.model,
                  },
                ].map((item) => (
                  <div key={item.label} className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <div className="font-medium text-slate-900">{item.label}</div>
                      <div className="text-[11px] text-slate-500">{item.detail}</div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                        item.ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {item.ok ? <CheckCircle2 className="h-3 w-3" /> : <AlertCircle className="h-3 w-3" />}
                      {item.ok ? "Healthy" : "Attention"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === "settings" && (
            <div className="space-y-4 max-w-2xl">
              <h1 className="text-lg font-semibold text-slate-900">Application Configuration</h1>
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Application Name</span>
                  <span className="font-medium">{overview.appConfig.appName}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Application URL</span>
                  <span className="font-mono">{overview.appConfig.appUrl}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Local Synthetic Demo Fallback</span>
                  <span className="font-medium">{overview.appConfig.localDemoEnabled ? "Enabled" : "Disabled"}</span>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
