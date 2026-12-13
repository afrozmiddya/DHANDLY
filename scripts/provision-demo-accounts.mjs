import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const adminEmail = process.env.DEMO_ADMIN_EMAIL || "afrozmiddya573@gmail.com";
const adminPassword = process.env.DEMO_ADMIN_PASSWORD;
const ownerEmail = process.env.DEMO_OWNER_EMAIL || "techtsarafroz@gmail.com";
const ownerPassword = process.env.DEMO_OWNER_PASSWORD;

if (!adminPassword || !ownerPassword) {
  console.error("Set DEMO_ADMIN_PASSWORD and DEMO_OWNER_PASSWORD env vars to run provisioning.");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function ensureUser(email, password, role, shopName) {
  const { data: list } = await supabase.auth.admin.listUsers();
  const existing = list?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());

  if (existing) {
    const { data, error } = await supabase.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      app_metadata: { ...existing.app_metadata, role },
      user_metadata: { ...existing.user_metadata, role, shop_name: shopName },
    });
    if (error) throw error;
    console.log(`Updated existing ${role} user: ${email} (id: ${data.user.id})`);
    return data.user;
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { role },
    user_metadata: { role, shop_name: shopName },
  });
  if (error) throw error;
  console.log(`Created ${role} user: ${email} (id: ${data.user.id})`);
  return data.user;
}

(async () => {
  try {
    await ensureUser(adminEmail, adminPassword, "admin", "DHANDLY Platform Admin");
    await ensureUser(ownerEmail, ownerPassword, "shop_owner", "Maa Tara Store");
    console.log("Provisioning complete.");
  } catch (err) {
    console.error("Provisioning failed:", err.message);
    process.exit(1);
  }
})();
