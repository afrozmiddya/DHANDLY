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

const PROBLEMS = [
  {
    title: "Scattered WhatsApp & phone orders",
    desc: "Orders arrive across calls, WhatsApp texts, and walk-ins—making it easy to miss items or misread quantities.",
    icon: MessageSquare,
  },
  {
    title: "Paper khatas that fall behind",
    desc: "Handwritten ledgers make it hard to track partial payments, calculate exact dues, or send timely reminders.",
    icon: BookOpen,
  },
  {
    title: "Slow repeat-order lookup",
    desc: "Flipping through old notebooks to remember what a regular customer ordered last week wastes counter time.",
    icon: Clock,
  },
  {
    title: "Outdated stock counts",
    desc: "Without automatic stock deduction per order, fast-moving staples run out before you notice.",
    icon: Boxes,
  },
];

const FEATURES = [
  {
    title: "Digital Khata",
    desc: "Track every customer's billed total, partial payments, and exact outstanding balance in real time.",
    icon: BookOpen,
  },
  {
    title: "AI Business Chat",
    desc: "Type or speak naturally—record orders, payments, and stock updates from one conversational control centre.",
    icon: Sparkles,
  },
  {
    title: "Customer Management",
    desc: "Maintain clean customer profiles with phone numbers, delivery notes, and complete order history.",
    icon: Users,
  },
  {
    title: "Orders & Invoicing",
    desc: "Generate structured orders and itemized invoices automatically with database-verified prices.",
    icon: FileText,
  },
  {
    title: "Payments",
    desc: "Log cash, UPI, or bank transfers and automatically reconcile open invoices FIFO.",
    icon: Wallet,
  },
  {
    title: "Outstanding Dues",
    desc: "See who owes what at a glance and draft polite payment reminders in one click.",
    icon: TrendingUp,
  },
  {
    title: "Inventory Ledger",
    desc: "Every sale and restock writes to an immutable stock movement ledger with low-stock alerts.",
    icon: Boxes,
  },
  {
    title: "Repeat Orders",
    desc: "Say 'same as last time, plus 2 kg atta'—DHANDLY recalls prior orders and checks live stock.",
    icon: RefreshCw,
  },
];

