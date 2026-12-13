import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth/context";
import { handleApiError } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { listAllLocalShops, setLocalShopStatus } from "@/lib/db/local-store";
import { logActivity } from "@/lib/db/repository";

const UpdateShopStatusSchema = z.object({
  shopId: z.string().min(1),
  status: z.enum(["active", "suspended", "deactivated"]),
});

export async function GET() {
  try {
    await requireAdminContext();
    const adminClient = createSupabaseAdminClient();

    if (adminClient) {
      const { data: shops, error } = await adminClient
        .from("shops")
        .select("*")
        .order("created_at", { ascending: false });

      if (!error && shops) {
        return NextResponse.json({
          dataSource: "supabase",
          shops: shops.map((s) => ({
            ...s,
            status: s.status || (s.is_active === false ? "deactivated" : "active"),
            is_active: s.is_active !== false,
          })),
        });
      }
    }

    const local = listAllLocalShops();
    return NextResponse.json({
      dataSource: "local_demo",
      shops: local.map((item) => ({
        ...item.shop,
        customerCount: item.customerCount,
        orderCount: item.orderCount,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const adminCtx = await requireAdminContext();
    const body = UpdateShopStatusSchema.parse(await req.json());
    const adminClient = createSupabaseAdminClient();

    if (adminClient) {
      const { data, error } = await adminClient
        .from("shops")
        .update({
          status: body.status,
          is_active: body.status === "active",
          updated_at: new Date().toISOString(),
        })
        .eq("id", body.shopId)
        .select("*")
        .maybeSingle();

      if (!error && data) {
        await adminClient.from("activity_logs").insert({
          shop_id: body.shopId,
          actor_user_id: adminCtx.userId,
          action_type: "admin.shop_status_changed",
          entity_type: "shop",
          entity_id: body.shopId,
          summary: `Admin (${adminCtx.userEmail}) set shop status to ${body.status}`,
        });
        return NextResponse.json({ shop: data });
      }
    }

    const updated = setLocalShopStatus(body.shopId, body.status);
    if (!updated) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }
    await logActivity(body.shopId, {
      actorUserId: adminCtx.userId,
      actionType: "admin.shop_status_changed",
      entityType: "shop",
      entityId: body.shopId,
      summary: `Admin (${adminCtx.userEmail}) set shop "${updated.name}" status to ${body.status}`,
    });
    return NextResponse.json({ shop: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
