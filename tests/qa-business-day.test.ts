import { expect, it } from "vitest";
import { businessDate } from "@/lib/business-date";
import { getDashboardSummary } from "@/lib/reports/service";
import { DEMO_SHOP_ID, getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";

it("keeps calendar dates intact and changes business day at Indian midnight", () => {
  expect(businessDate("2026-12-19T18:29:59Z")).toBe("2026-12-19");
  expect(businessDate("2026-12-19T18:30:00Z")).toBe("2026-12-20");
  expect(businessDate("2026-12-20T01:30:00+05:30")).toBe("2026-12-20");
  expect(businessDate("2026-12-20")).toBe("2026-12-20");
});

it("separates overdue orders from today's and completed deliveries", async () => {
  resetLocalDemoStore();
  const ds = getOrCreateShopDataset(DEMO_SHOP_ID);
  const order = ds.orders[0];
  order.status = "confirmed";
  order.delivery_status = "scheduled";
  order.delivery_date = "2020-01-01";
  const summary = await getDashboardSummary(DEMO_SHOP_ID);
  expect(summary.overdueDeliveries).toContainEqual(expect.objectContaining({id:order.id}));
  expect(summary.todaysDeliveries.some(o => o.id === order.id)).toBe(false);
  order.delivery_status = "delivered";
  expect((await getDashboardSummary(DEMO_SHOP_ID)).overdueDeliveries.some(o => o.id === order.id)).toBe(false);
});
