import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { DEMO_SHOP_ID as shopId, DEMO_USER_ID as userId, getOrCreateShopDataset, resetLocalDemoStore } from "@/lib/db/local-store";
import { getOrCreateConversation, appendChatMessage, createCustomer, createProduct, createOrderTransaction, listOrders, listProducts, listCustomers } from "@/lib/db/repository";
import { execInvoiceCancel, execOrderRepeat } from "@/lib/ai/tools";
import { cancelledRepeatRequest, requestsCancelledRepeat } from "@/lib/ai/repeat-intent";
import { validateCancelAuthorization } from "@/lib/ai/authorization";
import { createPendingConfirmation } from "@/lib/ai/confirmations";
import { execOrderCreate, execProductUpdate } from "@/lib/ai/tools";
import { updateProduct } from "@/lib/db/repository";
import { GET, POST } from "@/app/api/chat/route";

vi.mock("@/lib/auth/context", () => ({
  requireShopContext: async () => ({ shop: getOrCreateShopDataset(shopId).shop, userId, role: "owner" }),
}));

const name = "QA Audit Ratan 20261219";
const request = `Brother, that order I just cancelled for ${name}, he wants it again. Make the same order, same items and quantity, on credit. Ask me before confirming.`;
const hindi = `अरे भैया, गलती हो गई। अभी ${name} के लिए जो 3 किलो वाला ऑर्डर बनाया था, वही कैंसिल कर दो।`;
function post(body: object) {
  return POST(new NextRequest("http://localhost/api/chat", { method: "POST", body: JSON.stringify(body) }));
}
async function seed() {
  const ctx = { shop: getOrCreateShopDataset(shopId).shop, userId, role: "owner" as const };
  const customer = await createCustomer(shopId, {name});
  const rice = await createProduct(shopId, { name: "QA Audit Rice", price: 60, stockQty: 20, unit: "kg" });
  const order = () => createOrderTransaction({ shopId, customerId: customer.id, items: [{ productId: rice.id, quantity: 3 }], idempotencyKey: crypto.randomUUID() });
  const first = await order();
  const cancel = (invoiceNumber: string, requireConfirmation = false) =>
    execInvoiceCancel({ ...ctx, userMessage: hindi, requireConfirmation, messageId: crypto.randomUUID() },
      { customerNameOrId: name, invoiceNumberOrId: invoiceNumber });
  const stock = async () => (await listProducts(shopId)).find(p => p.id === rice.id)?.stock_qty;
  const due = async () => (await listCustomers(shopId)).find(c => c.id === customer.id)?.outstanding_balance;
  return { ctx, customer, rice, first, order, cancel, stock, due };
}
describe("Cancelled order recovery", () => {
  beforeEach(() => {
    resetLocalDemoStore();
    vi.stubEnv("GEMINI_API_KEY", "local-test");
    vi.stubEnv("AI_PROVIDER", "google");
    vi.stubEnv("GENIFFY_API_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected network call"); }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it("cannot change the catalogue for a sale or charge a changed price", async () => {
    const {ctx, rice, customer, stock, due} = await seed();
    const conv = await getOrCreateConversation(shopId,userId);
    const userMessage = name + " ordered 3 kg QA Audit Rice on credit";
    const context = {...ctx, conversationId:conv.id, userMessage, requireConfirmation:true};
    const product = {productNameOrId:rice.id, price:1};
    const sale = await execProductUpdate({...context,userMessage:"Ratan ko 2 kg rice de do rate ₹1/kg"}, product);
    expect(sale.status).toBe("needs_clarification");
    expect((await execProductUpdate({...context,userMessage:"Change catalogue price of QA Audit Rice to ₹1"},product)).status).toBe("needs_confirmation");
    const draft = await execOrderCreate(context,{customerNameOrId:customer.id,items:[{productNameOrId:rice.id,quantity:3}]});
    expect(draft.data?.draftTotal).toBe(180);
    const {token} = await createPendingConfirmation({shopId,userId,conversationId:conv.id,actionName:draft.tool,
      description:draft.summary,validatedArgs:draft.data!.validatedArgs as Record<string,unknown>,originalUserMessage:userMessage});
    await appendChatMessage(shopId,conv.id,"assistant",draft.summary,[{...draft,data:{...draft.data,confirmationToken:token}}]);
    const read = async () => (await GET(new NextRequest("http://localhost/api/chat?conversationId="+conv.id))).json();
    expect((await read()).activeToken).toBe(token);
    await updateProduct(shopId,rice.id,{price:75});
    const result = await post({message:"Confirm",conversationId:conv.id,confirmAction:{confirmationToken:token,decision:"confirm"}});
    expect((await result.json()).actions[0].data.changed).toBe(true);
    expect((await read()).activeToken).toBeNull();
    expect(await stock()).toBe(17);
    expect(await due()).toBe(180);
  });
  it.each(["INV-1 বাতিল না করে রেখে দাও","INV-1 cancel koro na"])("blocks ambiguous cancellation %s",userMessage=>{
    expect(validateCancelAuthorization({userMessage,invoiceNumber:"INV-1"}).ok).toBe(false);
  });
  it.each(["ওই বাতিল অর্ডারটা আবার কোরো না","আগে বাতিল করা অর্ডারটা আবার কত টাকার ছিল","Show my cancelled order again","जो cancel किया था फिर से दिखाओ","cancel করা অর্ডারটা আবার কোরো না"])("no repeat for %s",msg=>expect(requestsCancelledRepeat(msg)).toBe(false));
  it.each(["cancel wala order fir se kar do","Repeat my cancelled order please?","cancel করা অর্ডারটা আবার দাও"])("repeat for %s",msg=>expect(requestsCancelledRepeat(msg)).toBe(true));
  it.each([request, `${name} এর যে order cancel किया था, same फिर से দাও।`])("drafts and confirms only once for %s", async (message) => {
    const { first, cancel, stock, due, customer } = await seed();
    expect((await cancel(first.invoiceNumber,true)).status).toBe("needs_confirmation");
    expect(await stock()).toBe(17);
    expect((await cancel(first.invoiceNumber)).status).toBe("success");
    expect(await stock()).toBe(20);
    expect(await due()).toBe(0);
    const res = await post({message, messageId: crypto.randomUUID()});
    const draft = await res.json();
    expect(draft.actions?.[0], JSON.stringify(draft)).toMatchObject({tool:"order.repeat",status:"needs_confirmation",data:{draftTotal:180,previousOrderNumber:first.orderNumber}});
    expect(await stock()).toBe(20);
    const confirm = {message:"Confirm", conversationId:draft.conversationId, confirmAction:{confirmationToken:draft.pendingConfirmation.token,decision:"confirm"}};
    const result = await (await post(confirm)).json();
    expect(result.actions[0].status).toBe("success");
    expect((await post(confirm)).status).toBe(409);
    expect(await stock()).toBe(17);
    expect(await due()).toBe(180);
    const orders = await listOrders(shopId,customer.id);
    expect(orders).toHaveLength(2);
    expect(orders.find(o => o.id === first.orderId)?.status).toBe("cancelled");
  });
  it("resolves the Bengali follow-up from a ledger and keeps a short Hindi yes read-only", async () => {
    const { first, cancel, customer, stock } = await seed();
    await cancel(first.invoiceNumber);
    const conv = await getOrCreateConversation(shopId, userId);
    await appendChatMessage(shopId, conv.id, "assistant", "বকেয়া ₹0", [
      {tool:"customer.ledger",status:"success",data:{customerId:customer.id}},
    ]);
    const draft = await (await post({message:"আচ্ছা ভাই, ওই বাতিল করা অর্ডারটাই আবার বানিয়ে দাও, আগের মতো বাকিতে। একই জিনিস, একই পরিমাণ। আগে প্রস্তাব দেখাও।",language:"bn", conversationId:conv.id,messageId:crypto.randomUUID()})).json();
    expect(draft.pendingConfirmation.actionName).toBe("order.repeat");
    expect(draft.reply).toContain("মোট ₹180");
    const yes = await (await post({message:"हाँ भैया, वही वाला कर दो।",language:"hi",conversationId:conv.id,messageId:crypto.randomUUID()})).json();
    expect(yes.reply).toContain("पुष्टि");
    expect(yes.actions).toEqual([]);
    expect(await stock()).toBe(20);
  });
  it("accepts just the order number after a disambiguation prompt", async () => {
    const { first, cancel, order } = await seed();
    await cancel(first.invoiceNumber);
    await cancel((await order()).invoiceNumber);
    const ask = await (await post({message:request,messageId:crypto.randomUUID()})).json();
    expect(ask.actions[0].status).toBe("needs_clarification");
    const draft = await (await post({message:first.orderNumber,conversationId:ask.conversationId,messageId:crypto.randomUUID()})).json();
    expect(draft.pendingConfirmation.payload.previousOrderNumber).toBe(first.orderNumber);
  });
  it("excludes cancelled orders by default and rechecks prices on confirmation", async () => {
    const { ctx, first, cancel, stock, rice } = await seed();
    await cancel(first.invoiceNumber);
    expect((await execOrderRepeat(ctx,{customerNameOrId:name})).status).toBe("error");
    const draft = await (await post({message:request,messageId:crypto.randomUUID()})).json();
    getOrCreateShopDataset(shopId).products.find(p => p.id === rice.id)!.price = 70;
    const result = await (await post({message:"Confirm",conversationId:draft.conversationId,confirmAction:{confirmationToken:draft.pendingConfirmation.token}})).json();
    expect(result.actions[0].status).toBe("needs_clarification");
    expect(await stock()).toBe(20);
  });
  it("asks which cancelled order, honours an exact reference and checks current stock", async () => {
    const { ctx, first, cancel, order, rice } = await seed();
    await cancel(first.invoiceNumber);
    await cancel((await order()).invoiceNumber);
    const repeat = (message:string) => execOrderRepeat({...ctx,userMessage:message},{customerNameOrId:name});
    expect((await repeat(request)).status).toBe("needs_clarification");
    const exact = `Repeat cancelled order ${first.orderNumber}`;
    expect((await repeat(exact)).data?.previousOrderNumber).toBe(first.orderNumber);
    getOrCreateShopDataset(shopId).products.find(p => p.id === rice.id)!.stock_qty = 1;
    expect((await repeat(exact)).summary).toContain("Insufficient stock");
  });
  it.each(["আচ্ছা ভাই, ওই বাতিল করা অর্ডারটাই আবার বানিয়ে দাও, আগের মতো বাকিতে।", "जो कैंसिल किया वही फिर बना दो", "jo cancel kiya tha phir bana do",request])("distinguishes recreation from cancellation %s", message => {
    expect(requestsCancelledRepeat(message)).toBe(true);
    expect(validateCancelAuthorization({userMessage:message+" INV-1",invoiceNumber:"INV-1"}).ok).toBe(false);
  });
  it.each(["INV-1 कैंसिल मत करो", "INV-1 বাতিল করো না", "Don't cancel INV-1", "What was cancelled on INV-1?"])("refuses %s", userMessage => {
    expect(validateCancelAuthorization({ userMessage, invoiceNumber:"INV-1" }).ok).toBe(false);
  });
  it("only resumes an adjacent unresolved request and never authorizes a write from yes", () => {
    const history = [{role:"user",content:request},{role:"assistant",content:"Again?",action_results:[{tool:"order.repeat",status:"error"}]}];
    const yes = "हाँ भैया, वही वाला कर दो।";
    expect(cancelledRepeatRequest(yes,history)).toBe(request);
    expect(cancelledRepeatRequest(yes,[])).toBeUndefined();
    expect(cancelledRepeatRequest(yes,[...history,{role:"user",content:"something else"}])).toBeUndefined();
  });
});
