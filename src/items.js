// The sample stock. Visitors can only pick from what is here: no free text or uploads exist anywhere.
export const SHOP = 'Gable & Wren';
export const NOTICE = 'Demo store. Gable & Wren is made up and nothing here is for sale.';

const item = (id, code, title, kind, category, price, condition, dims, era, material, about, extra = {}) =>
  ({ id, code, title, kind, category, price, condition, dims, era, material, about, listed: false, ...extra });

export const ITEMS = [
  item('GW-101', 'C-014', 'Walnut six-drawer dresser', 'dresser', 'Dresser', 285, 'Good', '58 × 19 × 32', '1960s', 'Walnut veneer', 'Low six-drawer dresser with tapered legs. Drawers run smoothly and there are a few light marks on the top.', { listed: true }),
  item('GW-102', 'C-014', 'Oak nightstand', 'nightstand', 'Nightstand', 75, 'Good', '20 × 16 × 24', '1990s', 'Oak', 'Small oak nightstand with one drawer and an open shelf.'),
  item('GW-103', 'C-027', 'Pine farmhouse dining table', 'table', 'Dining table', 340, 'Fair', '72 × 38 × 30', '2010s', 'Pine', 'Solid pine table that seats six. The top shows everyday wear.', { listed: true }),
  item('GW-104', 'C-027', 'Spindle-back dining chair', 'chair', 'Chair', 45, 'Good', '18 × 20 × 36', '1970s', 'Beech', 'Sturdy spindle-back chair with a shaped seat.'),
  item('GW-105', 'C-033', 'Olive linen armchair', 'armchair', 'Armchair', 195, 'Excellent', '31 × 33 × 34', '2010s', 'Linen and wood', 'Olive armchair with a loose seat cushion and wooden legs.'),
  item('GW-106', 'C-041', 'Rust velvet two-seat sofa', 'sofa', 'Sofa', 420, 'Good', '66 × 35 × 33', '2010s', 'Velvet', 'Compact two-seat sofa in rust velvet. No tears or stains.'),
  item('GW-107', 'C-008', 'Tall maple bookshelf', 'bookshelf', 'Bookshelf', 130, 'Good', '', '2010s', 'Maple veneer', 'Tall bookshelf with four fixed shelves.',
    { fix: { field: 'dims', options: ['30 × 12 × 72', '32 × 13 × 75', '36 × 12 × 70'] } }),
  item('GW-108', 'C-052', 'Low teak coffee table', 'coffee', 'Coffee table', 160, 'Excellent', '48 × 20 × 16', '1960s', 'Teak', 'Long, low coffee table with a slim lower shelf.'),
  item('GW-109', 'C-019', 'Painted entry bench', 'bench', 'Bench', null, 'Good', '42 × 15 × 18', '2000s', 'Painted pine', 'Sage painted bench with a plank seat, sized for an entryway.',
    { fix: { field: 'price', options: [55, 65, 80] } }),
  item('GW-110', 'C-019', 'Writing desk with drawer', 'desk', 'Desk', 150, 'Good', '44 × 22 × 30', '1940s', 'Mahogany finish', 'Narrow writing desk with a single drawer.'),
  item('GW-111', 'C-052', 'Cherry sideboard', 'sideboard', 'Sideboard', 390, 'Excellent', '64 × 18 × 34', '1980s', 'Cherry', 'Sideboard with two doors and three centre drawers.', { listed: true }),
  item('GW-112', 'C-008', 'Spindle rocking chair', 'rocker', 'Rocking chair', 110, 'Fair', '25 × 32 × 40', '1950s', 'Ash', 'Rocking chair with a tall spindle back. Some wear on the arms.'),
];
export const byId = (id) => ITEMS.find((i) => i.id === id);
// One fixed handle per item. Shopify looks products up by it, so sending twice updates instead of duplicating.
export const handleOf = (i) => `${i.id}-${i.title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const byHandle = (h) => ITEMS.find((i) => handleOf(i) === h);
// Markdowns a shop would use: full price, 10% off, 20% off.
export const priceChoices = (base) => [base, Math.round(base * 0.9), Math.round(base * 0.8)];
export const vintage = (i, year = new Date().getFullYear()) => Number(i.era.slice(0, 4)) + 9 <= year - 20; // the whole decade is 20+ years old
