// CX exchange engine: pure functions over one listing document. The server runs every change through these,
// one at a time; the browser imports the same file for display math (model value, indicative prices, previews).

// CX Creator Units: a creator sells a set share of their gross income (every platform, sponsors, merch). Every quarter that
// share is paid to the unit holders, off the top, before any costs. Units are not shares in the creator or their business.
export const START_CASH = 10000, HOUSE = 'house', PUBLIC = 'public', CREATOR = 'creator'; // PUBLIC = simulated outside investors; CREATOR = the creator, who holds units only after buying them back
export const PAYOUT = 0.05, PAYOUT_MIN = 0.02, PAYOUT_MAX = 0.1; // the share of gross income the units pay: 2% to 10%, fixed at filing; the form starts at 5%
export const GROWTH = 0.05, YIELD_MIN = 1 / 18, YIELD_MAX = 1 / 3; // model yield = risk rate - growth, kept between 5.6% and 33%
export const MM_STEPS = [0.004, 0.008, 0.012, 0.016, 0.02]; // market maker price levels, distance from the last trade
export const MM_FUND = 0.1;                          // cash the exchange gives each listing's market maker: 10% of the raise's value
export const RULES = { minMonths: 12, minUnits: 1000 }; // every unit is sold in the raise
export const RANGE = 0.10, MAX_OVER_RANGE = 1.2, MIN_SUBSCRIBED = 0.5; // price range ±10%; can price 20% over it; under 50% demand = called off
export const BAND = 0.25, MAX_OPEN_ORDERS = 20;     // orders must be within 25% of the last trade; open-order cap per person per listing
export const QUIET_DAYS = 10, FILING_DAYS = 91, GRACE_DAYS = 30, DAY = 864e5;
export const BUYBACK_PREMIUM = 0.2, BUYBACK_DAYS = 90, MISSED_REPORTS = 2; // the buyback: the 90-day average trade price +20%, never below the raise price; forced after 2 missed CX-Qs
export const BASE_RISK = 0.15, SPONSOR_RISK = 0.10, UNVERIFIED_RISK = 0.10; // yearly discount rates
export const SOURCES = [ // [key, short name, what it covers]
  ['sponsors', 'Sponsors', 'Sponsors & brand deals, any platform'], ['youtube', 'YouTube', 'YouTube ads & memberships'],
  ['tiktok', 'TikTok', 'TikTok Creator Rewards, gifts & subs'], ['instagram', 'Instagram', 'Instagram bonuses, gifts & subs'],
  ['twitch', 'Twitch', 'Twitch subs, bits & ads'], ['merch', 'Merch', 'Merch & products'], ['other', 'Other', 'Other: Patreon, courses, licensing'],
];
export const PLATFORMS = ['youtube', 'tiktok', 'instagram', 'twitch']; // paid by the platform, so checkable against payout statements
export const r2 = x => Math.round(x * 100) / 100;
const add = (m, k, v) => { m[k] = r2((m[k] || 0) + v); };
export const total = src => Object.values(src).reduce((a, v) => a + v, 0);
export const qty = list => list.reduce((a, b) => a + b.qty, 0);
export const payoutOf = s => s.payout ?? PAYOUT; // the share of gross income the units pay
export const unitShare = s => payoutOf(s) / (s.offered || s.float); // one unit's slice of gross income (a raise that sells fewer units sells less of it)
export const money = x => (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const log = (s, kind, text, now) => { s.events = [...s.events, { kind, text, t: now }].slice(-60); };
// account activity for the ledger; the server drains s.pending after each change (simulated accounts are skipped)
const note = (s, e) => { if (![HOUSE, PUBLIC, CREATOR].includes(e.uid)) (s.pending ||= []).push({ ticker: s.ticker, ...e }); };
// an order's life for its owner's order history; these entries don't count as notifications
export const ORDER_LOG = ['placed', 'cancelled', 'rejected'];
// shares of an order leaving the book unfilled, and why: 'you', 'modified' (replaced by a new order), 'reduced' (made smaller), 'market' (a market order's unfilled rest), 'closed'
const noteCancel = (s, o, qty, why, now) => { if (qty > 0) note(s, { uid: o.uid, kind: 'cancelled', oid: o.id, side: o.side, qty, price: o.price, why, t: now }); };
export function cancelOrder(s, uid, id, why, now) {
  const o = s.orders.find(x => x.id === id && x.uid === uid);
  if (o) { s.orders = s.orders.filter(x => x !== o); noteCancel(s, o, o.qty, why, now); }
  return o;
}
export function reduceOrder(s, o, q, now) { noteCancel(s, o, o.qty - q, 'reduced', now); o.q0 = (o.q0 || o.qty) - (o.qty - q); o.qty = q; }

// What the model prices from: the last four quarterly reports, or the application's 12-month figures before any report.
export function basisFilings(s) { const q = s.quarters.slice(-4); return q.length ? q : [{ sources: s.sources, verified: s.verified }]; }
const yearly = (s, key) => { const q = s.quarters.slice(-4); return q.length ? q.reduce((a, x) => a + total(x[key]), 0) * 4 / q.length : total(s[key]); };
export const annualRevenue = s => yearly(s, 'sources');
export function revenueMix(s) {
  let all = 0, sponsors = 0, unverified = 0;
  for (const f of basisFilings(s)) for (const [k, v] of Object.entries(f.sources)) {
    all += v;
    if (k === 'sponsors') sponsors += v;
    if (!(f.verified || []).includes(k)) unverified += v;
  }
  return { sponsors: all ? sponsors / all : 0, unverified: all ? unverified / all : 0 };
}
export function riskRate(s) {
  const m = revenueMix(s), sponsors = SPONSOR_RISK * m.sponsors, unverified = UNVERIFIED_RISK * m.unverified;
  return { base: BASE_RISK, sponsors, unverified, total: BASE_RISK + sponsors + unverified };
}
export const payoutYear = s => annualRevenue(s) * unitShare(s); // a unit's payout over a year at the current income (last 4 quarters)
export const payoutsTTM = s => s.quarters.slice(-4).reduce((a, q) => a + q.per, 0); // paid a unit, last 4 quarters
export const modelYield = s => Math.min(YIELD_MAX, Math.max(YIELD_MIN, riskRate(s).total - GROWTH));
export const modelValue = s => payoutYear(s) / modelYield(s); // the price at which a year of payouts earns the model yield
export function indexLevel(stocks) { // market value of every trading listing vs its value at the raise price, based at 1,000
  const live = stocks.filter(s => s.status === 'open');
  const base = live.reduce((a, s) => a + s.ipoPrice * s.shares, 0);
  return base ? 1000 * live.reduce((a, s) => a + s.last * s.shares, 0) / base : null;
}
export function listingProblems(f) {
  const p = [];
  if (!(f.months >= RULES.minMonths)) p.push(`Needs at least ${RULES.minMonths} months of income history.`);
  if (!(payoutOf(f) >= PAYOUT_MIN - 1e-9 && payoutOf(f) <= PAYOUT_MAX + 1e-9)) p.push(`Sell ${PAYOUT_MIN * 100}% to ${PAYOUT_MAX * 100}% of your income.`);
  if (!(total(f.sources) > 0)) p.push('Needs income in the last 12 months.');
  if (!(Number.isInteger(f.shares) && f.shares >= RULES.minUnits)) p.push(`Sell at least ${RULES.minUnits.toLocaleString('en-US')} units.`);
  return p;
}
// When the next CX-Q is due; overdue after 91 days, delinquent 30 days after that.
export function filingStatus(s, now) {
  if (s.status !== 'open') return null;
  const due = (s.quarters.length ? s.quarters[s.quarters.length - 1].t : s.opened) + FILING_DAYS * DAY;
  return { due, overdue: now > due, delinquent: now > due + GRACE_DAYS * DAY, missed: now > due + (MISSED_REPORTS - 1) * FILING_DAYS * DAY };
}
// Ledger checks: every unit accounted for, nobody below zero, no one offering units they don't have.
export function integrity(s) {
  const p = [], held = Object.values(s.holders).reduce((a, v) => a + v, 0);
  if ((s.status === 'open' || s.status === 'preopen') && held !== s.shares) p.push(`Holdings add up to ${held.toLocaleString('en-US')} units, not ${s.shares.toLocaleString('en-US')}.`);
  if (Object.values(s.holders).some(v => v < 0)) p.push('A holding is negative.');
  const offered = {};
  s.orders.filter(o => o.side === 'sell').forEach(o => add(offered, o.uid, o.qty));
  for (const [uid, q] of Object.entries(offered)) if (q > (s.holders[uid] || 0)) p.push(`Sell orders exceed holdings for one account (${q} offered, ${s.holders[uid] || 0} held).`);
  if (s.mmFund !== undefined && houseCash(s) < -0.01) p.push(`The market maker has spent ${money(-houseCash(s))} more than the exchange gave it.`);
  return p;
}

// Step 1, like an S-1: the creator files; the exchange checks identity, reviews and verifies.
export function newListing(f, creatorId, now) {
  const s = { ticker: f.ticker, name: f.name, handle: f.handle, platform: f.platform, niche: f.niche || '', creatorId,
    months: f.months, sources: f.sources, verified: [], shares: f.shares, float: f.shares, cash: 0, payout: payoutOf(f), // every unit is offered; the share of income is fixed from filing on
    idCode: f.idCode || null, idVerified: !creatorId, // example listings have no creator account to check
    status: 'review', applied: now, halt: null, raised: 0, volume: 0,
    iois: [], quarters: [], orders: [], events: [], holders: {}, flows: {}, basis: {}, divs: {} };
  log(s, 'filing', 'CX-1 listing application filed', now);
  return s;
}
export function confirmIdentity(s, now) {
  if (s.status !== 'review') throw new Error('Identity is checked during review.');
  s.idVerified = true;
  log(s, 'verify', 'Creator identity confirmed: verification code found on the creator’s profile', now);
}
// Step 2: approval sets the price range and opens the roadshow / book building.
export function approve(s, now, bookDays = 3) {
  if (s.status !== 'review') throw new Error('Only applications in review can be approved.');
  if (!s.idVerified) throw new Error('Confirm the creator’s identity first (verification code in their bio).');
  const p = listingProblems(s);
  if (p.length) throw new Error(p[0]);
  const v = modelValue(s);
  s.range = [r2(v * (1 - RANGE)), r2(v * (1 + RANGE))];
  s.status = 'roadshow'; s.approved = now; s.bookCloses = now + bookDays * DAY; s.iois = [];
  log(s, 'listing', `Approved. Price range ${money(s.range[0])}–${money(s.range[1])} a unit; bids are open for ${bookDays} day${bookDays === 1 ? '' : 's'}.`, now);
}
export function reject(s, reason, now) {
  if (s.status !== 'review') throw new Error('Only applications in review can be rejected.');
  s.status = 'rejected';
  log(s, 'reject', 'Application rejected: ' + reason, now);
}
// q = -1 for the application's 12-month figures, otherwise the index of a quarterly report
export function verifySource(s, q, key, now) {
  const f = q < 0 ? s : s.quarters[q];
  if (!f || !(key in f.sources)) throw new Error('That filing no longer exists.');
  f.verified = [...new Set([...(f.verified || []), key])];
  log(s, 'verify', `${SOURCES.find(x => x[0] === key)[1]} in ${q < 0 ? 'the CX-1' : `the Q${q + 1} report`} verified by the exchange`, now);
  if (s.status === 'open') quoteHouse(s, now); // the model value moved
}

// Step 3, book building: indications of interest (units + the most you'd pay).
export function demandAt(s, p) { return qty(s.iois.filter(b => b.price >= p)); }
export function checkIOI(stocks, s, b) {
  if (s.status !== 'roadshow') throw new Error('Bids for this raise are closed.');
  if (b.uid === s.creatorId) throw new Error('Creators cannot bid in their own raise.');
  if (!Number.isInteger(b.qty) || b.qty < 1) throw new Error('Enter a whole number of units.');
  const cap = r2(s.range[1] * MAX_OVER_RANGE);
  if (!(b.price >= s.range[0] && b.price <= cap)) throw new Error(`Bid between ${money(s.range[0])} and ${money(cap)} a unit.`);
  const a = account(stocks.filter(x => x.ticker !== s.ticker).concat([s]), b.uid);
  if (b.qty * b.price > a.free + 0.005) throw new Error(`That bid needs ${money(b.qty * b.price)} but you have ${money(a.free)} free.`);
}

// Step 4, pricing + allocation: a uniform-price auction over the book.
export function priceIPO(s, now) {
  if (s.status !== 'roadshow') throw new Error('Only raises taking bids can be priced.');
  const [lo, hi] = s.range, supply = s.float, cap = r2(hi * MAX_OVER_RANGE);
  const bids = s.iois.filter(b => b.price >= lo), demand = qty(bids), requested = {};
  s.iois.forEach(b => add(requested, b.uid, b.qty));
  if (demand < supply * MIN_SUBSCRIBED) {
    s.status = 'withdrawn'; s.iois = [];
    Object.keys(requested).forEach(uid => note(s, { uid, kind: 'withdrawn', qty: 0, requested: requested[uid], amount: 0, t: now }));
    log(s, 'withdrawn', `Raise called off: bids covered only ${Math.round(demand / supply * 100)}% of the units offered. Every bid was released.`, now);
    return null;
  }
  // the price is the highest bid at which demand still covers every share offered, capped 20% over the range
  let P = lo;
  for (const p of [...new Set(bids.map(b => b.price))].sort((a, b) => b - a)) if (qty(bids.filter(b => b.price >= p)) >= supply) { P = p; break; }
  P = Math.min(P, cap);
  const elig = bids.filter(b => b.price >= P).sort((a, b) => a.t - b.t), alloc = {};
  let sold = qty(elig);
  if (sold <= supply) elig.forEach(b => add(alloc, b.uid, b.qty)); // undersubscribed at the bottom of the range: everyone filled
  else { // bids above the price fill in full; bids at the price share what's left in proportion
    const above = elig.filter(b => b.price > P);
    const [full, share] = qty(above) <= supply ? [above, elig.filter(b => b.price === P)] : [[], elig];
    full.forEach(b => add(alloc, b.uid, b.qty));
    let left = supply - qty(full);
    const want = qty(share), got = share.map(b => Math.floor(b.qty * left / want));
    got.forEach((q, i) => add(alloc, share[i].uid, q));
    left -= got.reduce((a, q) => a + q, 0);
    for (let i = 0; left > 0; i = (i + 1) % share.length) if (got[i] < share[i].qty) { add(alloc, share[i].uid, 1); got[i]++; left--; } // rounding leftovers, earliest bids first
    sold = supply;
  }
  for (const [uid, q] of Object.entries(alloc)) {
    const c = r2(q * P);
    add(s.flows, uid, -c); add(s.basis, uid, c); add(s.holders, uid, q);
    note(s, { uid, kind: 'ipo', qty: q, requested: requested[uid], price: P, amount: -c, t: now });
  }
  Object.keys(requested).filter(uid => !alloc[uid]).forEach(uid => note(s, { uid, kind: 'ipo', qty: 0, requested: requested[uid], price: P, amount: 0, t: now }));
  const gross = r2(sold * P);
  s.raised = gross; s.cash = gross; // the money raised goes to the creator (CX takes no cut); s.cash is what's left of it for a buyback
  Object.assign(s, { ipoPrice: P, last: P, offered: supply, float: sold, shares: sold, subscribed: r2(demand / supply), allocations: alloc, requested, iois: [], status: 'preopen', priced: now });
  log(s, 'priced', `Raise priced at ${money(P)} a unit (range ${money(lo)}–${money(hi)}), ${(demand / supply).toFixed(1)}× subscribed. ${sold.toLocaleString('en-US')} units sold for ${money(gross)}.`, now);
  return { price: P, sold, alloc };
}

// Step 5, the opening auction: pre-open orders cross at the one price that trades the most units.
export function openingCross(s) {
  const buys = s.orders.filter(o => o.side === 'buy'), sells = s.orders.filter(o => o.side === 'sell');
  let best = null;
  for (const p of new Set(s.orders.map(o => o.price))) {
    const vol = Math.min(qty(buys.filter(o => o.price >= p)), qty(sells.filter(o => o.price <= p)));
    if (vol > 0 && (!best || vol > best.vol || (vol === best.vol && Math.abs(p - s.ipoPrice) < Math.abs(best.p - s.ipoPrice)))) best = { p, vol };
  }
  return best;
}
export function openTrading(s, now) {
  if (s.status !== 'preopen') throw new Error('Only priced raises can open.');
  const x = openingCross(s);
  if (x) {
    const buys = s.orders.filter(o => o.side === 'buy' && o.price >= x.p).sort((a, b) => b.price - a.price || a.t - b.t);
    const sells = s.orders.filter(o => o.side === 'sell' && o.price <= x.p).sort((a, b) => a.price - b.price || a.t - b.t);
    for (let left = x.vol, i = 0, j = 0; left > 0;) {
      const b = buys[i], a = sells[j], q = Math.min(b.qty, a.qty, left);
      fill(s, b.uid, a.uid, q, x.p, now, [b.id, a.id]);
      b.qty -= q; a.qty -= q; left -= q;
      if (!b.qty) i++;
      if (!a.qty) j++;
    }
    s.orders = s.orders.filter(o => o.qty > 0);
  }
  // the market maker's money: what the exchange paid for any units it took in the raise, plus 10% of the raise's value
  s.mmFund = r2(Math.max(0, -(s.flows[HOUSE] || 0)) + MM_FUND * s.ipoPrice * s.float);
  log(s, 'notice', `Market maker funded: the exchange put ${money(s.mmFund)} behind its quotes. When that's spent it stops buying.`, now);
  s.status = 'open'; s.opened = now; s.openPrice = x ? x.p : s.ipoPrice; s.quietUntil = now + QUIET_DAYS * DAY;
  quoteHouse(s, now);
  log(s, 'opened', `Trading opened at ${money(s.openPrice)}, ${s.openPrice >= s.ipoPrice ? '+' : ''}${((s.openPrice / s.ipoPrice - 1) * 100).toFixed(1)}% vs the raise price.`, now);
}

export function setHalt(s, reason, now) {
  if (s.status !== 'open') throw new Error('Only trading listings can be halted.');
  s.halt = reason ? { reason, t: now } : null;
  log(s, reason ? 'halt' : 'resume', reason ? 'Trading halted: ' + reason : 'Trading resumed', now);
}
export function fileEvent(s, text, now) { log(s, 'event', text, now); }

// House market maker: five price levels a side, 0.4% to 2% from the last trade, bigger further out, refreshed after
// every trade. It bids for up to 5% of the float, never more than the cash it has left, and sells only shares it holds.
// Quotes never cross someone's resting order (that would freeze the book).
export const houseCash = s => r2((s.mmFund || 0) + (s.flows[HOUSE] || 0));
export function quoteHouse(s, now) {
  s.orders = s.orders.filter(o => o.uid !== HOUSE);
  if (s.status !== 'open' || !s.last) return;
  const asks = s.orders.filter(o => o.side === 'sell').map(o => o.price), bids = s.orders.filter(o => o.side === 'buy').map(o => o.price);
  const W = MM_STEPS.length * (MM_STEPS.length + 1) / 2, budget = Math.ceil(s.float * 0.05), held = s.holders[HOUSE] || 0;
  let bid = asks.length ? Math.min(...asks) : Infinity, ask = bids.length ? Math.max(...bids) : 0, offered = 0;
  const buys = [];
  MM_STEPS.forEach((k, i) => {
    bid = r2(Math.min(s.last * (1 - k), bid - 0.01)); ask = r2(Math.max(s.last * (1 + k), ask + 0.01));
    if (bid >= 0.01) buys.push({ id: `hb${now}-${i}`, uid: HOUSE, side: 'buy', qty: Math.ceil(budget * (i + 1) / W), price: bid, t: now });
    const q = i === MM_STEPS.length - 1 ? held - offered : Math.floor(held * (i + 1) / W);
    if (q > 0) { s.orders.push({ id: `ha${now}-${i}`, uid: HOUSE, side: 'sell', qty: q, price: ask, t: now }); offered += q; }
  });
  const need = buys.reduce((a, o) => a + o.qty * o.price, 0), k = Math.min(1, Math.max(0, houseCash(s)) / (need || 1)); // shrink the bids to the cash left
  for (const o of buys) { o.qty = Math.floor(o.qty * k); if (o.qty > 0) s.orders.push(o); }
}

// Trading by day, kept on the listing for the buyback price: s.daily = [[day number, shares, dollars], ...], the last 90 days.
// fill() adds every trade; the server replays the trade file into listings filed before this existed.
export function tally(s, t, q, cash) {
  const d = Math.floor(t / DAY), b = (s.daily ||= [])[s.daily.length - 1];
  if (b && b[0] === d) { b[1] += q; b[2] = r2(b[2] + cash); } else s.daily = [...s.daily.filter(x => x[0] > d - BUYBACK_DAYS), [d, q, cash]];
}
// The buyback price: the average trade price over the last 90 days (each unit traded counts once) plus 20%, never below
// the raise price fans paid. No trades in that time: the last trade price, which is the raise price if it never traded.
export function buybackPrice(s, now) {
  const d = Math.floor(now / DAY), recent = (s.daily || []).filter(x => x[0] > d - BUYBACK_DAYS), q = recent.reduce((a, x) => a + x[1], 0);
  return Math.max(s.ipoPrice || 0, r2((q ? recent.reduce((a, x) => a + x[2], 0) / q : s.last) * (1 + BUYBACK_PREMIUM)));
}
// `oids` are the buy and sell order ids, so each fill shows under its order. No trading fee: CX takes no cut of trades.
export function fill(s, buyer, seller, q, p, now, oids = []) {
  const cash = r2(q * p), h = s.holders[seller], soldBasis = r2(s.basis[seller] * q / h);
  add(s.flows, buyer, -cash); add(s.basis, buyer, cash); add(s.holders, buyer, q);
  add(s.flows, seller, cash);
  s.basis[seller] = r2(s.basis[seller] - soldBasis);
  s.holders[seller] = h - q;
  if (!s.holders[seller]) { delete s.holders[seller]; delete s.basis[seller]; }
  note(s, { uid: buyer, kind: 'buy', oid: oids[0], qty: q, price: p, amount: -cash, t: now });
  note(s, { uid: seller, kind: 'sell', oid: oids[1], qty: q, price: p, amount: cash, realized: r2(cash - soldBasis), t: now });
  s.last = p; s.volume += q; tally(s, now, q, cash);
  if (![buyer, seller].every(u => u === HOUSE || u === PUBLIC)) { s.realVolume = r2((s.realVolume || 0) + cash); s.realTrades = (s.realTrades || 0) + 1; } // traction counts people, not the simulation
  s.seq = (s.seq || 0) + 1;
  (s.fresh ||= []).push({ id: s.seq, t: now, p, q, b: buyer, s: seller }); // every execution, kept for good: the server moves these to the listing's trade file
}

// The protective limit a market order uses: 5% through the last trade.
export function marketLimit(s, side) { return r2(s.last * (side === 'buy' ? 1.05 : 0.95)); }

// Price-time priority. In the pre-open, orders only rest; they match in the opening auction.
// `o.ioc` (market orders) fills what it can right away and cancels the rest.
export function placeOrder(s, o) {
  if (s.status !== 'open' && s.status !== 'preopen') throw new Error('This listing is not trading yet.');
  if (s.halt) throw new Error('Trading is halted: ' + s.halt.reason);
  const ref = s.status === 'preopen' ? s.ipoPrice : s.last;
  if (o.price > r2(ref * (1 + BAND)) || o.price < r2(ref * (1 - BAND)))
    throw new Error(`Price must be within 25% of ${s.status === 'preopen' ? 'the raise price' : 'the last trade'}: ${money(ref * (1 - BAND))}–${money(ref * (1 + BAND))}.`);
  if (s.orders.filter(r => r.uid === o.uid).length >= MAX_OPEN_ORDERS) throw new Error(`You can have at most ${MAX_OPEN_ORDERS} open orders on one listing. Cancel some first.`);
  const crosses = r => r.side !== o.side && (o.side === 'buy' ? r.price <= o.price : r.price >= o.price);
  const opp = s.orders.filter(crosses).sort((a, b) => (o.side === 'buy' ? a.price - b.price : b.price - a.price) || a.t - b.t);
  if (opp.some(r => r.uid === o.uid)) throw new Error('This would trade with one of your own orders. Cancel that order first.');
  if (s.status === 'preopen' && o.ioc) throw new Error('Market orders start when trading opens. Use a limit order for the opening auction.');
  o.q0 = o.qty; // the size as placed, so its owner can see how much has filled
  note(s, { uid: o.uid, kind: 'placed', oid: o.id, side: o.side, qty: o.qty, price: o.price, market: !!o.ioc, ...(o.replaces ? { replaces: o.replaces } : {}), t: o.t });
  if (s.status === 'preopen') {
    s.orders.push(o);
    return { filled: 0, cost: 0, resting: o.qty, cancelled: 0, preopen: true };
  }
  let filled = 0, cost = 0;
  for (const r of opp) {
    const q = Math.min(o.qty, r.qty);
    if (!q) break;
    const [buyer, seller] = o.side === 'buy' ? [o.uid, r.uid] : [r.uid, o.uid];
    fill(s, buyer, seller, q, r.price, o.t, o.side === 'buy' ? [o.id, r.id] : [r.id, o.id]);
    r.qty -= q; o.qty -= q; filled += q; cost += q * r.price;
  }
  s.orders = s.orders.filter(r => r.qty > 0);
  const cancelled = o.ioc ? o.qty : 0;
  if (cancelled) noteCancel(s, o, cancelled, 'market', o.t);
  if (o.qty > 0 && !o.ioc) s.orders.push(o);
  if (filled) quoteHouse(s, o.t); // the market maker follows the new last price
  return { filled, cost: r2(cost), resting: o.ioc ? 0 : o.qty, cancelled };
}

// A quarterly report (CX-Q): gross income by source. The units' share of it is paid to every holder right away, off the top,
// before any costs. `verified` lists the income sources the exchange could check.
export function reportQuarter(s, src, verified, note_, now) {
  if (s.status !== 'open') throw new Error('Only trading listings file quarterly reports.');
  if (Object.values(src).some(v => !(v >= 0))) throw new Error('Enter each amount in dollars, 0 or more.');
  const revenue = r2(total(src)), per = revenue * unitShare(s);
  let paid = 0;
  for (const [uid, h] of Object.entries(s.holders)) {
    const amt = r2(h * per); paid += amt;
    add(s.flows, uid, amt); add(s.divs, uid, amt);
    if (amt) note(s, { uid, kind: 'payout', qty: h, price: per, amount: amt, t: now });
  }
  paid = r2(paid);
  s.quarters.push({ sources: src, verified, revenue, paid, per, px: s.last, note: (note_ || '').slice(0, 500), t: now }); // px: the price when it was filed
  log(s, 'report', `Q${s.quarters.length} report: ${money(revenue)} income. Payout ${money(per)} a unit, ${money(paid)} to holders.`, now);
  if (s.halt && s.halt.late) { s.halt = null; log(s, 'resume', 'Trading resumed: the overdue quarterly report is filed', now); }
  quoteHouse(s, now);
  return paid;
}
// A report with the last quarter's figures (or a quarter of the CX-1's): how the exchange files for the example creators,
// who have no one to file for them.
export function fileAsBefore(s, now) {
  const q = s.quarters[s.quarters.length - 1] || { sources: Object.fromEntries(Object.entries(s.sources).map(([k, v]) => [k, Math.round(v / 4)])), verified: s.verified || [] };
  return reportQuarter(s, { ...q.sources }, [...(q.verified || [])], '', now);
}
// The late-filing rule: 30 days after a missed CX-Q, trading halts until the report is filed.
export function haltIfLate(s, now) {
  const f = filingStatus(s, now);
  if (!f || !f.delinquent || s.halt) return false;
  s.halt = { reason: 'Late filer: the quarterly report (CX-Q) is more than 30 days overdue', t: now, late: true };
  log(s, 'halt', 'Trading halted automatically: the CX-Q is more than 30 days overdue. It resumes when the report is filed.', now);
  return true;
}
// The buyback: the creator buys every unit held by others at buybackPrice, and holders must sell. What's left of the money
// raised pays first, the creator's own account the rest. The creator then holds every unit and trading ends for good.
// `creatorId` is the creator's account; example listings have none, so their simulated creator (CREATOR) pays.
// `forced`: two missed reports or the creator quitting. Otherwise there's a blackout: once a quarter is over (its CX-Q is due)
// and until that report is filed, the creator knows numbers fans don't, so no voluntary buyback.
export const BLACKOUT = 'Blackout: you can’t buy back until this quarter’s report is filed, because you know numbers fans don’t have yet.';
export function buyBack(s, creatorId, reason, now, forced = false) {
  if (s.status !== 'open') throw new Error('Only trading listings can be bought back.');
  if (!forced && filingStatus(s, now).overdue) throw new Error(BLACKOUT);
  const price = buybackPrice(s, now);
  let paid = 0, bought = 0;
  for (const [uid, h] of Object.entries(s.holders)) {
    if (uid === CREATOR || uid === creatorId || !h) continue;
    const amt = r2(h * price); paid += amt; bought += h;
    add(s.flows, uid, amt);
    note(s, { uid, kind: 'buyback', qty: h, price, amount: amt, realized: r2(amt - (s.basis[uid] || 0)), t: now });
  }
  paid = r2(paid);
  const fromCash = r2(Math.min(Math.max(0, s.cash), paid)), fromCreator = r2(paid - fromCash);
  // ponytail: the creator's account can go below zero to cover a forced buyback (a debt they owe), with no limit, interest or collection; a real version would hold a bond or escrow
  if (fromCreator) { add(s.flows, creatorId || CREATOR, -fromCreator); note(s, { uid: creatorId || CREATOR, kind: 'buyback', qty: bought, price, amount: -fromCreator, t: now }); }
  for (const o of s.orders) noteCancel(s, o, o.qty, 'bought back', now);
  Object.assign(s, { cash: r2(s.cash - fromCash), holders: { [CREATOR]: s.shares }, basis: {}, orders: [], halt: null, status: 'closed', closed: now, closePer: price, boughtBack: now });
  log(s, 'buyback', `Bought back: ${reason}. The creator bought every unit held by others at ${money(price)} (the ${BUYBACK_DAYS}-day average trade price plus ${BUYBACK_PREMIUM * 100}%, never below the raise price), ${money(paid)} in all, ${money(fromCash)} of it from the money raised. Trading has ended.`, now);
  return paid;
}
// Two CX-Qs missed in a row and the creator must buy back every unit.
export function buyBackIfMissed(s, now) {
  const f = filingStatus(s, now);
  if (!f || !f.missed) return false;
  buyBack(s, s.creatorId, 'missed two quarterly reports', now, true);
  return true;
}

export function account(stocks, uid) {
  let cash = START_CASH, value = 0, reserved = 0, divs = 0;
  for (const s of stocks) {
    cash += s.flows[uid] || 0; divs += s.divs[uid] || 0;
    value += (s.holders[uid] || 0) * (s.last || 0);
    for (const o of s.orders) if (o.uid === uid && o.side === 'buy') reserved += o.qty * o.price;
    for (const b of s.iois || []) if (b.uid === uid) reserved += b.qty * b.price;
  }
  return { cash: r2(cash), value: r2(value), worth: r2(cash + value), reserved: r2(reserved), free: r2(cash - reserved), divs: r2(divs) };
}
// `s` is the listing being traded; `stocks` supplies the trader's other positions.
export function checkOrder(stocks, s, o) {
  if (o.uid === s.creatorId) throw new Error('Creators cannot trade their own units.');
  if (!Number.isInteger(o.qty) || o.qty < 1) throw new Error('Enter a whole number of units.');
  if (!(o.price >= 0.01)) throw new Error('Enter a price of at least $0.01.');
  const a = account(stocks.filter(x => x.ticker !== s.ticker).concat([s]), o.uid);
  const need = o.qty * o.price;
  if (o.side === 'buy' && need > a.free + 0.005) throw new Error(`That order needs ${money(need)}, but you have ${money(a.free)} free.`);
  if (o.side === 'sell') {
    const free = (s.holders[o.uid] || 0) - qty(s.orders.filter(x => x.uid === o.uid && x.side === 'sell'));
    if (o.qty > free) throw new Error(`You have ${free} unit${free === 1 ? '' : 's'} free to sell.`);
  }
}

// Opening an account: what a broker or crowdfunding portal asks before you can trade. The browser shows these, the server checks them.
export const US_STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida', 'Georgia',
  'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi',
  'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon',
  'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];
export const KYC = { // the suitability questions: [stored value, what the person sees]
  job: [['employed', 'Employed'], ['self', 'Self-employed'], ['student', 'Student'], ['retired', 'Retired'], ['none', 'Not working']],
  exp: [['none', 'None yet'], ['some', 'Some: I’ve bought stocks or funds'], ['lots', 'A lot: I trade often']],
  goal: [['growth', 'Grow my money over years'], ['income', 'Income from payouts'], ['support', 'Back creators I like'], ['speculate', 'Short-term trading']],
  risk: [['low', 'Low: I don’t want to lose much'], ['medium', 'Medium'], ['high', 'High: I could afford to lose it all']],
};
export const QUIZ = [ // Reg CF asks investors to show they understand the risks: [question, answers, the right one, why]
  ['If a creator’s income drops, what can happen to your units?', ['They can lose most or all of their value', 'CX pays back what you put in', 'Nothing, the price is protected'], 0,
    'Units pay a share of the creator’s income. If it drops, payouts shrink, the price can fall to nothing, and nobody pays you back.'],
  ['Are payouts guaranteed?', ['Yes, every quarter', 'No. They’re a share of income, and income can drop to zero', 'Only in the first year'], 1,
    'Payouts are a set share of what the creator earns. A quarter with no income pays nothing.'],
  ['Can you always sell your units when you want to?', ['Yes, CX always buys them back', 'No. There may be no buyer, or only at a much lower price', 'Yes, at the price you paid'], 1,
    'Selling needs a buyer. Real units also can’t be resold for their first 12 months.'],
];
export const quizOk = a => Array.isArray(a) && a.length === QUIZ.length && QUIZ.every((q, i) => a[i] === q[2]);
export const AGREEMENTS = ['terms', 'risks', 'privacy', 'esign']; // terms of use, risk disclosure, privacy policy, electronic delivery
// Reg CF's cap on what one person can put into crowdfunding offerings in 12 months (17 CFR 227.100(a)(2), amounts since 2022).
// Accredited investors (income over $200K, or net worth over $1M not counting their home) have no cap.
export function cfLimit(income, worth) {
  if (income > 200000 || worth > 1e6) return Infinity;
  const m = Math.max(income, worth);
  return Math.round(income < 124000 || worth < 124000 ? Math.max(2500, 0.05 * m) : Math.min(124000, 0.1 * m));
}
