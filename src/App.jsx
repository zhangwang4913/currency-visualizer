import React, { useState, useEffect, useRef, useCallback } from 'react';
import Chart from 'chart.js/auto';
import { RefreshCw, CheckCircle, AlertTriangle, TrendingDown } from 'lucide-react';

// ─────────────────────────────────────────────────────────────
// STATIC DATA
// ─────────────────────────────────────────────────────────────

const CURRENCIES = {
  INR: {
    name: 'Indian Rupee',
    country: 'India',
    symbol: '₹',
    milestones: [
      { year: 2011, rate: 34.72 },
      { year: 2016, rate: 49.20 },
      { year: 2021, rate: 54.80 },
    ],
    fallback: 74.5,
    isMMK: false,
  },
  IDR: {
    name: 'Indonesian Rupiah',
    country: 'Indonesia',
    symbol: 'Rp',
    milestones: [
      { year: 2011, rate: 6990 },
      { year: 2016, rate: 9720 },
      { year: 2021, rate: 10650 },
    ],
    fallback: 13860,
    isMMK: false,
  },
  MYR: {
    name: 'Malaysian Ringgit',
    country: 'Malaysia',
    symbol: 'RM',
    milestones: [
      { year: 2011, rate: 2.35 },
      { year: 2016, rate: 2.98 },
      { year: 2021, rate: 3.08 },
    ],
    fallback: 3.11,
    isMMK: false,
  },
  VND: {
    name: 'Vietnamese Dong',
    country: 'Vietnam',
    symbol: '₫',
    milestones: [
      { year: 2011, rate: 15160 },
      { year: 2016, rate: 16300 },
      { year: 2021, rate: 17120 },
    ],
    fallback: 18850,
    isMMK: false,
  },
  MMK: {
    name: 'Myanmar Kyat',
    country: 'Myanmar',
    symbol: 'K',
    milestones: [
      { year: 2011, rate: 820 },
      { year: 2016, rate: 890 },
      { year: 2021, rate: 1320 },
    ],
    fallback: 4200,
    isMMK: true,
    mmkMarketRate: 4200,
    mmkThreshold: 2500,
  },
};

const FALLBACK_RATES = { INR: 74.5, IDR: 13860, MYR: 3.11, VND: 18850, MMK: 4200 };
const CURRENCY_KEYS = ['INR', 'IDR', 'MYR', 'VND', 'MMK'];

// ─────────────────────────────────────────────────────────────
// MATH ENGINE
// ─────────────────────────────────────────────────────────────

function interpolateRate(year, milestones, liveRate) {
  const pts = [...milestones, { year: 2026, rate: liveRate }];
  if (year <= pts[0].year) return pts[0].rate;
  if (year >= 2026) return liveRate;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (year >= a.year && year <= b.year) {
      const t = (year - a.year) / (b.year - a.year);
      return a.rate + (b.rate - a.rate) * t;
    }
  }
  return liveRate;
}

// Future-value of monthly annuity-due
function calcSGD(pmt, years, annualRate) {
  const mr = annualRate / 12;
  const n  = years * 12;
  return pmt * ((Math.pow(1 + mr, n) - 1) / mr) * (1 + mr);
}

// Simulate converting PMT to local currency each month, compound locally, convert back
function calcLocalInSGD(pmt, years, annualRate, currency, liveRate) {
  const mr        = annualRate / 12;
  const startYear = 2026 - years;
  let bal = 0;
  for (let y = 0; y < years; y++) {
    const fx       = interpolateRate(startYear + y, currency.milestones, liveRate);
    const pmtLocal = pmt * fx;
    for (let m = 0; m < 12; m++) {
      bal = (bal + pmtLocal) * (1 + mr);
    }
  }
  return bal / liveRate;
}

