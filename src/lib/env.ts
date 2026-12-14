export interface IntegrationStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  geniffyConfigured: boolean;
  aiConfigured: boolean;
  aiProvider: "google" | "openai" | "none";
  localDemoEnabled: boolean;
}

export function getEnv() {
  return {
    appName: process.env.NEXT_PUBLIC_APP_NAME || "DHANDLY",
    appUrl: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    geniffyApiKey: process.env.GENIFFY_API_KEY || "",
    aiProvider: (process.env.AI_PROVIDER || "google").toLowerCase(),
    geminiApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || "",
    openaiApiKey: process.env.OPENAI_API_KEY || "",
    aiModel: process.env.AI_MODEL || "",
    allowLocalDemo: process.env.DHANDLY_ALLOW_LOCAL_DEMO === "true",
    whatsappVerifyToken: process.env.WHATSAPP_VERIFY_TOKEN || "",
    whatsappAppSecret: process.env.WHATSAPP_APP_SECRET || "",
  };
}

export function getIntegrationStatus(): IntegrationStatus {
  const env = getEnv();
  const supabaseConfigured = Boolean(
    env.supabaseUrl &&
      env.supabaseAnonKey &&
      !env.supabaseUrl.includes("your-project-ref")
  );
  const supabaseAdminConfigured = Boolean(
    supabaseConfigured &&
      env.supabaseServiceRoleKey &&
      !env.supabaseServiceRoleKey.includes("your-supabase")
  );
  const geniffyConfigured = Boolean(
    env.geniffyApiKey && !env.geniffyApiKey.includes("your-geniffy")
  );

  let aiProvider: "google" | "openai" | "none" = "none";
  if (env.aiProvider === "openai" && env.openaiApiKey && !env.openaiApiKey.includes("your-")) {
    aiProvider = "openai";
  } else if (env.geminiApiKey && !env.geminiApiKey.includes("your-")) {
    aiProvider = "google";
  } else if (env.openaiApiKey && !env.openaiApiKey.includes("your-")) {
    aiProvider = "openai";
  }

  return {
    supabaseConfigured,
    supabaseAdminConfigured,
    geniffyConfigured,
    aiConfigured: aiProvider !== "none",
    aiProvider,
    localDemoEnabled: env.allowLocalDemo,
  };
}
