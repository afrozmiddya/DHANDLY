# DHANDLY — 3-Minute Demo Recording Package

**Status:** `PENDING — USER RECORDING REQUIRED`
**Target Duration:** 3 minutes (per Buildathon 2026 rulebook)
**Data Policy:** Synthetic demo data only (no real customer PII or financial records)

---

## 1. Synthetic Demo Data Setup (Matches `supabase/seed.sql`)
- **Shop:** Seeded Demo Shop (`geniffy_space_id` configured)
- **Customer:** **Priya Sen** (`+91 98300 11223`, `22 Lake Gardens, Kolkata`)
- **Products & Stock:**
  - Basmati Rice (`₹80/kg`, stock `120 kg`)
  - Sugar (`₹50/kg`, stock `80 kg`)
  - Whole Wheat Atta (`₹45/kg`, stock `100 kg`)
- **Seeded Initial State (`ORD-SEED-001` / `INV-SEED-001`):**
  - 5 kg Basmati Rice (₹400) + 1 kg Sugar (₹50) + 2 kg Whole Wheat Atta (₹90) = **₹540 billed**, **₹90 paid** (UPI) → **₹450 outstanding**.

---

## 2. Screen-by-Screen Shot List & Script

| Time | Screen / Route | Action / Spoken Script | Expected Verified Behaviour |
|---|---|---|---|
| **0:00–0:25** | `/app` (Overview) | Introduce DHANDLY: AI-powered Digital Khata for neighbourhood retail. Show KPI cards backed by PostgreSQL (`₹450` outstanding for Priya Sen). | Overview loads with real DB-backed KPIs. |
| **0:25–0:55** | `/app` (AI Assistant) | Type: *"Priya Sen ordered 5 kg rice, 1 kg sugar, and 2 kg atta."* (or show seeded order) and confirm. | Assistant resolves Priya Sen, checks DB prices/stock, requests confirmation, creates order, and saves context to Geniffy. |
| **0:55–1:25** | `/app` (AI Assistant) | Type: *"Priya Sen paid ₹90 via UPI."* Confirm payment. | Payment recorded in PostgreSQL; outstanding balance updated (`₹540 - ₹90 = ₹450`); `correctCustomerPaymentMemory()` updates Geniffy. |
| **1:25–1:40** | `/app` (New Session) | Start a **new conversation session** to demonstrate cross-session persistence. | New `conversationId` created; no in-memory chat history carried over. |
| **1:40–2:15** | `/app` (AI Assistant) | Type: *"Priya Sen wants the same as last time, plus 2 kg atta."* | Geniffy retrieves Priya Sen's context (`briefing()`), PostgreSQL fetches `ORD-SEED-001` + current prices/stock (5 kg rice + 1 kg sugar + 4 kg atta = **₹630**), and presents draft for confirmation. |
| **2:15–2:45** | `/app` (Daily Ops & Customers) | Open **Daily Ops** & **Customers**: show Priya Sen's updated balance, **Daily Collection List**, **Payment Reminder Draft**, and **Daily Delivery List**. | All lists and balances match PostgreSQL records. |
| **2:45–3:00** | `/app` (Closing) | Recap: Geniffy remembers context (1 space/shop, customer-scoped); PostgreSQL enforces financial facts. | Clean closing. |
