# DHANDLY — Demo Execution Guide

Use synthetic data from `supabase/seed.sql` (**Priya Sen**, `ORD-SEED-001`, `INV-SEED-001`):

1. **Overview (`/app`):** Show DB-backed KPIs (`₹450` outstanding for Priya Sen).
2. **First Order / Payment:** Show or record payment (`₹90` UPI) → `correctCustomerPaymentMemory()` updates Geniffy.
3. **New Session:** Start a fresh conversation session.
4. **Repeat Order:** *"Priya Sen wants the same as last time, plus 2 kg atta."* → Geniffy recalls context, PostgreSQL reconstructs `5 kg rice + 1 kg sugar + 4 kg atta = ₹630`, and prompts for confirmation.
5. **Confirm & Execute:** Confirm order → PostgreSQL creates order atomically.
6. **Daily Ops & Customers:** Show updated balance, **Daily Collection List**, **Payment Reminder Draft**, and **Daily Delivery List**.
