import type { PriorContextMessage } from "./authorization";

const cancellation = /\bcancell?ed\b|\b(?:cancel|void)\s+(?:kiya|ki|kara|kora)\b|বাতিল|ক্যানসেল|ক্যান্সেল|रद्द|क[ैे]ं?सि?ल/iu;
const repeat = /\b(?:repeat|recreate|reorder|again|re-create|phir|dobara|dubara|abar)\b|আবার|ফের|পুনরায়|फिर|दोबारा|दुबारा|वापस बन/iu;
const negative = /\b(?:never|don't|do not|don't want|mat|nahi|only tell|just tell|just asking)\b|করবে না|করো না|দিও না|শুধু বল|मत |नहीं|सिर्फ बत|[?？]/iu;

export function requestsCancelledRepeat(text: string) {
  return cancellation.test(text) && repeat.test(text) && !negative.test(text);
}

export function isShortApproval(text: string) {
  return /^(?:yes[, ]*(?:please|do it|same one)?|हाँ[, ]*(?:भैया[, ]*)?वही(?: वाला)? कर दो|হ্যাঁ[, ]*(?:ভাই[, ]*)?(?:ওটাই|সেটাই) (?:করো|করে দাও))[।.! ]*$/iu.test(text.trim());
}

// A brief reply can only resume the immediately preceding unresolved request.
// Never infer authorization from assistant prose or from long-term memory.
export function cancelledRepeatRequest(text: string, history: PriorContextMessage[] = []) {
  if (requestsCancelledRepeat(text)) return text;
  const reply = history.at(-1);
  const request = history.at(-2);
  if (request?.role !== "user" || reply?.role !== "assistant" ||
      !requestsCancelledRepeat(request.content) || !Array.isArray(reply.action_results)) return;
  const actions = reply.action_results;
  if (actions.some(a => a?.status === "needs_confirmation" || a?.status === "success")) return;
  const ref = text.trim().toUpperCase();
  if (/^ORD-[\w-]+$/.test(ref) && actions.some(a => a?.tool === "order.repeat" &&
      a.status === "needs_clarification" && Array.isArray(a.data?.cancelledOrders) &&
      a.data.cancelledOrders.some((id: string) => id.toUpperCase() === ref))) return request.content + " " + ref;
  if (isShortApproval(text) && actions.some(a => a?.tool === "order.repeat" && a.status === "error")) return request.content;
}