const FAQS = [
  {
    q: "Does DHANDLY replace my paper khata and spreadsheets?",
    a: "Yes. DHANDLY gives you a conversational assistant to record orders, payments, and expenses in seconds, while keeping structured tables for Customers, Orders, Invoices, Payments, and Inventory.",
  },
  {
    q: "How does DHANDLY remember a customer's previous order?",
    a: "DHANDLY pairs PostgreSQL transaction records with Geniffy persistent memory. Each shop has an isolated memory space, and customer context is strictly scoped so one customer's history never leaks to another.",
  },
  {
    q: "Are financial totals calculated by AI or the database?",
    a: "All prices, stock deductions, invoices, and outstanding balances are calculated deterministically in PostgreSQL—never guessed or fabricated by an LLM.",
  },
  {
    q: "Who is DHANDLY built for?",
    a: "DHANDLY is designed for neighbourhood grocery stores, wholesalers, distributors, and local retail shops that manage repeat customers and credit accounts.",
  },
];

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
              Why DHANDLY
            </a>
            <a href="#features" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              Features
            </a>
            <a href="#how-it-works" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              How It Works
            </a>
            <a href="#preview" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              Product Preview
            </a>
            <a href="#faq" onClick={() => setMobileOpen(false)} className="block py-1 text-slate-700">
              FAQ
            </a>
            <Link
              href="/login"
              className="block w-full rounded-lg bg-teal-700 py-2.5 text-center font-medium text-white"
            >
              Sign In / Open Workspace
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
                Chat-First Business Operating System
              </div>
              <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl leading-[1.12]">
                Tell it what happened.{" "}
                <span className="text-teal-700">It handles the business.</span>
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                DHANDLY turns natural-language messages into verified orders, invoices, digital khata
                balances, and live stock updates—built for neighbourhood retailers, wholesalers, and
                distributors.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-xs hover:bg-teal-800 transition-colors"
                >
                  Sign In to Your Shop
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#how-it-works"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  See How It Works
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-teal-700" />
                  PostgreSQL-backed ledger
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw className="h-4 w-4 text-teal-700" />
                  Cross-session repeat-order memory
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
                      <span>DHANDLY AI Business Assistant</span>
                    </div>
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                      Live Action Engine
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
            Why traditional shop recordkeeping slows you down
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600">
            Shop owners spend hours copying WhatsApp orders into notebooks and chasing pending
            balances instead of serving customers.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PROBLEMS.map((item) => {
            const Icon = item.icon;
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
              Everything your shop needs, organized automatically
            </h2>
            <p className="mt-3 text-sm sm:text-base text-slate-600">
              Chat is the primary control centre. Structured modules give you full visibility and
              audit control over every record.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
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
            How DHANDLY works
          </h2>
          <p className="mt-3 text-sm sm:text-base text-slate-600">
            Three steps from natural conversation to reconciled business records.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            {
              step: "01",
              title: "Tell DHANDLY",
              desc: 'Type what happened at the counter: "Rahul wants the same order as last time, plus 2 kg atta."',
            },
            {
              step: "02",
              title: "AI Understands & Recalls",
              desc: "DHANDLY retrieves Rahul's scoped Geniffy memory, checks current PostgreSQL prices and stock, and prepares the action.",
            },
            {
              step: "03",
              title: "Business Records Update",
              desc: "Orders, invoices, payments, khata dues, and stock movements update atomically in your database.",
            },
          ].map((s) => (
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
                Built like serious daily business software
              </h2>
              <p className="mt-2 text-sm text-slate-600 max-w-2xl">
                A clean workspace combining your AI assistant with daily deliveries, collection
                lists, low-stock alerts, and customer ledgers.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:underline"
            >
              Launch Workspace <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden shadow-md">
            <div className="grid grid-cols-1 md:grid-cols-12">
              {/* Mocked Sidebar matching DhandlyWorkspace */}
              <div className="md:col-span-3 border-b md:border-b-0 md:border-r border-slate-200 bg-white p-4 space-y-2">
                <DhandlyLogo />
                <div className="pt-3 space-y-1 text-xs">
                  {[
                    "Overview",
                    "AI Assistant",
                    "Customers",
                    "Products",
                    "Orders",
                    "Invoices",
                    "Digital Khata",
                    "Inventory",
                    "Daily Ops",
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
            Designed for how local commerce actually runs
          </h2>
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            {
              title: "Neighbourhood Retailers",
              points: [
                "Record counter and WhatsApp orders in seconds",
                "Track regular customer credit (khata) accurately",
                "Get alerts before daily staples run out",
              ],
            },
            {
              title: "Wholesalers",
              points: [
                "Handle multi-item repeat orders effortlessly",
                "Generate clean itemized bills and track partial payments",
                "Keep customer-specific order history separated",
              ],
            },
            {
              title: "Distributors",
              points: [
                "Review today's delivery queue in one place",
                "Prioritize daily payment collections",
                "Draft polite payment reminders without manual typing",
              ],
            },
          ].map((b) => (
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
            Frequently asked questions
          </h2>
          <div className="mt-8 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/40">
            {FAQS.map((item, idx) => {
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
              Ready to run your shop through one conversation?
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">
              Sign in to access your DHANDLY workspace, AI Business Assistant, and Digital Khata.
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-500 transition-colors shrink-0"
          >
            Sign In to DHANDLY
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* 10. Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-slate-500">
          <div className="space-y-1.5">
            <DhandlyLogo />
            <p>Tell it what happened. It handles the business.</p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#features" className="hover:text-slate-900">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-slate-900">
              How It Works
            </a>
            <a href="#faq" className="hover:text-slate-900">
              FAQ
            </a>
            <Link href="/login" className="hover:text-slate-900 font-medium text-teal-700">
              Sign In
            </Link>
            <span>Contact: support@dhandly.in</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
