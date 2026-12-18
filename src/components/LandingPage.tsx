"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Bot,
  Boxes,
  CheckCircle2,
  ChevronDown,
  Clock,
  FileText,
  Menu,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { DhandlyLogo } from "@/components/DhandlyLogo";
import { LanguageProvider, useLanguage } from "@/lib/i18n/context";
import { LANGUAGE_LABELS, type SupportedLanguage } from "@/lib/i18n/translations";

const PROBLEM_ICONS = [MessageSquare, BookOpen, Clock, Boxes];
const FEATURE_ICONS = [BookOpen, Sparkles, Users, FileText, Wallet, TrendingUp, Boxes, RefreshCw];

export function LandingPage() {
  return (
    <LanguageProvider>
      <LandingPageInner />
    </LanguageProvider>
  );
}

function LandingPageInner() {
  const { language, setLanguage, t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* 1. Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center">
            <DhandlyLogo />
          </Link>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#problem" className="hover:text-slate-900 transition-colors">
              {t.landing.whyDhandly}
            </a>
            <a href="#features" className="hover:text-slate-900 transition-colors">
              {t.landing.features}
            </a>
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors">
              {t.landing.howItWorks}
            </a>
            <a href="#preview" className="hover:text-slate-900 transition-colors">
              {t.landing.preview}
            </a>
            <a href="#faq" className="hover:text-slate-900 transition-colors">
              {t.landing.faq}
            </a>
          </nav>

          <div className="hidden lg:flex items-center gap-3">
            <select
              aria-label={t.common.selectLanguage}
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
            <Link
              href="/login"
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              {t.landing.signIn}
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-teal-800 transition-colors"
            >
              {t.landing.openWorkspace}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(!mobileOpen)}
            className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3 text-sm">
            <a href="#problem" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              {t.landing.whyDhandly}
            </a>
            <a href="#features" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              {t.landing.features}
            </a>
            <a href="#how-it-works" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              {t.landing.howItWorks}
            </a>
            <a href="#preview" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              {t.landing.preview}
            </a>
            <a href="#faq" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              {t.landing.faq}
            </a>
            <select
              aria-label={t.common.selectLanguage}
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700"
            >
              {(Object.keys(LANGUAGE_LABELS) as SupportedLanguage[]).map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
            <Link
              href="/login"
              className="block w-full rounded-lg bg-teal-700 py-2.5 text-center font-medium text-white"
            >
              {t.landing.signInOrOpen}
            </Link>
          </div>
        )}
      </header>

      {/* 2. Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
                <Sparkles className="h-3.5 w-3.5" />
                {t.landing.heroBadge}
              </div>
              <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl leading-[1.12]">
                {t.landing.heroTitleLead}{" "}
                <span className="text-teal-700">{t.landing.heroTitleAccent}</span>
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                {t.landing.heroSubtitle}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-teal-800 transition-colors"
                >
                  {t.landing.heroCtaPrimary}
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  {t.landing.heroCtaSecondary}
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-teal-700" />
                  {t.landing.trustLedger}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw className="h-4 w-4 text-teal-700" />
                  {t.landing.trustMemory}
                </span>
              </div>
            </div>

            {/* Hero Interface Preview */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-lg">
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-4 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                      <Store className="h-4 w-4 text-teal-700" />
                      <span>{t.assistant.title}</span>
                    </div>
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      {t.landing.liveActionEngine}
                    </span>
                  </div>
                  <div className="p-4 space-y-3 text-xs">
                    <div className="flex justify-end">
                      <div className="rounded-xl bg-slate-900 px-3.5 py-2.5 text-white max-w-[85%]">
                        &ldquo;Rahul ordered 5 kg rice and 2 kg sugar. He paid ₹500.&rdquo;
                      </div>
                    </div>
                    <div className="flex gap-2.5">
                      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white">
                        <Bot className="h-3.5 w-3.5" />
                      </div>
                      <div className="space-y-2 flex-1">
                        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-slate-800 leading-relaxed">
                          Recorded Order &amp; Invoice for <strong>Rahul</strong>: 5 kg Basmati
                          Rice (₹400) + 2 kg Sugar (₹100) = <strong>₹500</strong>. Payment of ₹500
                          logged. Outstanding balance: <strong>₹0</strong>.
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            order.create
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            stock_movements (-7 units)
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-1 text-[11px] text-teal-800">
                            Geniffy memory saved
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Problem Section */}
      <section id="problem" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t.landing.problemHeading}
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600">
            {t.landing.problemSubheading}
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {t.landing.problems.map((item, idx) => {
            const Icon = PROBLEM_ICONS[idx % PROBLEM_ICONS.length];
            return (
              <div
                key={item.title}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:border-slate-300 transition-colors"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                  <Icon className="h-4 w-4" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-slate-900">{item.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Features Grid */}
      <section id="features" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {t.landing.featuresHeading}
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              {t.landing.featuresSubheading}
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {t.landing.featureCards.map((feat, idx) => {
              const Icon = FEATURE_ICONS[idx % FEATURE_ICONS.length];
              return (
                <div
                  key={feat.title}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-5 hover:bg-white hover:border-teal-200 transition-all"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-slate-900">{feat.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{feat.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. How It Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="text-center max-w-2xl mx-auto">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t.landing.howHeading}
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600">
            {t.landing.howSubheading}
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {t.landing.steps.map((s) => (
            <div key={s.step} className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="font-mono text-xs font-bold text-teal-700">{s.step}</div>
              <h3 className="mt-2 text-base font-semibold text-slate-900">{s.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">{s.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Product Preview using actual DHANDLY workspace structure */}
      <section id="preview" className="border-y border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {t.landing.previewHeading}
              </h2>
              <p className="mt-2 text-sm text-slate-600 max-w-2xl">
                {t.landing.previewSubheading}
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline"
            >
              {t.landing.launchWorkspace} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden shadow-md">
            <div className="grid grid-cols-1 md:grid-cols-12">
              {/* Mocked Sidebar matching DhandlyWorkspace */}
              <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-200 bg-white p-4 space-y-2">
                <DhandlyLogo />
                <div className="pt-3 space-y-1 text-xs">
                  {[
                    t.nav.overview,
                    t.nav.assistant,
                    t.nav.customers,
                    t.nav.products,
                    t.nav.orders,
                    t.nav.invoices,
                    t.nav.payments,
                    t.nav.inventory,
                    t.nav.dailyOps,
                  ].map((label, idx) => (
                    <div
                      key={label}
                      className={`rounded-lg px-3 py-1.5 font-medium ${
                        idx === 0
                          ? "bg-teal-50 text-teal-800 border border-teal-200/70"
                          : "text-slate-600"
                      }`}
                    >
                      {label}
                    </div>
                  ))}
                </div>
              </div>

              {/* Main Preview Area */}
              <div className="md:col-span-9 p-5 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: "Sample Shop", value: "Maa Tara Store" },
                    { label: "Pending Collection", value: "₹450" },
                    { label: "Repeat Order Recall", value: "Geniffy Scoped" },
                    { label: "Stock Ledger", value: "Auto-Deducted" },
                  ].map((card) => (
                    <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-3">
                      <div className="text-[11px] text-slate-500">{card.label}</div>
                      <div className="mt-1 text-sm font-semibold text-slate-900">{card.value}</div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <ShoppingBag className="h-3.5 w-3.5 text-teal-700" />
                      Repeat Order Reconstruction
                    </div>
                    <p className="text-slate-600">
                      &ldquo;Rahul wants the same order as last time, plus 2 kg atta.&rdquo;
                    </p>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-slate-700">
                      5 kg Basmati Rice + 2 kg Sugar + 2 kg Atta — Verified against live prices
                      before confirmation.
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <Wallet className="h-3.5 w-3.5 text-amber-600" />
                      Daily Collection Queue
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-amber-200/70 bg-amber-50/40 px-3 py-2">
                      <span className="font-medium text-slate-800">Priya Sen (Example)</span>
                      <span className="font-semibold tabular-nums text-amber-800">₹450 due</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Calculated from PostgreSQL invoices minus recorded payments.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Benefits for Retailers, Wholesalers & Distributors */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t.landing.benefitsHeading}
          </h2>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {t.landing.benefits.map((b) => (
            <div key={b.title} className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900">{b.title}</h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                {b.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-teal-700 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* 8. FAQ Section */}
      <section id="faq" className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-center">
            {t.landing.faqHeading}
          </h2>
          <div className="mt-8 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/40">
            {t.landing.faqs.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="p-4 sm:p-5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between text-left text-sm font-semibold text-slate-900"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 text-slate-500 transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-2.5 text-xs sm:text-sm leading-relaxed text-slate-600">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 9. Final CTA */}
      <section className="bg-slate-900 text-white">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">
              {t.landing.ctaHeading}
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              {t.landing.ctaSubheading}
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-500 transition-colors shrink-0"
          >
            {t.landing.ctaButton}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* 10. Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-slate-500">
          <div className="space-y-1.5">
            <DhandlyLogo />
            <p>{t.landing.footerTagline}</p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#features" className="hover:text-slate-900">
              {t.landing.features}
            </a>
            <a href="#how-it-works" className="hover:text-slate-900">
              {t.landing.howItWorks}
            </a>
            <a href="#faq" className="hover:text-slate-900">
              {t.landing.faq}
            </a>
            <Link href="/login" className="hover:text-slate-900 font-medium text-teal-700">
              {t.landing.signIn}
            </Link>
            <span>{t.landing.contactLabel}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
