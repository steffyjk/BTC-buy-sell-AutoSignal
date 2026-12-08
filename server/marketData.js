// Yahoo Finance market data proxy shared by the Vite dev server and the Vercel function.
// Yahoo blocks browser calls (no CORS headers), so the app always talks to this endpoint.

const YAHOO_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart';

// Yahoo has no XAU/USD spot symbol, so gold uses COMEX gold futures as the closest free proxy.
export const MARKET_ASSETS = {
  ndx: { symbol: '^NDX', label: 'NASDAQ 100' },
  btc: { symbol: 'BTC-USD', label: 'Bitcoin' },
  gold: { symbol: 'GC=F', label: 'Gold' },
  oil: { symbol: 'CL=F', label: 'Crude Oil (WTI)' },
};

export const RANGE_CONFIG = {
  '1D': { range: '1d', interval: '5m' },
  '5D': { range: '5d', interval: '15m' },
  '1M': { range: '1mo', interval: '60m' },
  '3M': { range: '3mo', interval: '1d' },
  YTD: { range: 'ytd', interval: '1d' },
  '1Y': { range: '1y', interval: '1d' },
  '5Y': { range: '5y', interval: '1wk' },
};

const CACHE_TTL_MS = 10_000;
const FETCH_TIMEOUT_MS = 10_000;
const cache = new Map();

async function fetchSymbol(symbol, range, interval) {
  const url = `${YAHOO_BASE}/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
  const response = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Yahoo Finance responded with HTTP ${response.status}`);
  }

  const payload = await response.json();
  const result = payload?.chart?.result?.[0];
  if (!result) {
    throw new Error(payload?.chart?.error?.description || 'Yahoo Finance returned no data');
  }

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const points = [];

  for (let i = 0; i < timestamps.length; i += 1) {
    const close = closes[i];
    if (typeof close !== 'number' || !Number.isFinite(close)) continue;
    points.push({ t: timestamps[i], c: close });
  }

  // Yahoo's last bar can lag the live quote; append the market price when it is newer.
  const meta = result.meta || {};
  const lastPoint = points[points.length - 1];
  if (
    typeof meta.regularMarketPrice === 'number' &&
    meta.regularMarketPrice > 0 &&
    typeof meta.regularMarketTime === 'number' &&
    (!lastPoint || meta.regularMarketTime > lastPoint.t)
  ) {
    points.push({ t: meta.regularMarketTime, c: meta.regularMarketPrice });
  }

  return points;
}

export async function getMarketData(rangeKey) {
  const cached = cache.get(rangeKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.payload;
  }

  const config = RANGE_CONFIG[rangeKey];
  if (!config) {
    throw new Error(`Unsupported range: ${rangeKey}`);
  }

  const entries = Object.entries(MARKET_ASSETS);
  const series = {};
  const errors = {};

  await Promise.all(
    entries.map(async ([key, asset]) => {
      try {
        series[key] = await fetchSymbol(asset.symbol, config.range, config.interval);
      } catch (error) {
        series[key] = [];
        errors[key] = error.message || 'Request failed';
      }
    })
  );

  if (entries.every(([key]) => series[key].length === 0)) {
    throw new Error('Yahoo Finance did not return any market data');
  }

  const payload = {
    range: rangeKey,
    interval: config.interval,
    updated: Date.now(),
    series,
    errors,
  };

  cache.set(rangeKey, { at: Date.now(), payload });
  return payload;
}

export async function handleMarketRequest(req, res) {
  const url = new URL(req.url || '/', 'http://localhost');
  const rangeKey = String(url.searchParams.get('range') || 'YTD').toUpperCase();

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');

  if (!RANGE_CONFIG[rangeKey]) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: `Unsupported range: ${rangeKey}` }));
    return;
  }

  try {
    const payload = await getMarketData(rangeKey);
    res.statusCode = 200;
    res.end(JSON.stringify(payload));
  } catch (error) {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: error.message || 'Market data unavailable' }));
  }
}
