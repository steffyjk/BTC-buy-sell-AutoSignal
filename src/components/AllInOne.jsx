import { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, LineSeries, LineStyle } from 'lightweight-charts';
import { fetchMarketComparison, MARKET_ASSETS, RANGE_OPTIONS } from '../utils/marketData';

const REFRESH_MS = 15_000;

function normalizeToPercent(points) {
  if (!Array.isArray(points) || points.length === 0) return [];

  const base = points.find((point) => Number.isFinite(point.c) && point.c > 0)?.c;
  if (!base) return [];

  const seen = new Set();
  const data = [];
  for (const point of points) {
    if (!Number.isFinite(point.t) || !Number.isFinite(point.c) || seen.has(point.t)) continue;
    seen.add(point.t);
    data.push({ time: point.t, value: (point.c / base - 1) * 100 });
  }
  return data;
}

function formatPercent(value) {
  if (!Number.isFinite(value)) return '--';
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;
}

function Chart({ data, theme, themeName, rangeKey }) {
  const containerRef = useRef(null);
  const chartRef = useRef(null);
  const seriesRefs = useRef({});
  const fittedRangeRef = useRef(null);

  // Create the chart whenever the theme changes.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: theme.background },
        textColor: theme.textColor,
      },
      grid: {
        vertLines: { color: theme.gridColor },
        horzLines: { color: theme.gridColor },
      },
      width: container.clientWidth,
      height: container.clientHeight,
      timeScale: {
        timeVisible: false,
        secondsVisible: false,
        borderColor: theme.borderColor,
      },
      rightPriceScale: {
        borderColor: theme.borderColor,
        scaleMargins: { top: 0.08, bottom: 0.08 },
      },
      crosshair: {
        mode: 1,
        vertLine: { color: theme.crosshairColor, width: 1, style: 2 },
        horzLine: { color: theme.crosshairColor, width: 1, style: 2 },
      },
    });

    const series = {};
    for (const asset of MARKET_ASSETS) {
      series[asset.key] = chart.addSeries(LineSeries, {
        color: asset.color,
        lineWidth: 2,
        title: asset.label,
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
        priceFormat: {
          type: 'custom',
          formatter: (value) => formatPercent(value),
          minMove: 0.01,
        },
      });
    }

    series.ndx.createPriceLine({
      price: 0,
      color: theme.crosshairColor,
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: false,
      title: '',
    });

    chartRef.current = chart;
    seriesRefs.current = series;
    fittedRangeRef.current = null;

    const resizeObserver = new ResizeObserver(() => {
      if (!containerRef.current) return;
      chart.applyOptions({
        width: containerRef.current.clientWidth,
        height: containerRef.current.clientHeight,
      });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      seriesRefs.current = {};
      chartRef.current = null;
      chart.remove();
    };
  }, [themeName]);

  // Paint the normalized series and fit the view the first time a range arrives.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !data) return;

    for (const asset of MARKET_ASSETS) {
      const series = seriesRefs.current[asset.key];
      if (!series) continue;
      series.setData(normalizeToPercent(data.series?.[asset.key]));
    }

    chart.applyOptions({
      timeScale: { timeVisible: data.interval !== '1d' && data.interval !== '1wk' },
    });

    if (fittedRangeRef.current !== rangeKey) {
      chart.timeScale().fitContent();
      fittedRangeRef.current = rangeKey;
    }
  }, [data, rangeKey, themeName]);

  return <div ref={containerRef} className="allinone-chart" />;
}

function AllInOne({ themeName, theme, onClose, onToggleTheme }) {
  const [range, setRange] = useState('YTD');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let timer = null;

    const load = async () => {
      try {
        const payload = await fetchMarketComparison(range);
        if (!cancelled) {
          setData(payload);
          setError(null);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError.message);
        }
      }
    };

    setData(null);
    setError(null);
    load();
    timer = window.setInterval(load, REFRESH_MS);

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [range]);

  const lastValues = MARKET_ASSETS.map((asset) => {
    const points = data?.series?.[asset.key];
    if (!points || points.length < 2) return { ...asset, value: null, failed: Boolean(data?.errors?.[asset.key]) };
    const normalized = normalizeToPercent(points);
    return {
      ...asset,
      value: normalized.length > 0 ? normalized[normalized.length - 1].value : null,
      failed: Boolean(data?.errors?.[asset.key]),
    };
  });

  return (
    <div className="allinone-view">
      <div className="allinone-header">
        <button type="button" className="theme-toggle" onClick={onClose} title="Back to the signal bot">
          ← BOT
        </button>
        <div className="allinone-heading">
          <h2>AllInOne</h2>
          <span>NASDAQ 100 · Bitcoin · Gold · WTI Crude — % change comparison</span>
        </div>
        <div className="allinone-ranges" role="group" aria-label="Chart range">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              className={`range-btn${option === range ? ' active' : ''}`}
              onClick={() => setRange(option)}
              aria-pressed={option === range}
            >
              {option}
            </button>
          ))}
        </div>
        <button type="button" className="theme-toggle" onClick={onToggleTheme}>
          {themeName === 'white' ? 'NIGHT' : 'DAY'}
        </button>
      </div>

      <div className="allinone-legend">
        {lastValues.map((asset) => (
          <div className="legend-chip" key={asset.key}>
            <span className="legend-dot" style={{ background: asset.color }} />
            <span className="legend-name">{asset.label}</span>
            <span className={`legend-value${asset.value === null ? '' : asset.value >= 0 ? ' up' : ' down'}`}>
              {asset.failed ? 'n/a' : formatPercent(asset.value)}
            </span>
          </div>
        ))}
      </div>

      <Chart data={data} theme={theme} themeName={themeName} rangeKey={range} />

      <div className="allinone-foot">
        <span>{error ? `Error: ${error}` : 'Data: Yahoo Finance · gold via COMEX futures (GC=F) · auto-refresh 15s'}</span>
        <span>{data ? `Updated ${new Date(data.updated).toLocaleTimeString()}` : 'Loading…'}</span>
      </div>
    </div>
  );
}

export default AllInOne;
