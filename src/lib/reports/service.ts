import { businessDate } from "@/lib/business-date";
import {
  listActivityLogs,
  listExpenses,
  listInvoices,
  listOrders,
  listPayments,
  listProducts,
} from "@/lib/db/repository";
import {
  listCustomersWithAdvances,
  listPurchases,
  listReturns,
  listSuppliers,
} from "@/lib/db/erp-repository";

function inDateRange(dateValue: string | null | undefined, fromDate?: string, toDate?: string): boolean {
  if (!fromDate && !toDate) return true;
  const d = businessDate(dateValue || "");
  if (!d) return false;
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
}

export async function getDashboardSummary(
  shopId: string,
  opts?: { fromDate?: string; toDate?: string }
) {
  const fromDate = opts?.fromDate?.trim() || undefined;
  const toDate = opts?.toDate?.trim() || undefined;
  const [customers, products, orders, invoices, payments, expenses, returns, purchases, suppliers, activityLogs] =
    await Promise.all([
      listCustomersWithAdvances(shopId),
      listProducts(shopId),
      listOrders(shopId),
      listInvoices(shopId),
      listPayments(shopId),
      listExpenses(shopId),
      listReturns(shopId),
      listPurchases(shopId),
      listSuppliers(shopId),
      listActivityLogs(shopId, 15),
    ]);

  const today = businessDate();

  const activeInvoices = invoices.filter(
    (i) =>
      i.status !== "cancelled" &&
      i.status !== "void" &&
      i.status !== "draft" &&
      inDateRange(i.invoice_date || i.created_at, fromDate, toDate)
  );
  const todaysInvoices = activeInvoices.filter((i) => businessDate(i.invoice_date || i.created_at) === today);
  const todaysOrders = orders.filter(
    (o) =>
      businessDate(o.created_at) === today &&
      o.status !== "cancelled" &&
      inDateRange(o.created_at, fromDate, toDate)
  );

  const todaysSales = Number(
    (todaysInvoices.length > 0
      ? todaysInvoices.reduce((sum, i) => sum + Number(i.total_amount), 0)
      : todaysOrders.reduce((sum, o) => sum + Number(o.total_amount), 0)
    ).toFixed(2)
  );

  const totalRevenue = Number(
    activeInvoices.reduce((sum, i) => sum + Number(i.total_amount), 0).toFixed(2)
  );

  const totalOutstanding = Number(
    customers.reduce((sum, c) => sum + c.outstanding_balance, 0).toFixed(2)
  );

  const totalAdvances = Number(
    customers.reduce((sum, c) => sum + (c.advance_balance ?? 0), 0).toFixed(2)
  );

  const totalReturns = Number(
    returns
      .filter((r) => r.status === "accepted" && inDateRange(r.created_at, fromDate, toDate))
      .reduce((sum, r) => sum + r.total_amount, 0)
      .toFixed(2)
  );

  const totalPurchases = Number(
    purchases
      .filter((p) => inDateRange(p.purchase_date || p.created_at, fromDate, toDate))
      .reduce((sum, p) => sum + p.total_amount, 0)
      .toFixed(2)
  );

  const totalSupplierDues = Number(
    suppliers.reduce((sum, s) => sum + (s.outstanding_balance ?? 0), 0).toFixed(2)
  );

  const inventoryValuation = Number(
    products
      .filter((p) => p.is_active)
      .reduce((sum, p) => sum + p.stock_qty * (p.cost_price > 0 ? p.cost_price : p.price), 0)
      .toFixed(2)
  );

  const customersWithDues = customers
    .filter((c) => c.outstanding_balance > 0)
    .sort((a, b) => b.outstanding_balance - a.outstanding_balance);

  const topCustomers = [...customers]
    .sort((a, b) => b.total_billed - a.total_billed)
    .slice(0, 10);

  const lowStockProducts = products.filter(
    (p) => p.is_active && p.stock_qty <= p.low_stock_threshold
  );

  const overdueDeliveries = orders.filter(o => o.status !== "cancelled" &&
    (o.delivery_status === "pending" || o.delivery_status === "scheduled") &&
    o.delivery_date && o.delivery_date < today);
  const todaysDeliveries = orders.filter(
    (o) =>
      o.status !== "cancelled" &&
      o.delivery_status !== "delivered" && o.delivery_status !== "pickup" &&
      (o.delivery_date === today || !o.delivery_date)
  );

  const todaysCollections = customersWithDues.map((c) => ({
    customerId: c.id,
    customerName: c.name,
    phone: c.phone,
    outstandingBalance: c.outstanding_balance,
    totalBilled: c.total_billed,
    totalPaid: c.total_paid,
  }));

  const todaysPaymentsReceived = Number(
    payments
      .filter((p) => businessDate(p.paid_at) === today)
      .reduce((sum, p) => sum + (p.is_reversal ? -Number(p.amount) : Number(p.amount)), 0)
      .toFixed(2)
  );

  const totalPaymentsReceived = Number(
    payments
      .filter((p) => inDateRange(p.paid_at, fromDate, toDate))
      .reduce((sum, p) => sum + (p.is_reversal ? -Number(p.amount) : Number(p.amount)), 0)
      .toFixed(2)
  );

  const totalExpenses = Number(
    expenses
      .filter((e) => e.status !== "reversed" && inDateRange(e.expense_date || e.created_at, fromDate, toDate))
      .reduce((sum, e) => sum + e.amount, 0)
      .toFixed(2)
  );

  return {
    today,
    dateRange: fromDate || toDate ? { fromDate: fromDate || null, toDate: toDate || null } : null,
    kpis: {
      todaysSales,
      todaysOrderCount: Math.max(todaysOrders.length, todaysInvoices.length),
      todaysPaymentsReceived,
      totalRevenue,
      totalPaymentsReceived,
      totalOutstanding,
      totalAdvances,
      totalReturns,
      totalPurchases,
      totalSupplierDues,
      inventoryValuation,
      customersWithDuesCount: customersWithDues.length,
      lowStockCount: lowStockProducts.length,
      pendingDeliveriesCount: todaysDeliveries.length + overdueDeliveries.length,
      totalExpenses,
      totalInvoices: activeInvoices.length,
    },
    customersWithDues,
    topCustomers,
    lowStockProducts,
    overdueDeliveries,
    todaysDeliveries,
    todaysCollections,
    recentActivity: activityLogs,
  };
}
