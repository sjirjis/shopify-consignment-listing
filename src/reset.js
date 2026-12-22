// Puts the real store back to its starting state: the three pieces that start as listed are on sale
// at full price, everything else is off the shop. Run on a daily schedule.
import { ITEMS } from './items.js';

export async function resetStore(shop) {
  let failed = 0;
  for (const item of ITEMS) {
    try {
      if (item.listed) await shop.publish(item, {});
      else await shop.unlist(item, {});
    } catch (err) {
      failed++;
      console.error('Reset failed for', item.id, err.message);
    }
  }
  return { items: ITEMS.length, failed };
}
