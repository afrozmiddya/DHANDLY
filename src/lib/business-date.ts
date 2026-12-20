const indiaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
export function businessDate(value: string = new Date().toISOString()) {
  return value.length <= 10 ? value : indiaDate.format(new Date(value));
}