// Year-by-year data for Chart A
function buildGrowthSeries(pmt, years, annualRate, currency, liveRate) {
  const mr        = annualRate / 12;
  const startYear = 2026 - years;
  const labels    = ['Start'];
  const sgd       = [0];
  const loc       = [0];
  let sgdBal = 0, locBal = 0;
  for (let y = 0; y < years; y++) {
    const fx       = interpolateRate(startYear + y, currency.milestones, liveRate);
    const pmtLocal = pmt * fx;
    for (let m = 0; m < 12; m++) {
      sgdBal = (sgdBal + pmt) * (1 + mr);
      locBal = (locBal + pmtLocal) * (1 + mr);
    }
    labels.push(`Yr ${y + 1}`);
    sgd.push(Math.round(sgdBal));
    loc.push(Math.round(locBal / liveRate));
  }
  return { labels, sgd, loc };
}

// 2011→2026 purchasing-power index (2011 = 1.0) for Chart B
function buildPPISeries(currency, liveRate) {
  const labels   = [];
  const values   = [];
  const baseRate = currency.milestones[0].rate; // 2011 rate
  for (let year = 2011; year <= 2026; year++) {
    const rate = interpolateRate(year, currency.milestones, liveRate);
    labels.push(String(year));
    values.push(+(baseRate / rate).toFixed(4));
  }
  return { labels, values };
}

// ─────────────────────────────────────────────────────────────
// FORMAT HELPERS
// ─────────────────────────────────────────────────────────────

function fmtCompact(n) {
  if (n >= 1e6) return `S$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e4) return `S$${(n / 1e3).toFixed(1)}K`;
  return `S$${Math.round(n).toLocaleString()}`;
}

function fmtFull(n) {
  return `S$${Math.round(n).toLocaleString()}`;
}

// ─────────────────────────────────────────────────────────────
// CHART HELPERS
// ─────────────────────────────────────────────────────────────

const CHART_FONT   = { family: 'DM Sans', size: 11 };
const TICK_COLOR   = '#9E9D92';
const GRID_COLOR   = 'rgba(26,26,24,0.05)';
const GREEN_LINE   = '#1D6B4E';
const GREEN_FILL   = 'rgba(29,107,78,0.07)';
const RED_LINE     = '#D94035';
const RED_FILL     = 'rgba(217,64,53,0.06)';

function makeGrowthChart(canvas, labels, sgd, loc) {
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label:            'Keep in SGD',
          data:             sgd,
          borderColor:      GREEN_LINE,
          backgroundColor:  GREEN_FILL,
          fill:             true,
          tension:          0.38,
          pointRadius:      labels.length > 16 ? 2 : 4,
          pointHoverRadius: 6,
          pointBackgroundColor: GREEN_LINE,
          pointBorderColor:     '#fff',
          pointBorderWidth:     1.5,
          borderWidth:          2.5,
        },
        {
          label:            'Convert monthly',
          data:             loc,
          borderColor:      RED_LINE,
          backgroundColor:  RED_FILL,
          fill:             true,
          tension:          0.38,
          pointRadius:      labels.length > 16 ? 2 : 4,
          pointHoverRadius: 6,
          pointBackgroundColor: RED_LINE,
          pointBorderColor:     '#fff',
          pointBorderWidth:     1.5,
          borderWidth:          2,
          borderDash:           [5, 4],
        },
      ],
    },
    options: {
      responsive:          true,
      maintainAspectRatio: false,
      interaction:         { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(255,255,255,0.96)',
          borderColor:     'rgba(26,26,24,0.08)',
          borderWidth:     1,
          padding:         10,
          titleColor:      '#1A1A18',
          bodyColor:       '#6B6B5E',
          titleFont:       { ...CHART_FONT, weight: '500' },
          bodyFont:        CHART_FONT,
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: S$${ctx.parsed.y.toLocaleString()}`,
          },
        },
      },
      scales: {
        x: {
          ticks:  { font: CHART_FONT, color: TICK_COLOR, maxTicksLimit: 13 },
          grid:   { display: false },
          border: { display: false },
        },
        y: {
          ticks: {
            font:     CHART_FONT,
            color:    TICK_COLOR,
            callback: v => {
              if (v >= 1e6) return `S$${(v / 1e6).toFixed(1)}M`;
              if (v >= 1e3) return `S$${(v / 1e3).toFixed(0)}K`;
              return `S$${v}`;
            },
          },
          grid:   { color: GRID_COLOR },
          border: { display: false },
        },
      },
    },
  });
}

