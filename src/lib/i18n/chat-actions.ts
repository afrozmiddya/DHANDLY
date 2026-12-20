import type { ExecutedAction } from "../types";
import type { SupportedLanguage } from "./translations";

// Translate verified data directly. Keep product names, order IDs and amounts intact.
export function actionSummary(action: ExecutedAction, lang: SupportedLanguage = "en") {
  const due = Number((Number(action.data?.currentOutstanding ?? 0) + Number(action.data?.draftTotal ?? 0)
    - Number(action.data?.paymentAmount ?? 0)).toFixed(2));
  if (lang === "en") return action.status === "needs_confirmation" && ["order.create","order.repeat"].includes(action.tool)
    ? action.summary + " Projected balance: ₹" + due + "." : action.summary;
  const bn = lang === "bn";
  const d = action.data || {};
  const invoice = d.invoice as { invoice_number: string; total_amount: number } | undefined;
  if (action.tool === "invoice.cancel") {
    if (action.status === "needs_confirmation") {
      return bn
        ? `${d.customerName} এর ${d.invoiceNumber} (₹${d.totalAmount}) বাতিল করবেন? স্টক ও খাতার হিসাব আগের অবস্থায় ফিরবে।`
        : `${d.customerName} का बिल ${d.invoiceNumber} (₹${d.totalAmount}) रद्द करें? स्टॉक और खाते की प्रविष्टि वापस हो जाएगी।`;
    }
    if (action.status === "success" && invoice) {
      return bn
        ? `${invoice.invoice_number} (₹${invoice.total_amount}) বাতিল হয়েছে। স্টক ও খাতা সংশোধন করা হয়েছে।`
        : `${invoice.invoice_number} (₹${invoice.total_amount}) रद्द हुआ। स्टॉक और खाता अपडेट हो गए।`;
    }
  }
  if (action.tool === "order.repeat" || action.tool === "order.create") {
    if (action.status === "needs_confirmation" && Array.isArray(d.items)) {
      const lines = d.items.map(i => `${i.quantity} ${i.unit} ${i.productName ?? i.name} (₹${i.lineTotal})`).join(", ");
      const source = d.previousOrderNumber ? ` (${d.previousOrderNumber})` : "";
      const paid = `₹${d.paymentAmount ?? 0}${d.paymentAmount ? " (" + d.paymentMethod + ")" : ""}`;
      return bn
        ? `${d.customerName} এর নতুন অর্ডার${source}: ${lines}। মোট ₹${d.draftTotal}। এখন পরিশোধ ${paid}। মোট বাকি হবে ₹${due}। নিশ্চিত করবেন?`
        : `${d.customerName} का नया ऑर्डर${source}: ${lines}। कुल ₹${d.draftTotal}। अभी भुगतान ${paid}। कुल बकाया ₹${due}। पुष्टि करें?`;
    }
    if (action.status === "success" && d.orderNumber) {
      return bn
        ? `${d.customerName} এর অর্ডার ${d.orderNumber} তৈরি হয়েছে। বিল ${d.invoiceNumber}। মোট ₹${d.totalAmount}। পরিশোধ ₹${d.paidAmount}। বকেয়া ₹${d.customerOutstanding}।`
        : `${d.customerName} का ऑर्डर ${d.orderNumber} बनाया गया। बिल ${d.invoiceNumber}। कुल ₹${d.totalAmount}। भुगतान ₹${d.paidAmount}। बकाया ₹${d.customerOutstanding}।`;
    }
    if (d.insufficientStock) {
      return bn
        ? `${d.productName} পর্যাপ্ত নেই। স্টকে ${d.available} ${d.unit}, চাওয়া হয়েছে ${d.requested} ${d.unit}।`
        : `${d.productName} का स्टॉक कम है। उपलब्ध ${d.available} ${d.unit}, माँगा गया ${d.requested} ${d.unit}।`;
    }
    if (d.changed) return bn ? "দাম বা পণ্য বদলেছে। নতুন খসড়া দেখুন।" : "दाम या सामान बदल गया है। नया मसौदा देखें।";
    if (Array.isArray(d.cancelledOrders)) return (bn ? "কোন বাতিল অর্ডারটি আবার করবেন? " : "कौन सा रद्द ऑर्डर फिर बनाना है? ") + d.cancelledOrders.join(", ");
    if (d.noCancelledOrder) return bn ? "মেলে এমন বাতিল অর্ডার পাওয়া যায়নি।" : "ऐसा कोई रद्द ऑर्डर नहीं मिला।";
  }
  return action.summary;
}
