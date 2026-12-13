import { getIntegrationStatus } from "@/lib/env";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";
import { DEMO_SHOP_ID, DEMO_USER_ID, getOrCreateShopDataset } from "@/lib/db/local-store";
import { DhandlyError } from "@/lib/db/repository";
import type { Shop } from "@/lib/types";

export interface ShopContext {
  userId: string;
  userEmail: string;
  shop: Shop;
  role: "owner" | "manager" | "staff";
  mode: "supabase" | "local_demo";
}

export async function requireShopContext(requestedShopId?: string | null): Promise<ShopContext> {
  const status = getIntegrationStatus();

  if (!status.supabaseConfigured) {
    if (status.localDemoEnabled || process.env.NODE_ENV === "test") {
      const targetShopId = requestedShopId || DEMO_SHOP_ID;
      const ds = getOrCreateShopDataset(targetShopId);
      return {
        userId: DEMO_USER_ID,
        userEmail: "owner@maatara.demo",
        shop: ds.shop,
        role: "owner",
        mode: "local_demo",
      };
    }
    throw new DhandlyError(
      "Authentication requires Supabase configuration or DHANDLY_ALLOW_LOCAL_DEMO=true.",
      "UNAUTHORIZED"
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    throw new DhandlyError("Supabase client unavailable", "CONFIG_ERROR");
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new DhandlyError("Please sign in to access your shop.", "UNAUTHORIZED");
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    throw new DhandlyError("Supabase service role key missing", "CONFIG_ERROR");
  }

  // Resolve shop membership for the authenticated user
  let membershipQuery = admin
    .from("shop_members")
    .select("shop_id, role, shops(*)")
    .eq("user_id", user.id);

  if (requestedShopId) {
    membershipQuery = membershipQuery.eq("shop_id", requestedShopId);
  }

  const { data: memberships, error: memError } = await membershipQuery.limit(1);
  if (memError) {
    throw new DhandlyError(memError.message, "FORBIDDEN");
  }

  if (!memberships || memberships.length === 0) {
    if (requestedShopId) {
      throw new DhandlyError("You do not have access to this shop.", "FORBIDDEN");
    }
    // Auto-provision default shop for newly signed-up owner
    const slug = `shop-${user.id.slice(0, 8)}`;
    const shopName = user.user_metadata?.shop_name || "My Neighbourhood Store";
    const { data: newShop, error: shopErr } = await admin
      .from("shops")
      .insert({
        name: shopName,
        slug,
        owner_id: user.id,
        currency: "INR",
        geniffy_space_id: `shop_${slug}`,
      })
      .select("*")
      .single();

    if (shopErr || !newShop) {
      throw new DhandlyError(shopErr?.message || "Failed to provision shop", "CONFIG_ERROR");
    }

    await admin.from("shop_members").insert({
      shop_id: newShop.id,
      user_id: user.id,
      role: "owner",
    });

    await admin.from("business_settings").insert({
      shop_id: newShop.id,
      invoice_prefix: "DHN",
    });

    return {
      userId: user.id,
      userEmail: user.email || "",
      shop: newShop,
      role: "owner",
      mode: "supabase",
    };
  }

  const membership = memberships[0];
  const shop = membership.shops as unknown as Shop;

  return {
    userId: user.id,
    userEmail: user.email || "",
    shop,
    role: membership.role as "owner" | "manager" | "staff",
    mode: "supabase",
  };
}
