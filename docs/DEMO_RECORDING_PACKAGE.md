# DHANDLY — 3-Minute Demo Recording Package

**Status:** `PENDING — USER RECORDING REQUIRED`  
**Target Duration:** 3 minutes (per Buildathon 2026 rulebook)  
**Data Policy:** Synthetic demo data only (no real customer PII or financial records)

---

## 1. Synthetic Demo Data Setup
- **Shop:** Sharma Kirana Store (`geniffy_space_id` configured)
- **Customer:** Rahim (synthetic customer)
- **Products:**
  - Basmati Rice (₹80/kg, sufficient stock)
  - Whole Wheat Atta (₹45/kg, sufficient stock)
  - Sugar (₹50/kg, sufficient stock)

---

## 2. Screen-by-Screen Shot List & Script

| Time | Screen / Route | Action / Spoken Script | Expected Verified Behaviour |
|---|---|---|---|
| **0:00–0:25** | `/app` (Overview) | Introduce DHANDLY: AI-powered Digital Khata for neighbourhood retail. Show KPI cards backed by PostgreSQL. | Overview loads with real DB-backed KPIs. |
| **0:25–0:55** | `/app` (AI Assistant) | Type: *"Give Rahim 5 kg rice and 2 kg atta."* Confirm the order when prompted. | Assistant resolves Rahim, checks DB prices/stock, requests confirmation, creates order, and saves context to Geniffy. |
| **0:55–1:25** | `/app` (AI Assistant) | Type: *"Rahim paid ₹200."* Confirm payment. | Payment recorded in PostgreSQL; outstanding balance updated; `correctCustomerPaymentMemory()` updates Geniffy. |
| **1:25–1:40** | `/app` (New Session) | Start a **new conversation session** to demonstrate cross-session persistence. | New `conversationId` created; no in-memory chat history carried over. |
| **1:40–2:15** | `/app` (AI Assistant) | Type: *"Rahim wants the same as last time, plus 2 kg atta."* | Geniffy retrieves Rahim's context (`briefing()`), PostgreSQL fetches last order + current prices/stock, and presents draft for confirmation. |
| **2:15–2:45** | `/app` (Daily Ops & Customers) | Open **Daily Ops** & **Customers**: show Rahim's updated balance, **Daily Collection List**, **Payment Reminder Draft**, and **Daily Delivery List**. | All lists and balances match PostgreSQL records. |
| **2:45–3:00** | `/app` (Closing) | Recap: Geniffy remembers context (1 space/shop, customer-scoped); PostgreSQL enforces financial facts. | Clean closing. |
