import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireShopContext, requireShopRole } from "@/lib/auth/context";
import { handleApiError, parseJsonBodyWithLimit } from "@/lib/api-response";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { DhandlyError, logActivity } from "@/lib/db/repository";
import { enforceApiRateLimit } from "@/lib/rate-limit";

const AddMemberSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(["manager", "staff"]).default("staff"),
});

const UpdateMemberSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["manager", "staff"]),
});

const RemoveMemberSchema = z.object({
  userId: z.string().min(1),
});

export async function GET() {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner", "manager"]);

    const admin = createSupabaseAdminClient();
    if (!admin) {
      return NextResponse.json({
        members: [
          {
            userId: ctx.userId,
            email: ctx.userEmail,
            role: ctx.role,
            preferredLanguage: "en",
          },
        ],
      });
    }

    const { data: rows, error } = await admin
      .from("shop_members")
      .select("user_id, role, preferred_language, created_at")
      .eq("shop_id", ctx.shop.id)
      .order("created_at", { ascending: true });

    if (error) throw new Error(error.message);

    const { data: usersData } = await admin.auth.admin.listUsers();
    const emailById = new Map((usersData?.users || []).map((u) => [u.id, u.email || ""]));

    return NextResponse.json({
      members: (rows || []).map((r) => ({
        userId: r.user_id,
        email: emailById.get(r.user_id) || "",
        role: r.role,
        preferredLanguage: r.preferred_language || "en",
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = AddMemberSchema.parse(await parseJsonBodyWithLimit(req));
    const admin = createSupabaseAdminClient();
    if (!admin) {
      throw new DhandlyError("Member management requires Supabase configuration.", "CONFIG_ERROR");
    }

    const { data: usersData, error: uErr } = await admin.auth.admin.listUsers();
    if (uErr) throw new Error(uErr.message);

    const targetUser = (usersData?.users || []).find(
      (u) => (u.email || "").toLowerCase() === body.email.toLowerCase()
    );
    if (!targetUser) {
      throw new DhandlyError(
        `No registered user found with email ${body.email}. Ask them to sign up first.`,
        "NOT_FOUND"
      );
    }

    const { error: upsertErr } = await admin.from("shop_members").upsert(
      {
        shop_id: ctx.shop.id,
        user_id: targetUser.id,
        role: body.role,
      },
      { onConflict: "shop_id,user_id" }
    );
    if (upsertErr) throw new Error(upsertErr.message);

    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "member.add",
      entityType: "shop_member",
      entityId: targetUser.id,
      summary: `Assigned role ${body.role} to ${body.email}`,
    });

    return NextResponse.json(
      { member: { userId: targetUser.id, email: targetUser.email, role: body.role } },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = UpdateMemberSchema.parse(await parseJsonBodyWithLimit(req));
    if (body.userId === ctx.userId) {
      throw new DhandlyError("Shop owner cannot downgrade their own role.", "CONFLICT");
    }
    const admin = createSupabaseAdminClient();
    if (!admin) {
      throw new DhandlyError("Member management requires Supabase configuration.", "CONFIG_ERROR");
    }

    const { data, error } = await admin
      .from("shop_members")
      .update({ role: body.role })
      .eq("shop_id", ctx.shop.id)
      .eq("user_id", body.userId)
      .neq("role", "owner")
      .select("user_id, role")
      .maybeSingle();

    if (error || !data) {
      throw new DhandlyError("Member not found or cannot modify owner role.", "NOT_FOUND");
    }

    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "member.role_update",
      entityType: "shop_member",
      entityId: body.userId,
      summary: `Updated member role to ${body.role}`,
    });

    return NextResponse.json({ member: { userId: data.user_id, role: data.role } });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requireShopContext();
    requireShopRole(ctx, ["owner"]);
    const limited = await enforceApiRateLimit("mutation", ctx.shop.id, ctx.userId);
    if (limited) return limited;

    const body = RemoveMemberSchema.parse(await parseJsonBodyWithLimit(req));
    if (body.userId === ctx.userId) {
      throw new DhandlyError("Shop owner cannot remove themselves.", "CONFLICT");
    }
    const admin = createSupabaseAdminClient();
    if (!admin) {
      throw new DhandlyError("Member management requires Supabase configuration.", "CONFIG_ERROR");
    }

    const { error } = await admin
      .from("shop_members")
      .delete()
      .eq("shop_id", ctx.shop.id)
      .eq("user_id", body.userId)
      .neq("role", "owner");
    if (error) throw new Error(error.message);

    await logActivity(ctx.shop.id, {
      actorUserId: ctx.userId,
      actionType: "member.remove",
      entityType: "shop_member",
      entityId: body.userId,
      summary: `Removed shop member`,
    });

    return NextResponse.json({ removed: true, userId: body.userId });
  } catch (err) {
    return handleApiError(err);
  }
}
