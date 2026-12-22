// Only used in real mode, where every visitor shares one store.
export const DAY_CAP = 300; // changes to the store per day, all visitors together
export const IP_LIMIT = 40; // per address per day
export const VISITOR_LIMIT = 30; // per browser session

export const today = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
export const freshDay = (day) => ({ day, calls: 0, ips: {} });
export function take(book, who) {
  if (book.calls >= DAY_CAP || (book.ips[who] || 0) >= IP_LIMIT) return false;
  book.calls++;
  book.ips[who] = (book.ips[who] || 0) + 1;
  return true;
}