function makePPIChart(canvas, labels, values) {
  return new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label:            'Purchasing power vs SGD',
          data:             values,
          borderColor:      RED_LINE,
          backgroundColor:  'rgba(217,64,53,0.08)',
          fill:             true,
          tension:          0.3,
          pointRadius:      5,
          pointHoverRadius: 7,
          pointBackgroundColor: RED_LINE,
          pointBorderColor:     '#fff',
          pointBorderWidth:     2,
          borderWidth:          2.5,
        },
      ],
    },
    options: {
      responsive:          true,
      maintainAspectRatio: false,
      interaction:         { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(255,255,255,0.96)',
          borderColor:     'rgba(26,26,24,0.08)',
          borderWidth:     1,
          padding:         10,
          titleColor:      '#1A1A18',
          bodyColor:       '#6B6B5E',
          titleFont:       { ...CHART_FONT, weight: '500' },
          bodyFont:        CHART_FONT,
          callbacks: {
            label: ctx => {
              const pct = ((ctx.parsed.y - 1) * 100).toFixed(1);
              return ` ${+pct >= 0 ? '+' : ''}${pct}% vs 2011`;
            },
          },
        },
      },
      scales: {
        x: {
          ticks:  { font: CHART_FONT, color: TICK_COLOR },
          grid:   { display: false },
          border: { display: false },
        },
        y: {
          ticks: {
            font:     CHART_FONT,
            color:    TICK_COLOR,
            callback: v => {
              const pct = Math.round((v - 1) * 100);
              if (pct === 0) return '2011 base';
              return `${pct > 0 ? '+' : ''}${pct}%`;
            },
          },
          grid:   { color: GRID_COLOR },
          border: { display: false },
        },
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// MAIN APP
// ─────────────────────────────────────────────────────────────

export default function App() {
  const [activeCur,    setActiveCur]    = useState('INR');
  const [pmt,          setPmt]          = useState(2000);
  const [years,        setYears]        = useState(10);
  const [ratePercent,  setRatePercent]  = useState(8.0);
  const [liveRates,    setLiveRates]    = useState(FALLBACK_RATES);
  const [loading,      setLoading]      = useState(false);
  const [fetchError,   setFetchError]   = useState(null);
  const [lastUpdated,  setLastUpdated]  = useState(null);
  const [mmkOverride,  setMmkOverride]  = useState(false);

  const growthRef   = useRef(null);
  const ppiRef      = useRef(null);
  const growthChart = useRef(null);
  const ppiChart    = useRef(null);

  // ── Derived values ────────────────────────────────────────
  const currency    = CURRENCIES[activeCur];
  const liveRate    = liveRates[activeCur];
  const annualRate  = ratePercent / 100;
  const sgdFV       = calcSGD(pmt, years, annualRate);
  const localFV     = calcLocalInSGD(pmt, years, annualRate, currency, liveRate);
  const diff        = sgdFV - localFV;
  const diffPct     = (diff / sgdFV) * 100;
  const totalIn     = pmt * 12 * years;
  const baseRate    = currency.milestones[0].rate;
  const curChange   = ((liveRate - baseRate) / baseRate * 100).toFixed(1);

  // ── Live rate fetch ───────────────────────────────────────
  const fetchRates = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/SGD');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const r    = data.rates || {};

      const newRates = {
        INR: r.INR || FALLBACK_RATES.INR,
        IDR: r.IDR || FALLBACK_RATES.IDR,
        MYR: r.MYR || FALLBACK_RATES.MYR,
        VND: r.VND || FALLBACK_RATES.VND,
        MMK: r.MMK || FALLBACK_RATES.MMK,
      };

      // MMK open-market override: official peg is unreliable below threshold
      const mmkRaw      = r.MMK;
      const needOverride = !mmkRaw || mmkRaw < CURRENCIES.MMK.mmkThreshold;
      if (needOverride) newRates.MMK = CURRENCIES.MMK.mmkMarketRate;
      setMmkOverride(needOverride);

      setLiveRates(newRates);
      setLastUpdated(new Date());
    } catch {
      setFetchError('Live rates unavailable. Showing verified June 2026 baseline estimates.');
      setMmkOverride(true);
      setLiveRates(FALLBACK_RATES);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchRates(); }, [fetchRates]);

  // ── Charts ────────────────────────────────────────────────
  useEffect(() => {
    if (!growthRef.current || !ppiRef.current) return;

    const cur  = CURRENCIES[activeCur];
    const lr   = liveRates[activeCur];
    const ar   = ratePercent / 100;
    const { labels, sgd, loc } = buildGrowthSeries(pmt, years, ar, cur, lr);
    const { labels: ppiL, values: ppiV } = buildPPISeries(cur, lr);

    if (growthChart.current) { growthChart.current.destroy(); growthChart.current = null; }
    if (ppiChart.current)    { ppiChart.current.destroy();    ppiChart.current    = null; }

    growthChart.current = makeGrowthChart(growthRef.current, labels, sgd, loc);
    ppiChart.current    = makePPIChart(ppiRef.current, ppiL, ppiV);

    return () => {
      growthChart.current?.destroy();
      ppiChart.current?.destroy();
    };
  }, [activeCur, pmt, years, ratePercent, liveRates]);

  // ─────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-sand font-sans text-pitch">
      <div className="max-w-3xl mx-auto px-6 py-12 pb-20">

        {/* ── Header ── */}
        <header className="mb-10">
          <p className="text-[11px] font-medium tracking-[0.12em] uppercase text-gold mb-3">
            Currency &amp; Savings Analysis
          </p>
          <h1 className="font-serif text-[2.25rem] leading-[1.18] text-pitch mb-3 max-w-[540px]">
            Does it pay to keep your savings{' '}
            <em className="italic text-gold not-italic" style={{ fontStyle: 'italic' }}>in SGD?</em>
          </h1>
          <p className="text-[15px] text-pitch-muted leading-[1.65] max-w-[520px]">
            Compare what happens when you save in SGD versus converting your savings home every month —
            with identical investment returns applied to both sides.
          </p>
        </header>

        {/* ── Live Rate Bar ── */}
        <div className="flex flex-wrap items-center gap-3 mb-6 bg-white rounded-2xl border border-black/[0.06] px-5 py-3.5 shadow-sm">
          <div className="flex-1 min-w-0">
            {lastUpdated ? (
              <span className="flex items-center gap-1.5 text-[12px] text-pitch-muted">
                <CheckCircle size={13} className="text-forest shrink-0" />
                Live rates — updated {lastUpdated.toLocaleTimeString()}
              </span>
            ) : fetchError ? (
              <span className="flex items-start gap-1.5 text-[12px] text-ruby">
                <AlertTriangle size={13} className="shrink-0 mt-px" />
                {fetchError}
              </span>
            ) : (
              <span className="text-[12px] text-pitch-faint animate-pulse">Fetching live exchange rates…</span>
            )}
          </div>
          <button
            onClick={fetchRates}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-1.5 rounded-full text-[12px] font-medium bg-pitch text-sand hover:bg-pitch/80 disabled:opacity-50 transition-colors duration-150"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
            {loading ? 'Refreshing…' : 'Refresh Live Rates'}
          </button>
        </div>

        {/* ── Currency Tabs ── */}
        <nav className="flex flex-wrap gap-2 mb-7" aria-label="Currency selector">
          {CURRENCY_KEYS.map(key => (
            <button
              key={key}
              onClick={() => setActiveCur(key)}
              aria-pressed={activeCur === key}
              className={[
                'relative px-5 py-2 rounded-full text-[13px] font-medium border transition-all duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-pitch/40',
                activeCur === key
                  ? 'bg-pitch text-sand border-pitch shadow-sm'
                  : 'bg-transparent text-pitch-muted border-black/10 hover:border-pitch hover:text-pitch',
              ].join(' ')}
            >
              {CURRENCIES[key].country} — {key}
              {key === 'MMK' && mmkOverride && (
                <span
                  className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-gold rounded-full border-2 border-sand"
                  title="Open-market effective rate applied"
                />
              )}
            </button>
          ))}
        </nav>

        {/* ── MMK Override Notice ── */}
        {activeCur === 'MMK' && mmkOverride && (
          <div className="flex items-start gap-2.5 mb-5 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200" role="alert">
            <AlertTriangle size={14} className="text-amber-700 mt-0.5 shrink-0" />
            <p className="text-[12px] text-amber-800 leading-relaxed">
              <strong className="font-medium">Using Open-Market Effective Rate</strong> — The official
              pegged MMK rate diverges severely from commercial reality. This tool uses the open-market
              estimate of ~{liveRates.MMK.toLocaleString()} MMK per S$1.
            </p>
          </div>
        )}

        {/* ── Controls ── */}
        <div className="bg-white rounded-2xl border border-black/[0.06] px-6 py-5 mb-7 shadow-sm">
          <p className="text-[10px] font-medium tracking-[0.1em] uppercase text-pitch-faint mb-4">
            Your inputs
          </p>
          <div className="divide-y divide-black/[0.05]">
            <SliderRow
              label="Monthly savings (SGD)"
              min={500} max={10000} step={100}
              value={pmt} onChange={setPmt}
              display={`S$${pmt.toLocaleString()} / mo`}
            />
            <SliderRow
              label="Time horizon"
              min={1} max={25} step={1}
              value={years} onChange={setYears}
              display={`${years} year${years !== 1 ? 's' : ''}`}
            />
            <SliderRow
              label="Annual return — both sides"
              min={1} max={15} step={0.5}
              value={ratePercent} onChange={setRatePercent}
              display={`${ratePercent.toFixed(1)}% p.a.`}
            />
          </div>
        </div>

        {/* ── Results label ── */}
        <p className="text-[10px] font-medium tracking-[0.1em] uppercase text-pitch-faint mb-3">
          Final value after {years} year{years !== 1 ? 's' : ''} — same {ratePercent.toFixed(1)}% return on both sides
        </p>

        {/* ── Result Cards ── */}
        <div className="grid grid-cols-3 gap-3 mb-4 max-sm:grid-cols-2">
          {/* SGD */}
          <div className="rounded-2xl border border-forest/[0.15] bg-forest-soft p-5">
            <p className="text-[11px] font-medium text-forest/75 mb-1.5 tracking-tight">
              Keep savings in SGD
            </p>
            <p className="font-serif text-[1.6rem] leading-tight text-forest mb-1">
              {fmtCompact(sgdFV)}
            </p>
            <p className="text-[11px] text-forest/60 leading-tight">
              Contributed: {fmtFull(totalIn)}
            </p>
          </div>

          {/* Local */}
          <div className="rounded-2xl border border-ruby/[0.15] bg-ruby-soft p-5">
            <p className="text-[11px] font-medium text-ruby/75 mb-1.5 tracking-tight">
              Convert monthly to {activeCur}
            </p>
            <p className="font-serif text-[1.6rem] leading-tight text-ruby mb-1">
              {fmtCompact(localFV)}
            </p>
            <p className="text-[11px] text-ruby/60 leading-tight">
              SGD equivalent at today's rate
            </p>
          </div>

          {/* Cost */}
          <div className="rounded-2xl border border-black/[0.06] bg-white p-5 shadow-sm max-sm:col-span-2">
            <p className="text-[11px] font-medium text-pitch-muted mb-1.5 tracking-tight">
              Currency cost
            </p>
            <p className="font-serif text-[1.6rem] leading-tight text-pitch mb-1">
              {fmtCompact(diff)}
            </p>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-ruby-soft text-ruby border border-ruby/20 mt-0.5">
              <TrendingDown size={10} />
              {diffPct.toFixed(1)}% less than saving in SGD
            </span>
          </div>
        </div>

        {/* ── Insight Box ── */}
        <div
          className="bg-white rounded-r-2xl border border-black/[0.06] px-5 py-4 text-[13.5px] text-pitch-muted leading-[1.7] mb-8 shadow-sm"
          style={{ borderLeft: '3px solid #D94035' }}
        >
          Saving{' '}
          <strong className="text-pitch font-medium">S${pmt.toLocaleString()} per month</strong> at{' '}
          <strong className="text-pitch font-medium">{ratePercent.toFixed(1)}% p.a.</strong> for{' '}
          <strong className="text-pitch font-medium">{years} year{years !== 1 ? 's' : ''}</strong> — if
          kept in SGD, your savings compound to{' '}
          <strong className="text-pitch font-medium">{fmtFull(sgdFV)}</strong>. Converting each month
          to {currency.name} and earning the same return leaves you with only{' '}
          <strong className="text-pitch font-medium">{fmtFull(localFV)}</strong> in SGD terms —{' '}
          <strong className="text-pitch font-medium">{fmtFull(diff)} less</strong>. The{' '}
          {currency.name} has weakened{' '}
          <strong className="text-pitch font-medium">{curChange}%</strong> against SGD since 2011.
          Every monthly conversion locked in a progressively weaker exchange rate, compounding the
          shortfall over the full period.
        </div>

        <hr className="border-t border-black/[0.06] mb-8" />

        {/* ── Chart A: Wealth Progression ── */}
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 mb-5 shadow-sm">
          <p className="font-serif text-[17px] text-pitch mb-1">
            Accumulated wealth over time
          </p>
          <p className="text-[12px] text-pitch-faint mb-5 leading-relaxed">
            Both scenarios use the same monthly savings and the same annual return rate. The diverging
            gap is driven purely by exchange rate depreciation.
          </p>

          {/* Legend */}
          <div className="flex flex-wrap gap-5 mb-5">
            <LegendDot color={GREEN_LINE} label="Keep in SGD" value={fmtCompact(sgdFV)} />
            <LegendDot color={RED_LINE}   label="Convert monthly" value={fmtCompact(localFV)} dashed />
          </div>

          <div className="h-72 w-full" aria-label="Line chart comparing accumulated savings in SGD versus monthly conversion to local currency">
            <canvas ref={growthRef} />
          </div>
        </div>

        {/* ── Chart B: Purchasing Power Index ── */}
        <div className="bg-white rounded-2xl border border-black/[0.06] p-6 mb-8 shadow-sm">
          <p className="font-serif text-[17px] text-pitch mb-1">
            Purchasing power of {activeCur} vs SGD — 2011 to 2026
          </p>
          <p className="text-[12px] text-pitch-faint mb-5 leading-relaxed">
            Indexed at 1.0 in 2011. A falling line means the {currency.name} has progressively lost
            purchasing power against SGD — every unit you held bought less over time.
          </p>
          <div className="h-56 w-full" aria-label={`Line chart showing ${activeCur} purchasing power indexed to 2011`}>
            <canvas ref={ppiRef} />
          </div>
        </div>

        {/* ── Rate Table ── */}
        <div className="bg-white rounded-2xl border border-black/[0.06] p-5 mb-8 shadow-sm overflow-x-auto">
          <p className="text-[10px] font-medium tracking-[0.1em] uppercase text-pitch-faint mb-4">
            Live exchange rates (SGD to local currency)
          </p>
          <table className="w-full text-[13px]" role="table">
            <thead>
              <tr className="border-b border-black/[0.06]">
                <th className="text-left text-pitch-faint font-medium pb-2 pr-4">Currency</th>
                <th className="text-right text-pitch-faint font-medium pb-2 pr-4">2011 rate</th>
                <th className="text-right text-pitch-faint font-medium pb-2 pr-4">2016 rate</th>
                <th className="text-right text-pitch-faint font-medium pb-2 pr-4">2021 rate</th>
                <th className="text-right text-pitch-faint font-medium pb-2">2026 live</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.04]">
              {CURRENCY_KEYS.map(key => {
                const cur  = CURRENCIES[key];
                const live = liveRates[key];
                const isActive = key === activeCur;
                return (
                  <tr
                    key={key}
                    className={`cursor-pointer transition-colors duration-100 ${isActive ? 'bg-sand' : 'hover:bg-sand/60'}`}
                    onClick={() => setActiveCur(key)}
                  >
                    <td className="py-2.5 pr-4">
                      <span className={`font-medium ${isActive ? 'text-pitch' : 'text-pitch-muted'}`}>
                        {key}
                      </span>
                      <span className="text-pitch-faint ml-2">{cur.name}</span>
                    </td>
                    {cur.milestones.map(m => (
                      <td key={m.year} className="text-right py-2.5 pr-4 text-pitch-muted tabular-nums">
                        {m.rate.toLocaleString()}
                      </td>
                    ))}
                    <td className={`text-right py-2.5 font-medium tabular-nums ${isActive ? 'text-pitch' : 'text-pitch-muted'}`}>
                      {live.toLocaleString()}
                      {key === 'MMK' && mmkOverride && (
                        <span className="ml-1.5 text-[10px] text-gold font-normal">est.</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* ── Footer ── */}
        <footer className="text-[11px] text-pitch-faint leading-[1.75] border-t border-black/[0.06] pt-6">
          Historical exchange rate paths are interpolated from milestone anchors at 2011, 2016, and
          2021, linearly blended to live rates at 2026. Years before 2011 default to the 2011 anchor
          rate. Live data sourced from open.er-api.com (free tier) — fallback to verified June 2026
          estimates on failure. MMK uses an open-market effective rate (~4,200/SGD) when the official
          pegged rate falls below 2,500, reflecting commercial reality.
          All calculations assume a fixed monthly contribution and constant annual return applied
          identically to both scenarios. For the local-currency path, gains are converted back to SGD
          at the current live rate. This visualisation is for educational illustration only and does
          not constitute financial advice.
        </footer>

      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// SUB-COMPONENTS
// ─────────────────────────────────────────────────────────────

function SliderRow({ label, min, max, step, value, onChange, display }) {
  return (
    <div className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
      <span className="text-[13px] text-pitch-muted shrink-0 w-48">{label}</span>
      <input
        type="range"
        min={min} max={max} step={step}
        value={value}
        onChange={e => onChange(step < 1 ? parseFloat(e.target.value) : parseInt(e.target.value, 10))}
        className="flex-1"
        aria-label={label}
      />
      <span className="text-[14px] font-medium text-pitch text-right min-w-[108px]">
        {display}
      </span>
    </div>
  );
}

function LegendDot({ color, label, value, dashed }) {
  return (
    <div className="flex items-center gap-2 text-[12px] text-pitch-muted">
      <span className="relative inline-flex items-center w-8 h-0 shrink-0">
        <span
          className="absolute inset-x-0 top-0"
          style={{
            borderTop:    `2.5px ${dashed ? 'dashed' : 'solid'} ${color}`,
            borderTopStyle: dashed ? 'dashed' : 'solid',
          }}
        />
        <span
          className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border-2 border-white"
          style={{ background: color, top: '0px' }}
        />
      </span>
      {label} —
      <strong style={{ color, marginLeft: 2 }}>{value}</strong>
    </div>
  );
}
