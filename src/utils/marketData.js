// Client helpers for the AllInOne market comparison endpoint.

export const RANGE_OPTIONS = ['1D', '5D', '1M', '3M', 'YTD', '1Y', '5Y'];

export const MARKET_ASSETS = [
  { key: 'ndx', label: 'NASDAQ 100', color: '#3b82f6' },
  { key: 'btc', label: 'Bitcoin', color: '#f59e0b' },
  { key: 'gold', label: 'Gold', color: '#d4af37' },
  { key: 'oil', label: 'Crude Oil', color: '#22c55e' },
];

export async function fetchMarketComparison(range) {
  const response = await fetch(`/api/market?range=${encodeURIComponent(range)}`);
  if (!response.ok) {
    let message = `Market data request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body?.error) message = body.error;
    } catch {
      // Ignore non-JSON error bodies.
    }
    throw new Error(message);
  }
  return response.json();
}
