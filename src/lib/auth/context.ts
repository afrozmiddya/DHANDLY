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

export interface AdminContext {
  userId: string;
  userEmail: string;
  role: "admin";
  mode: "supabase" | "local_demo";
}

export function requireShopRole(
  ctx: Pick<ShopContext, "role">,
  allowedRoles: Array<ShopContext["role"]>
): void {
  if (!allowedRoles.includes(ctx.role)) {
    throw new DhandlyError(
      `Forbidden: requires ${allowedRoles.join(" or ")} role (current role: ${ctx.role}).`,
      "FORBIDDEN"
    );
  }
}

function isMissingSchemaError(message?: string): boolean {
  if (!message) return false;
  return (
    message.includes("schema cache") ||
    message.includes("does not exist") ||
    message.includes("relation")
  );
}

export async function requireAdminContext(): Promise<AdminContext> {
  const status = getIntegrationStatus();

  if (!status.supabaseConfigured) {
    if (process.env.NODE_ENV === "test") {
      return {
        userId: DEMO_USER_ID,
        userEmail: "afrozmiddya573@gmail.com",
        role: "admin",
        mode: "local_demo",
      };
    }
    throw new DhandlyError("Authentication requires Supabase configuration.", "UNAUTHORIZED");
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
    throw new DhandlyError("Please sign in to access the admin console.", "UNAUTHORIZED");
  }

  // Strictly check app_metadata.role (immutable by end-users; only service_role can set it)
  const appRole = user.app_metadata?.role;
  if (appRole !== "admin") {
    const admin = createSupabaseAdminClient();
    if (admin) {
      const { data: adminRow, error: lookupError } = await admin
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (lookupError) throw new DhandlyError("Cannot verify platform role.", "SERVICE_UNAVAILABLE");
      if (adminRow) {
        return {
          userId: user.id,
          userEmail: user.email || "",
          role: "admin",
          mode: "supabase",
        };
      }
    }
    if (!admin) throw new DhandlyError("Cannot verify platform role.", "SERVICE_UNAVAILABLE");
    throw new DhandlyError("Forbidden: Admin privileges required.", "FORBIDDEN");
  }

  return {
    userId: user.id,
    userEmail: user.email || "",
    role: "admin",
    mode: "supabase",
  };
}

export async function requireShopContext(requestedShopId?: string | null): Promise<ShopContext> {
  const status = getIntegrationStatus();

  if (!status.supabaseConfigured) {
    if (status.localDemoEnabled || process.env.NODE_ENV === "test") {
      const targetShopId = requestedShopId || DEMO_SHOP_ID;
      const ds = getOrCreateShopDataset(targetShopId);
      if (ds.shop.is_active === false || ds.shop.status === "deactivated") {
        throw new DhandlyError("This shop account has been deactivated by an administrator.", "FORBIDDEN");
      }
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

  let membershipQuery = admin
    .from("shop_members")
    .select("shop_id, role, shops(*)")
    .eq("user_id", user.id);

  if (requestedShopId) {
    membershipQuery = membershipQuery.eq("shop_id", requestedShopId);
  }

  const { data: memberships, error: memError } = await membershipQuery.limit(1);

  if (memError) {
    // If Supabase Auth succeeded but DB tables haven't been migrated yet and local demo is enabled,
    // bind the authenticated user to an isolated local shop dataset while preserving real Auth.
    if (isMissingSchemaError(memError.message) && status.localDemoEnabled) {
      (globalThis as { __dhandlySupabaseSchemaMissing?: boolean }).__dhandlySupabaseSchemaMissing = true;
      const targetShopId = requestedShopId || DEMO_SHOP_ID;
      const ds = getOrCreateShopDataset(
        targetShopId,
        user.user_metadata?.shop_name || "Maa Tara Store",
        user.id
      );
      if (ds.shop.is_active === false || ds.shop.status === "deactivated") {
        throw new DhandlyError("This shop account has been deactivated by an administrator.", "FORBIDDEN");
      }
      return {
        userId: user.id,
        userEmail: user.email || "",
        shop: ds.shop,
        role: "owner",
        mode: "local_demo",
      };
    }
    throw new DhandlyError(memError.message, "FORBIDDEN");
  }

  if (!memberships || memberships.length === 0) {
    if (requestedShopId) {
      throw new DhandlyError("You do not have access to this shop.", "FORBIDDEN");
    }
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

  if (shop.is_active === false || shop.status === "deactivated" || shop.status === "suspended") {
    throw new DhandlyError("This shop account is currently inactive. Contact platform admin.", "FORBIDDEN");
  }

  return {
    userId: user.id,
    userEmail: user.email || "",
    shop,
    role: membership.role as "owner" | "manager" | "staff",
    mode: "supabase",
  };
}
