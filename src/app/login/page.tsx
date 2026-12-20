"use client";

import { notifySessionChange } from "@/lib/auth/session-sync";
import React, { useState } from "react";
import Link from "next/link";
import { DhandlyLogo } from "@/components/DhandlyLogo";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shopName, setShopName] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setMessage(
        "Supabase environment variables are not configured yet. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (or set DHANDLY_ALLOW_LOCAL_DEMO=true for local synthetic demo)."
      );
      return;
    }

    setLoading(true);
    setMessage(null);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        notifySessionChange();
        const route = await fetch("/api/auth/destination", { cache: "no-store" });
        if (!route.ok) throw new Error("Cannot verify your account role. Please retry.");
        window.location.replace((await route.json()).destination === "/admin" ? "/admin" : "/app");
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { shop_name: shopName || "My Neighbourhood Store" } },
        });
        if (error) throw error;
        setMessage("Account created! Check your email to confirm, or sign in if email confirmation is disabled.");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div className="space-y-1">
          <DhandlyLogo />
          <h1 className="text-lg font-semibold text-slate-900 pt-2">
            {mode === "signin" ? "Sign in to your shop" : "Create your DHANDLY shop"}
          </h1>
          <p className="text-xs text-slate-500">
            Tell it what happened. It handles the business.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {mode === "signup" && (
            <label className="block space-y-1">
              <span className="text-slate-700 font-medium">Shop Name</span>
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g. Maa Tara Store"
                className="w-full rounded-lg border border-slate-200 px-3 py-2"
              />
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-slate-700 font-medium">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@shop.in"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-slate-700 font-medium">Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </label>

          {message && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-teal-700 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {loading ? "Please wait..." : mode === "signin" ? "Sign In" : "Create Shop Account"}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <Link href="/" className="text-slate-500 hover:text-slate-800 hover:underline">
            ← Back to Home
          </Link>
          {mode === "signin" ? (
            <button type="button" onClick={() => setMode("signup")} className="text-teal-700 hover:underline">
              New shop owner? Register here
            </button>
          ) : (
            <button type="button" onClick={() => setMode("signin")} className="text-teal-700 hover:underline">
              Already have an account? Sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
