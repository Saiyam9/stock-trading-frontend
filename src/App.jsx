import { useEffect, useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
} from 'chart.js';
import { Line } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend);

const TABS = ['signals', 'charts', 'backtest', 'attribution', 'edge', 'trades', 'logs', 'kite'];

function formatINR(value) {
  if (value == null) return '--';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value);
}

const API_BASE = import.meta.env.VITE_API_URL || '';

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}/api${path}`, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('signals');
  const [status, setStatus] = useState(null);
  const [signalsPayload, setSignalsPayload] = useState({ marketTrend: null, signals: [] });
  const [trades, setTrades] = useState([]);
  const [logs, setLogs] = useState([]);
  const [watchlist, setWatchlist] = useState([]);
  const [selectedSymbol, setSelectedSymbol] = useState('');
  const [chartData, setChartData] = useState(null);
  const [backtest, setBacktest] = useState(null);
  const [loading, setLoading] = useState({
    scan: false,
    monitor: false,
    signals: true,
    trades: true,
    logs: true,
    chart: false,
    backtest: false,
    attribution: false,
  });
  const [edgeData, setEdgeData] = useState(null);
  const [journalData, setJournalData] = useState(null);
  const [attribution, setAttribution] = useState(null);
  const [error, setError] = useState(null);
  const [kiteStatus, setKiteStatus] = useState(null);
  const [kiteLoading, setKiteLoading] = useState(false);
  const [kiteResult, setKiteResult] = useState(null);

  const loadStatus = async () => {
    const data = await api('/status');
    setStatus(data);
  };

  const loadSignals = async () => {
    setLoading((prev) => ({ ...prev, signals: true }));
    try {
      const data = await api('/signals');
      setSignalsPayload(data);
    } finally {
      setLoading((prev) => ({ ...prev, signals: false }));
    }
  };

  const loadTrades = async () => {
    setLoading((prev) => ({ ...prev, trades: true }));
    try {
      setTrades(await api('/trades'));
    } finally {
      setLoading((prev) => ({ ...prev, trades: false }));
    }
  };

  const loadLogs = async () => {
    setLoading((prev) => ({ ...prev, logs: true }));
    try {
      setLogs(await api('/logs'));
    } finally {
      setLoading((prev) => ({ ...prev, logs: false }));
    }
  };

  const loadWatchlist = async () => {
    const symbols = await api('/watchlist');
    setWatchlist(symbols);
    setSelectedSymbol((current) => current || symbols[0] || '');
  };

  const loadChart = async (symbol) => {
    if (!symbol) return;
    setLoading((prev) => ({ ...prev, chart: true }));
    try {
      setChartData(await api(`/chart/${symbol}?days=220`));
    } finally {
      setLoading((prev) => ({ ...prev, chart: false }));
    }
  };

  const runBacktest = async () => {
    setLoading((prev) => ({ ...prev, backtest: true }));
    try {
      setBacktest(await api('/backtest?days=365'));
    } finally {
      setLoading((prev) => ({ ...prev, backtest: false }));
    }
  };

  const loadAttribution = async (days = 365) => {
    setLoading((prev) => ({ ...prev, attribution: true }));
    try {
      setAttribution(await api(`/attribution?days=${days}`));
    } finally {
      setLoading((prev) => ({ ...prev, attribution: false }));
    }
  };

  const loadEdge = async () => {
    try {
      setEdgeData(await api('/edge'));
    } catch { /* ignore */ }
  };

  const loadJournal = async (tradeId) => {
    try {
      setJournalData(await api(`/trades/${tradeId}/journal`));
    } catch { setJournalData(null); }
  };

  const loadKiteStatus = async () => {
    try {
      const data = await api('/kite/status');
      setKiteStatus(data);
    } catch { /* ignore */ }
  };

  const handleKiteLogin = async () => {
    setKiteLoading(true);
    setKiteResult(null);
    try {
      const data = await api('/kite/login');
      if (data.loginUrl) {
        window.open(data.loginUrl, '_blank');
      }
    } catch (err) {
      setKiteResult({ error: err.message });
    } finally {
      setKiteLoading(false);
    }
  };

  const handleKiteExchangeToken = async (requestToken) => {
    setKiteLoading(true);
    setKiteResult(null);
    try {
      const data = await api('/kite/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_token: requestToken }),
      });
      setKiteResult({ success: true, userId: data.userId });
      await loadKiteStatus();
    } catch (err) {
      setKiteResult({ error: err.message });
    } finally {
      setKiteLoading(false);
    }
  };

  const refreshCore = async () => {
    await Promise.all([loadStatus(), loadTrades(), loadLogs()]);
  };

  const handleScan = async () => {
    setLoading((prev) => ({ ...prev, scan: true }));
    setError(null);
    try {
      await api('/scan', { method: 'POST' });
      await Promise.all([loadSignals(), refreshCore()]);
    } catch (err) {
      setError(`Scan failed: ${err.message}`);
    } finally {
      setLoading((prev) => ({ ...prev, scan: false }));
    }
  };

  const handleMonitor = async () => {
    setLoading((prev) => ({ ...prev, monitor: true }));
    setError(null);
    try {
      await api('/monitor', { method: 'POST' });
      await refreshCore();
    } catch (err) {
      setError(`Monitor failed: ${err.message}`);
    } finally {
      setLoading((prev) => ({ ...prev, monitor: false }));
    }
  };

  useEffect(() => {
    (async () => {
      try {
        await Promise.all([loadStatus(), loadSignals(), loadTrades(), loadLogs(), loadWatchlist(), loadEdge(), loadKiteStatus()]);
      } catch (err) {
        setError(err.message);
      }

      const params = new URLSearchParams(window.location.search);
      const requestToken = params.get('request_token');
      const kiteAction = params.get('action');
      if (requestToken && kiteAction === 'login') {
        setActiveTab('kite');
        window.history.replaceState({}, '', window.location.pathname);
        await handleKiteExchangeToken(requestToken);
      }
    })();

    const id = setInterval(() => {
      loadStatus().catch(() => null);
      loadSignals().catch(() => null);
    }, 60000);

    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    loadChart(selectedSymbol).catch((err) => setError(err.message));
  }, [selectedSymbol]);

  const priceChartConfig = useMemo(() => {
    if (!chartData) return null;
    const signal = chartData.latestSignal || {};
    return {
      data: {
        labels: chartData.dates,
        datasets: [
          {
            label: `${chartData.symbol} Close`,
            data: chartData.closes,
            borderColor: '#3b82f6',
            borderWidth: 2,
            pointRadius: 0,
          },
          {
            label: 'Support',
            data: chartData.closes.map(() => signal.supportLevel || null),
            borderColor: '#22c55e',
            borderDash: [5, 5],
            borderWidth: 1.25,
            pointRadius: 0,
          },
          {
            label: 'Resistance',
            data: chartData.closes.map(() => signal.resistanceLevel || null),
            borderColor: '#ef4444',
            borderDash: [5, 5],
            borderWidth: 1.25,
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#e1e4ed' } } },
        scales: {
          x: { ticks: { color: '#8b8fa3', maxTicksLimit: 12 }, grid: { color: 'rgba(139,143,163,.15)' } },
          y: { ticks: { color: '#8b8fa3' }, grid: { color: 'rgba(139,143,163,.15)' } },
        },
      },
    };
  }, [chartData]);

  const rsiChartConfig = useMemo(() => {
    if (!chartData) return null;
    return {
      data: {
        labels: chartData.dates,
        datasets: [
          { label: 'RSI (14)', data: chartData.rsi, borderColor: '#a855f7', borderWidth: 1.8, pointRadius: 0 },
          { label: 'Overbought', data: chartData.rsi.map(() => 70), borderColor: 'rgba(239,68,68,.65)', borderDash: [4, 4], borderWidth: 1, pointRadius: 0 },
          { label: 'Oversold', data: chartData.rsi.map(() => 30), borderColor: 'rgba(34,197,94,.65)', borderDash: [4, 4], borderWidth: 1, pointRadius: 0 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#e1e4ed' } } },
        scales: {
          x: { ticks: { color: '#8b8fa3', maxTicksLimit: 12 }, grid: { color: 'rgba(139,143,163,.15)' } },
          y: { min: 0, max: 100, ticks: { color: '#8b8fa3' }, grid: { color: 'rgba(139,143,163,.15)' } },
        },
      },
    };
  }, [chartData]);

  const marketTrend = signalsPayload.marketTrend;
  const niftyPrice = marketTrend?.liveNiftyPrice ?? marketTrend?.latestClose;
  const marketTrendLabel = marketTrend
    ? `${marketTrend.trendLabel} | Nifty ${niftyPrice}${marketTrend.liveNiftyPrice ? ' (LIVE)' : ''}`
    : '--';

  return (
    <div className="app">
      <header className="header">
        <h1>Swing Trader (React)</h1>
        <div className="header-meta">
          <span className={`badge mode ${status?.mode || 'log'}`}>{(status?.mode || 'log').toUpperCase()}</span>
          <span>{status?.marketOpen ? 'Market Open' : 'Market Closed'}</span>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <section className="stats-grid">
        <Stat label="Capital" value={formatINR(status?.capital)} />
        <Stat label="Total P&L" value={formatINR(status?.totalPnl)} highlight={Number(status?.totalPnl) >= 0 ? 'green' : 'red'} />
        <Stat label="Open Trades" value={status ? `${status.openTradesCount} / ${status.maxTrades}` : '--'} />
        <Stat label="Win Rate" value={status?.winRate != null && status?.winRate !== 'N/A' ? `${status.winRate}%` : status?.winRate || '--'} />
        <Stat label="W / L" value={status ? `${status.wins} / ${status.losses}` : '--'} />
        <Stat label="Market Trend" value={marketTrendLabel} />
      </section>

      <section className="actions">
        <button onClick={handleScan} disabled={loading.scan}>{loading.scan ? 'Scanning...' : 'Run Daily Scan'}</button>
        <button onClick={handleMonitor} disabled={loading.monitor}>{loading.monitor ? 'Monitoring...' : 'Monitor Trades'}</button>
        <button onClick={() => loadSignals()}>Refresh Signals</button>
        <button onClick={() => refreshCore()}>Refresh All</button>
      </section>

      <section className="tabs">
        {TABS.map((tab) => (
          <button key={tab} onClick={() => setActiveTab(tab)} className={activeTab === tab ? 'active' : ''}>
            {tab}
          </button>
        ))}
      </section>

      {activeTab === 'signals' && (
        <section className="panel">
          {loading.signals ? <p>Loading signals...</p> : (
            <table>
              <thead>
                <tr>
                  <th>Symbol</th><th>Price</th><th>RSI</th><th>Support</th><th>Resistance</th><th>RR</th><th>Signal</th><th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {signalsPayload.signals.map((signal) => (
                  <tr key={signal.symbol}>
                    <td>{signal.symbol}</td>
                    <td>{formatINR(signal.price)}</td>
                    <td>{signal.rsi ?? '--'}</td>
                    <td>{formatINR(signal.supportLevel)}</td>
                    <td>{formatINR(signal.resistanceLevel)}</td>
                    <td>{signal.riskReward ?? '--'}</td>
                    <td>{signal.shouldBuy ? 'BUY' : '--'}</td>
                    <td>{signal.reason?.replaceAll('_', ' ') || '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {activeTab === 'charts' && (
        <section className="panel">
          <div className="row">
            <select value={selectedSymbol} onChange={(event) => setSelectedSymbol(event.target.value)}>
              {watchlist.map((symbol) => (
                <option key={symbol} value={symbol}>{symbol}</option>
              ))}
            </select>
            <button onClick={() => loadChart(selectedSymbol)} disabled={loading.chart}>
              {loading.chart ? 'Loading...' : 'Load Chart'}
            </button>
          </div>
          {chartData && (
            <>
              <p className="meta">
                RSI {chartData.latestSignal?.rsi ?? '--'} | Support {formatINR(chartData.latestSignal?.supportLevel)} |
                Resistance {formatINR(chartData.latestSignal?.resistanceLevel)} |
                RR {chartData.latestSignal?.riskReward ?? '--'}
              </p>
              <div className="chart-box">{priceChartConfig && <Line data={priceChartConfig.data} options={priceChartConfig.options} />}</div>
              <div className="chart-box small">{rsiChartConfig && <Line data={rsiChartConfig.data} options={rsiChartConfig.options} />}</div>
            </>
          )}
        </section>
      )}

      {activeTab === 'backtest' && (
        <section className="panel">
          <div className="row">
            <button onClick={runBacktest} disabled={loading.backtest}>
              {loading.backtest ? 'Running Backtest...' : 'Run Backtest (1Y)'}
            </button>
          </div>
          {backtest?.summary && (
            <div className="metrics">
              <Stat label="Total Trades" value={backtest.summary.totalTrades} />
              <Stat label="Long / Short" value={`${backtest.summary.longTrades} / ${backtest.summary.shortTrades}`} />
              <Stat label="Win Rate" value={`${backtest.summary.winRate}%`} />
              <Stat label="Total P&L" value={formatINR(backtest.summary.totalPnl)} highlight={backtest.summary.totalPnl >= 0 ? 'green' : 'red'} />
              <Stat label="Long P&L" value={formatINR(backtest.summary.longPnl)} highlight={(backtest.summary.longPnl ?? 0) >= 0 ? 'green' : 'red'} />
              <Stat label="Short P&L" value={formatINR(backtest.summary.shortPnl)} highlight={(backtest.summary.shortPnl ?? 0) >= 0 ? 'green' : 'red'} />
              <Stat label="Profit Factor" value={backtest.summary.profitFactor ?? '--'} />
              <Stat label="Max Drawdown" value={`${backtest.summary.maxDrawdownPercent}%`} />
              <Stat label="Expectancy" value={formatINR(backtest.summary.expectancy)} highlight={backtest.summary.expectancy >= 0 ? 'green' : 'red'} />
              <Stat label="Avg Win" value={formatINR(backtest.summary.avgWin)} />
              <Stat label="Avg Loss" value={formatINR(backtest.summary.avgLoss)} />
              {backtest.summary.totalCosts != null && <Stat label="Total Costs" value={formatINR(backtest.summary.totalCosts)} />}
              {backtest.summary.totalGrossPnl != null && <Stat label="Gross P&L" value={formatINR(backtest.summary.totalGrossPnl)} highlight={backtest.summary.totalGrossPnl >= 0 ? 'green' : 'red'} />}
            </div>
          )}
          {backtest?.attribution?.strategyBreakdown && (
            <div style={{ marginTop: '1rem' }}>
              <h3>Strategy Breakdown</h3>
              <table>
                <thead><tr><th>Strategy</th><th>Dir</th><th>Trades</th><th>WR</th><th>Expectancy</th><th>PnL</th></tr></thead>
                <tbody>
                  {backtest.attribution.strategyBreakdown.map((s, i) => (
                    <tr key={i}>
                      <td>{s.strategy?.replaceAll('_', ' ')}</td>
                      <td>{s.direction}</td>
                      <td>{s.count}</td>
                      <td>{s.winRate}%</td>
                      <td className={s.expectancy >= 0 ? 'green' : 'red'}>{formatINR(s.expectancy)}</td>
                      <td className={s.totalPnl >= 0 ? 'green' : 'red'}>{formatINR(s.totalPnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <table>
            <thead>
              <tr><th>Symbol</th><th>Dir</th><th>Strategy</th><th>Entry</th><th>Exit</th><th>Days</th><th>P&L</th><th>RSI</th><th>RS</th><th>Reason</th></tr>
            </thead>
            <tbody>
              {(backtest?.trades || []).slice().reverse().map((trade) => (
                <tr key={trade.id}>
                  <td>{trade.symbol}</td>
                  <td>{trade.direction}</td>
                  <td>{trade.signalMeta?.strategy?.replaceAll('_', ' ') || '--'}</td>
                  <td>{new Date(trade.entryDate).toLocaleDateString('en-IN')}</td>
                  <td>{new Date(trade.exitDate).toLocaleDateString('en-IN')}</td>
                  <td>{trade.daysHeld}</td>
                  <td className={trade.pnl >= 0 ? 'green' : 'red'}>{formatINR(trade.pnl)}</td>
                  <td>{trade.signalMeta?.rsi?.toFixed(1) ?? '--'}</td>
                  <td>{trade.signalMeta?.relativeStrength?.toFixed(1) ?? '--'}</td>
                  <td>{trade.exitReason.replaceAll('_', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {activeTab === 'attribution' && (
        <section className="panel">
          <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <button onClick={() => loadAttribution(365)} disabled={loading.attribution}>
              {loading.attribution ? 'Analyzing...' : 'Run Attribution (1Y)'}
            </button>
            <button onClick={() => loadAttribution(730)} disabled={loading.attribution}>2Y</button>
            <button onClick={() => loadAttribution(1825)} disabled={loading.attribution}>5Y</button>
          </div>

          {attribution?.attribution?.edgeFilters?.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <h3 style={{ color: '#ef4444' }}>Edge Filters — Negative Expectancy Buckets</h3>
              <p className="meta">These buckets are losing money. Consider disabling them.</p>
              <table>
                <thead><tr><th>Dimension</th><th>Bucket</th><th>Trades</th><th>Win Rate</th><th>Expectancy</th><th>Recommendation</th></tr></thead>
                <tbody>
                  {attribution.attribution.edgeFilters.map((f, i) => (
                    <tr key={i}>
                      <td>{f.dimension}</td>
                      <td>{f.bucket}</td>
                      <td>{f.count}</td>
                      <td>{f.winRate}%</td>
                      <td className="red">{formatINR(f.expectancy)}</td>
                      <td style={{ fontSize: '0.75rem' }}>{f.recommendation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {attribution?.attribution?.strategyBreakdown && (
            <div style={{ marginTop: '1.5rem' }}>
              <h3>Strategy PnL Breakdown</h3>
              <table>
                <thead><tr><th>Strategy</th><th>Direction</th><th>Trades</th><th>Win Rate</th><th>Avg Win</th><th>Avg Loss</th><th>Expectancy</th><th>Total PnL</th></tr></thead>
                <tbody>
                  {attribution.attribution.strategyBreakdown.map((s, i) => (
                    <tr key={i}>
                      <td>{s.strategy?.replaceAll('_', ' ')}</td>
                      <td>{s.direction}</td>
                      <td>{s.count}</td>
                      <td>{s.winRate}%</td>
                      <td className="green">{formatINR(s.avgWin)}</td>
                      <td className="red">{formatINR(s.avgLoss)}</td>
                      <td className={s.expectancy >= 0 ? 'green' : 'red'}>{formatINR(s.expectancy)}</td>
                      <td className={s.totalPnl >= 0 ? 'green' : 'red'}>{formatINR(s.totalPnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {attribution?.attribution?.directionBreakdown && (
            <div style={{ marginTop: '1.5rem' }}>
              <h3>Long vs Short</h3>
              <div className="metrics">
                {Object.entries(attribution.attribution.directionBreakdown).map(([dir, stats]) => (
                  <div key={dir} className="stat" style={{ minWidth: '200px' }}>
                    <p className="stat-label">{dir.toUpperCase()}</p>
                    <p className={`stat-value ${stats.expectancy >= 0 ? 'green' : 'red'}`}>
                      {stats.count} trades | WR {stats.winRate}% | Exp {formatINR(stats.expectancy)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {attribution?.attribution?.bucketAnalysis && Object.entries(attribution.attribution.bucketAnalysis).map(([dimension, buckets]) => (
            <div key={dimension} style={{ marginTop: '1.5rem' }}>
              <h3>{dimension.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}</h3>
              <table>
                <thead><tr><th>Bucket</th><th>Trades</th><th>Win Rate</th><th>Avg Win</th><th>Avg Loss</th><th>Expectancy</th><th>Total PnL</th></tr></thead>
                <tbody>
                  {buckets.filter((b) => b.count > 0).map((b, i) => (
                    <tr key={i}>
                      <td>{b.label}</td>
                      <td>{b.count}</td>
                      <td>{b.winRate}%</td>
                      <td className="green">{formatINR(b.avgWin)}</td>
                      <td className="red">{formatINR(b.avgLoss)}</td>
                      <td className={b.expectancy >= 0 ? 'green' : 'red'}>{formatINR(b.expectancy)}</td>
                      <td className={b.totalPnl >= 0 ? 'green' : 'red'}>{formatINR(b.totalPnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {attribution?.attribution?.perSymbol && (
            <div style={{ marginTop: '1.5rem' }}>
              <h3>Per Symbol</h3>
              <table>
                <thead><tr><th>Symbol</th><th>Trades</th><th>Win Rate</th><th>Expectancy</th><th>Total PnL</th></tr></thead>
                <tbody>
                  {attribution.attribution.perSymbol.map((s, i) => (
                    <tr key={i}>
                      <td>{s.symbol}</td>
                      <td>{s.count}</td>
                      <td>{s.winRate}%</td>
                      <td className={s.expectancy >= 0 ? 'green' : 'red'}>{formatINR(s.expectancy)}</td>
                      <td className={s.totalPnl >= 0 ? 'green' : 'red'}>{formatINR(s.totalPnl)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'edge' && (
        <section className="panel">
          <div className="row">
            <button onClick={loadEdge}>Refresh Edge Metrics</button>
          </div>
          {edgeData ? (
            <>
              <div className="metrics">
                <Stat label="Sample Size" value={edgeData.sampleSize} />
                <Stat label="Rolling Win Rate" value={`${edgeData.rollingWinRate}%`} />
                <Stat label="Rolling Expectancy" value={formatINR(edgeData.rollingExpectancy)} highlight={edgeData.rollingExpectancy >= 0 ? 'green' : 'red'} />
                <Stat label="Drawdown Trend" value={edgeData.rollingDrawdownTrend} highlight={edgeData.rollingDrawdownTrend === 'worsening' ? 'red' : edgeData.rollingDrawdownTrend === 'improving' ? 'green' : ''} />
                <Stat label="Max Drawdown" value={`${edgeData.maxDrawdownPercent ?? 0}%`} />
              </div>
              {edgeData.rollingExpectancy < 0 && edgeData.sampleSize >= 20 && (
                <div className="error">Strategy edge is negative over the last {edgeData.sampleSize} trades. Consider pausing or re-optimizing parameters.</div>
              )}
            </>
          ) : <p>No edge data available yet.</p>}

          <h3 style={{ marginTop: '1.5rem' }}>Trade Journal</h3>
          <p className="meta">Click a trade ID below to view its journal entries.</p>
          <div className="row" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
            {trades.slice(0, 20).map((t) => (
              <button key={t.id} onClick={() => loadJournal(t.id)} style={{ fontSize: '0.75rem' }}>
                {t.symbol} ({t.id.slice(-6)})
              </button>
            ))}
          </div>
          {journalData && (
            <div style={{ marginTop: '1rem' }}>
              <h4>{journalData.symbol} — {journalData.status}</h4>
              <table>
                <thead><tr><th>Time</th><th>Event</th><th>Details</th></tr></thead>
                <tbody>
                  {journalData.journal.map((entry, idx) => (
                    <tr key={idx}>
                      <td>{new Date(entry.timestamp).toLocaleString('en-IN')}</td>
                      <td>{entry.event}</td>
                      <td>{entry.why || entry.reason || JSON.stringify(entry)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {journalData.trailingHistory.length > 0 && (
                <>
                  <h4 style={{ marginTop: '1rem' }}>Trailing Stop History</h4>
                  <table>
                    <thead><tr><th>Time</th><th>Stop Loss</th></tr></thead>
                    <tbody>
                      {journalData.trailingHistory.map((entry, idx) => (
                        <tr key={idx}>
                          <td>{new Date(entry.timestamp).toLocaleString('en-IN')}</td>
                          <td>{formatINR(entry.stopLoss)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {activeTab === 'trades' && (
        <section className="panel">
          {loading.trades ? <p>Loading trades...</p> : (
            <table>
              <thead>
                <tr><th>Symbol</th><th>Status</th><th>Qty</th><th>Entry</th><th>Exit</th><th>P&L</th><th>Reason</th></tr>
              </thead>
              <tbody>
                {trades.map((trade) => (
                  <tr key={trade.id}>
                    <td>{trade.symbol}</td>
                    <td>{trade.status}</td>
                    <td>{trade.qty}</td>
                    <td>{formatINR(trade.entryPrice)}</td>
                    <td>{trade.exitPrice != null ? formatINR(trade.exitPrice) : '--'}</td>
                    <td className={trade.pnl >= 0 ? 'green' : 'red'}>{trade.pnl != null ? formatINR(trade.pnl) : '--'}</td>
                    <td>{trade.exitReason ? trade.exitReason.replaceAll('_', ' ') : '--'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {activeTab === 'logs' && (
        <section className="panel log-panel">
          {loading.logs ? <p>Loading logs...</p> : logs.map((line, index) => <p key={`${line}-${index}`}>{line}</p>)}
        </section>
      )}

      {activeTab === 'kite' && (
        <section className="panel">
          <h3>Kite Connect Session</h3>

          <div className="kite-status-grid">
            <Stat label="Kite Enabled" value={kiteStatus?.enabled ? 'Yes' : 'No'} highlight={kiteStatus?.enabled ? 'green' : 'red'} />
            <Stat label="API Key" value={kiteStatus?.configured ? 'Configured' : 'Missing'} highlight={kiteStatus?.configured ? 'green' : 'red'} />
            <Stat label="Access Token" value={kiteStatus?.hasAccessToken ? 'Present' : 'Missing'} highlight={kiteStatus?.hasAccessToken ? 'green' : 'red'} />
            <Stat label="Session Valid" value={kiteStatus?.sessionValid ? 'Valid' : 'Invalid'} highlight={kiteStatus?.sessionValid ? 'green' : 'red'} />
          </div>

          <div className="kite-flow">
            <div className="kite-step">
              <span className="kite-step-num">1</span>
              <div className="kite-step-body">
                <p className="kite-step-title">Open Kite Login</p>
                <p className="meta">Opens Zerodha login in a new tab. Log in with your credentials.</p>
                <button onClick={handleKiteLogin} disabled={kiteLoading || !kiteStatus?.enabled}>
                  {kiteLoading ? 'Opening...' : 'Login to Kite'}
                </button>
              </div>
            </div>

            <div className="kite-step">
              <span className="kite-step-num">2</span>
              <div className="kite-step-body">
                <p className="kite-step-title">Redirect & Token Exchange</p>
                <p className="meta">
                  After login, Kite redirects back here with a <code>request_token</code>.
                  The token is exchanged automatically for an access token.
                </p>
                <p className="meta">
                  If auto-redirect doesn't work, paste the full redirect URL below:
                </p>
                <form className="kite-manual-form" onSubmit={(e) => {
                  e.preventDefault();
                  const input = e.target.elements.redirectUrl.value.trim();
                  let token = input;
                  try {
                    const url = new URL(input);
                    token = url.searchParams.get('request_token') || input;
                  } catch { /* treat as raw token */ }
                  if (token) handleKiteExchangeToken(token);
                }}>
                  <input name="redirectUrl" type="text" placeholder="Paste redirect URL or request_token" />
                  <button type="submit" disabled={kiteLoading}>
                    {kiteLoading ? 'Exchanging...' : 'Exchange Token'}
                  </button>
                </form>
              </div>
            </div>

            <div className="kite-step">
              <span className="kite-step-num">3</span>
              <div className="kite-step-body">
                <p className="kite-step-title">Session Status</p>
                {kiteResult?.success && (
                  <div className="kite-success">
                    Session generated successfully for user <strong>{kiteResult.userId}</strong>.
                    Kite live quotes are now active.
                  </div>
                )}
                {kiteResult?.error && (
                  <div className="kite-error">
                    Token exchange failed: {kiteResult.error}
                  </div>
                )}
                {!kiteResult && (
                  <p className="meta">Complete steps 1 and 2 to activate the session.</p>
                )}
                <button onClick={loadKiteStatus} style={{ marginTop: '8px' }}>Refresh Status</button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, highlight }) {
  return (
    <div className="stat">
      <p className="stat-label">{label}</p>
      <p className={`stat-value ${highlight || ''}`}>{value}</p>
    </div>
  );
}
