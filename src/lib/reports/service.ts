import {
  listActivityLogs,
  listCustomers,
  listExpenses,
  listInvoices,
  listOrders,
  listPayments,
  listProducts,
} from "@/lib/db/repository";

export async function getDashboardSummary(shopId: string) {
  const [customers, products, orders, invoices, payments, expenses, activityLogs] =
    await Promise.all([
      listCustomers(shopId),
      listProducts(shopId),
      listOrders(shopId),
      listInvoices(shopId),
      listPayments(shopId),
      listExpenses(shopId),
      listActivityLogs(shopId, 15),
    ]);

  const today = new Date().toISOString().slice(0, 10);

  const todaysOrders = orders.filter((o) => o.created_at.slice(0, 10) === today && o.status !== "cancelled");
  const todaysSales = Number(
    todaysOrders.reduce((sum, o) => sum + o.total_amount, 0).toFixed(2)
  );

  const totalOutstanding = Number(
    customers.reduce((sum, c) => sum + c.outstanding_balance, 0).toFixed(2)
  );

  const customersWithDues = customers
    .filter((c) => c.outstanding_balance > 0)
    .sort((a, b) => b.outstanding_balance - a.outstanding_balance);

  const lowStockProducts = products.filter(
    (p) => p.is_active && p.stock_qty <= p.low_stock_threshold
  );

  const todaysDeliveries = orders.filter(
    (o) =>
      o.status !== "cancelled" &&
      o.delivery_status !== "delivered" &&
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
      .filter((p) => p.paid_at.slice(0, 10) === today)
      .reduce((sum, p) => sum + p.amount, 0)
      .toFixed(2)
  );

  const totalExpenses = Number(
    expenses.reduce((sum, e) => sum + e.amount, 0).toFixed(2)
  );

  return {
    today,
    kpis: {
      todaysSales,
      todaysOrderCount: todaysOrders.length,
      todaysPaymentsReceived,
      totalOutstanding,
      customersWithDuesCount: customersWithDues.length,
      lowStockCount: lowStockProducts.length,
      pendingDeliveriesCount: todaysDeliveries.length,
      totalExpenses,
      totalInvoices: invoices.length,
    },
    customersWithDues,
    lowStockProducts,
    todaysDeliveries,
    todaysCollections,
    recentActivity: activityLogs,
  };
}
