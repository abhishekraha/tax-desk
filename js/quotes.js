/**
 * Optional live FX & quote lookup for static GitHub Pages Tax Desk.
 * Falls back gracefully to built-in FX defaults and manual sell price entry.
 */

const DEFAULT_FX_RATES = Object.freeze({
  USD: 1.0,
  INR: 85.0,
  EUR: 0.92,
  GBP: 0.79,
  AED: 3.6725,
  RUB: 96.0,
  CAD: 1.39,
  AUD: 1.54,
  JPY: 152.0,
  HKD: 7.78,
  CHF: 0.88,
  CNY: 7.25,
  BRL: 5.8,
  KRW: 1390.0
});

let cachedFx = { ...DEFAULT_FX_RATES };

export async function fetchLiveFxRates() {
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' });
    if (!res.ok) return { rates: cachedFx, live: false };
    const data = await res.json();
    if (data && data.rates) {
      cachedFx = { ...DEFAULT_FX_RATES, ...data.rates, USD: 1.0 };
      return { rates: cachedFx, live: true };
    }
  } catch {
    // Offline or blocked — use defaults
  }
  return { rates: cachedFx, live: false };
}

export function getFxRates() {
  return cachedFx;
}

export function convertCurrency(amount, fromCode, toCode, rates = cachedFx) {
  if (!Number.isFinite(amount)) return 0;
  const from = String(fromCode || 'USD').toUpperCase();
  const to = String(toCode || 'USD').toUpperCase();
  if (from === to) return amount;
  const rFrom = rates[from] || 1;
  const rTo = rates[to] || 1;
  return (amount / rFrom) * rTo;
}

/**
 * Optional live quote lookup via user-configured CORS proxy or direct Yahoo Finance endpoint.
 * Returns { price, currency, source } or throws a user-friendly error when CORS blocks direct browser access.
 */
export async function fetchLiveQuote(symbol, proxyBaseUrl = '') {
  const clean = String(symbol || '').trim().toUpperCase();
  if (!clean) throw new Error('Symbol is required');
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(clean)}?range=1d&interval=1d`;
  const targetUrl = proxyBaseUrl
    ? `${proxyBaseUrl.replace(/\/$/, '')}/${yahooUrl}`
    : yahooUrl;

  const res = await fetch(targetUrl);
  if (!res.ok) {
    throw new Error(`Quote lookup failed (HTTP ${res.status})`);
  }
  const data = await res.json();
  const meta = data?.chart?.result?.[0]?.meta;
  const price = meta?.regularMarketPrice;
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`No live price returned for ${clean}`);
  }
  return {
    symbol: clean,
    price: Number(price),
    currency: meta?.currency || 'USD',
    source: proxyBaseUrl ? 'Yahoo (via proxy)' : 'Yahoo Finance'
  };
}

/**
 * Optional live Yahoo Finance symbol search via user-configured CORS proxy.
 */
export async function searchYahooSymbols(query, proxyBaseUrl = '') {
  const clean = String(query || '').trim();
  if (!clean || !proxyBaseUrl) return [];
  const yahooUrl = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(clean)}&quotesCount=8&newsCount=0`;
  const targetUrl = `${proxyBaseUrl.replace(/\/$/, '')}/${yahooUrl}`;
  const res = await fetch(targetUrl);
  if (!res.ok) return [];
  const data = await res.json();
  const quotes = Array.isArray(data?.quotes) ? data.quotes : [];
  return quotes
    .filter(q => q?.symbol && (q.quoteType === 'EQUITY' || q.quoteType === 'ETF' || !q.quoteType))
    .slice(0, 8)
    .map(q => ({
      symbol: String(q.symbol).toUpperCase(),
      name: q.shortname || q.longname || q.symbol,
      exchange: q.exchDisp || q.exchange || ''
    }));
}
