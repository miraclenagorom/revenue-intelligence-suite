import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  DollarSign,
  TrendingUp,
  Users,
  ArrowRightLeft,
  ArrowUpRight,
  ArrowDownRight,
  HelpCircle,
  Info,
  BarChart3,
  LineChart as LucideLineChart,
  Upload,
} from 'lucide-react';
import { FinancialRecord, MetricSummary, MonthlyData, CategoryData, SupportedCurrency } from '../types';
import { calculateSummaries } from '../utils/csvParser';

interface KPITooltipProps {
  title: string;
  definition: string;
  example: string;
  isDarkMode: boolean;
}

function KPITooltip({ title, definition, example, isDarkMode }: KPITooltipProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative inline-flex items-center ml-1.5 z-30">
      <button
        type="button"
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => setIsOpen(false)}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className={`focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors p-0.5 rounded-full ${
          isDarkMode
            ? 'text-slate-400 hover:text-indigo-400 hover:bg-slate-800'
            : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100'
        }`}
        aria-label={`Definition for ${title}`}
      >
        <HelpCircle className="w-3.5 h-3.5 cursor-help shrink-0" />
      </button>

      {isOpen && (
        <div
          role="tooltip"
          className={`absolute left-1/2 -translate-x-1/2 bottom-full mb-2.5 w-72 p-4 rounded-2xl shadow-xl border text-xs z-50 pointer-events-none text-left ${
            isDarkMode
              ? 'bg-[#0f172a] border-slate-700 text-slate-100 shadow-black/70'
              : 'bg-white border-slate-200 text-slate-700 shadow-slate-300/70'
          }`}
        >
          <div className="space-y-2">
            <div
              className={`flex items-center gap-1.5 pb-1.5 border-b ${
                isDarkMode ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <Info className="w-4 h-4 text-indigo-500 shrink-0" />
              <span className="font-bold text-[11px] uppercase tracking-wider">{title}</span>
            </div>
            <p className="leading-relaxed font-medium opacity-90">{definition}</p>
            {example && (
              <div
                className={`p-2.5 rounded-xl text-[11px] leading-normal ${
                  isDarkMode
                    ? 'bg-slate-950/70 text-indigo-300'
                    : 'bg-slate-50 text-indigo-700 font-medium'
                }`}
              >
                <span className="font-bold">Example:</span> {example}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export interface KPIDashboardProps {
  metrics: MetricSummary;
  monthlyData: MonthlyData[];
  categoryData: CategoryData[];
  records: FinancialRecord[];
  datasetName: string;
  isDarkMode: boolean;
  currencySymbol?: string;
  currencyCode?: SupportedCurrency;
  onUploadClick?: () => void;
}

type TimeframeOption = 'all' | '6m' | '3m';
type LineChartMode = 'revenue' | 'volume';
type BarDimension = 'category' | 'paymentMethod' | 'monthly';
type BarMetric = 'revenue' | 'orders';

interface EnrichedMonthlyPoint extends MonthlyData {
  rollingAvg: number;
  avgOrderValue: number;
  netMarginPct: number;
}

interface BreakdownBarItem {
  name: string;
  revenue: number;
  refunds: number;
  completedOrders: number;
  refundedOrders: number;
  totalOrders: number;
  sharePct: number;
  avgTicket: number;
}

function formatCompactCurrency(value: number, symbol: string = '$'): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${symbol}${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${symbol}${(value / 1_000).toFixed(1)}k`;
  return `${symbol}${value.toLocaleString()}`;
}

export default function KPIDashboard({
  metrics: fullMetrics,
  monthlyData: fullMonthlyData,
  categoryData: fullCategoryData,
  records,
  datasetName,
  isDarkMode,
  currencySymbol = '$',
  currencyCode = 'USD',
  onUploadClick,
}: KPIDashboardProps) {
  const [timeframe, setTimeframe] = useState<TimeframeOption>('all');
  const [lineMode, setLineMode] = useState<LineChartMode>('revenue');
  const [barDimension, setBarDimension] = useState<BarDimension>('category');
  const [barMetric, setBarMetric] = useState<BarMetric>('revenue');

  // Filter records by selected timeframe window so KPI cards & charts stay mathematically synchronized
  const activeSummary = useMemo(() => {
    if (timeframe === 'all' || fullMonthlyData.length === 0) {
      return {
        metrics: fullMetrics,
        monthlyData: fullMonthlyData,
        categoryData: fullCategoryData,
        scopedRecords: records,
      };
    }

    const sliceCount = timeframe === '3m' ? 3 : 6;
    const allowedMonthKeys = new Set(
      fullMonthlyData.slice(-sliceCount).map((m) => m.monthKey)
    );
    const scopedRecords = records.filter((r) => {
      const key = `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, '0')}`;
      return allowedMonthKeys.has(key);
    });

    const computed = calculateSummaries(scopedRecords);
    return {
      ...computed,
      scopedRecords,
    };
  }, [timeframe, fullMetrics, fullMonthlyData, fullCategoryData, records]);

  const { metrics, monthlyData, categoryData, scopedRecords } = activeSummary;

  // Enrich monthly series with 3-month rolling average and monthly AOV for the Recharts LineChart
  const lineSeriesData = useMemo<EnrichedMonthlyPoint[]>(() => {
    return monthlyData.map((point, idx) => {
      const windowSlice = monthlyData.slice(Math.max(0, idx - 2), idx + 1);
      const rollingAvg = Math.round(
        windowSlice.reduce((sum, m) => sum + m.revenue, 0) / windowSlice.length
      );
      const avgOrderValue =
        point.transactions > 0 ? Math.round(point.revenue / point.transactions) : 0;
      const gross = point.revenue + point.refunds;
      const netMarginPct = gross > 0 ? Number(((point.revenue / gross) * 100).toFixed(1)) : 100;

      return {
        ...point,
        rollingAvg,
        avgOrderValue,
        netMarginPct,
      };
    });
  }, [monthlyData]);

  // Compute payment method breakdown directly from scoped records
  const paymentMethodData = useMemo<BreakdownBarItem[]>(() => {
    const agg: Record<
      string,
      { revenue: number; refunds: number; completedOrders: number; refundedOrders: number }
    > = {};

    scopedRecords.forEach((r) => {
      const method = (r.paymentMethod || 'Standard').trim() || 'Standard';
      if (!agg[method]) {
        agg[method] = { revenue: 0, refunds: 0, completedOrders: 0, refundedOrders: 0 };
      }
      if (r.status === 'Completed') {
        agg[method].revenue += r.amount;
        agg[method].completedOrders += 1;
      } else if (r.status === 'Refunded' || r.status === 'Cancelled') {
        agg[method].refunds += r.amount;
        agg[method].refundedOrders += 1;
      }
    });

    return Object.entries(agg)
      .map(([name, val]) => {
        const totalOrders = val.completedOrders + val.refundedOrders;
        return {
          name,
          revenue: Math.round(val.revenue),
          refunds: Math.round(val.refunds),
          completedOrders: val.completedOrders,
          refundedOrders: val.refundedOrders,
          totalOrders,
          sharePct:
            metrics.totalRevenue > 0
              ? Number(((val.revenue / metrics.totalRevenue) * 100).toFixed(1))
              : 0,
          avgTicket:
            val.completedOrders > 0 ? Math.round(val.revenue / val.completedOrders) : 0,
        };
      })
      .sort((a, b) => b.revenue - a.revenue);
  }, [scopedRecords, metrics.totalRevenue]);

  // Build unified BarChart dataset based on selected dimension
  const barChartData = useMemo<BreakdownBarItem[]>(() => {
    if (barDimension === 'monthly') {
      return monthlyData.map((m) => ({
        name: m.monthName,
        revenue: m.revenue,
        refunds: m.refunds,
        completedOrders: m.transactions,
        refundedOrders: 0,
        totalOrders: m.transactions,
        sharePct:
          metrics.totalRevenue > 0
            ? Number(((m.revenue / metrics.totalRevenue) * 100).toFixed(1))
            : 0,
        avgTicket: m.transactions > 0 ? Math.round(m.revenue / m.transactions) : 0,
      }));
    }

    if (barDimension === 'paymentMethod') {
      return paymentMethodData.slice(0, 8);
    }

    return categoryData.slice(0, 8).map((c) => {
      const completedOrders = c.completedTransactions ?? c.count;
      const refundedOrders = c.refundedTransactions ?? 0;
      return {
        name: c.category,
        revenue: c.revenue,
        refunds: c.refundAmount ?? 0,
        completedOrders,
        refundedOrders,
        totalOrders: c.count,
        sharePct: c.percentage,
        avgTicket: completedOrders > 0 ? Math.round(c.revenue / completedOrders) : 0,
      };
    });
  }, [barDimension, monthlyData, paymentMethodData, categoryData, metrics.totalRevenue]);

  // Date span metadata text
  const dateSpanLabel = useMemo(() => {
    if (scopedRecords.length === 0) return 'No records';
    const sorted = [...scopedRecords].sort((a, b) => a.date.getTime() - b.date.getTime());
    const fmt = (d: Date) =>
      d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const start = fmt(sorted[0].date);
    const end = fmt(sorted[sorted.length - 1].date);
    return start === end ? start : `${start} – ${end}`;
  }, [scopedRecords]);

  // Theme tokens
  const surfaceClass = isDarkMode
    ? 'bg-slate-900/60 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900 shadow-sm';
  const mutedTextClass = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const gridStroke = isDarkMode ? 'rgba(148, 163, 184, 0.1)' : 'rgba(15, 23, 42, 0.06)';
  const axisTickColor = isDarkMode ? '#94a3b8' : '#64748b';
  const segmentContainerClass = isDarkMode
    ? 'bg-slate-950/70 border border-slate-800'
    : 'bg-slate-100 border border-slate-200/80';
  const activeSegmentClass = isDarkMode
    ? 'bg-slate-800 text-white shadow-sm'
    : 'bg-white text-slate-900 shadow-sm';
  const inactiveSegmentClass = isDarkMode
    ? 'text-slate-400 hover:text-slate-200'
    : 'text-slate-600 hover:text-slate-900';

  if (records.length === 0) {
    return (
      <section
        aria-label="Financial KPI Dashboard Empty State"
        className={`p-10 rounded-2xl border text-center space-y-4 ${surfaceClass}`}
      >
        <div className="mx-auto w-12 h-12 rounded-xl bg-indigo-500/10 text-indigo-500 flex items-center justify-center">
          <BarChart3 className="w-6 h-6" />
        </div>
        <div className="max-w-md mx-auto space-y-1.5">
          <h2 className="text-lg font-bold tracking-tight">Financial KPI Dashboard</h2>
          <p className={`text-sm leading-relaxed ${mutedTextClass}`}>
            Upload a CSV transaction file or choose a sample dataset to visualize revenue
            trajectories, leakage rates, and category breakdowns.
          </p>
        </div>
        {onUploadClick && (
          <button
            type="button"
            onClick={onUploadClick}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Upload CSV Dataset</span>
          </button>
        )}
      </section>
    );
  }

  return (
    <div id="kpi-dashboard" className="space-y-8">
      {/* Section Header & Timeframe Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2
            className={`text-xl font-bold tracking-tight ${
              isDarkMode ? 'text-white' : 'text-[#001F3F]'
            }`}
          >
            Financial KPI Dashboard
          </h2>
          <div className={`flex flex-wrap items-center gap-2 text-xs font-medium ${mutedTextClass}`}>
            <span>{datasetName}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{scopedRecords.length.toLocaleString()} records</span>
            <span aria-hidden="true">·</span>
            <span>{dateSpanLabel}</span>
          </div>
        </div>

        {/* Timeframe Segmented Filter */}
        <div
          role="group"
          aria-label="Dashboard timeframe filter"
          className={`inline-flex items-center gap-1 p-1 rounded-xl self-start sm:self-auto ${segmentContainerClass}`}
        >
          {(
            [
              { id: 'all', label: 'All Periods' },
              { id: '6m', label: 'Last 6M', disabled: fullMonthlyData.length < 4 },
              { id: '3m', label: 'Last 3M', disabled: fullMonthlyData.length < 2 },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={'disabled' in opt ? opt.disabled : false}
              onClick={() => setTimeframe(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                timeframe === opt.id ? activeSegmentClass : inactiveSegmentClass
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Column KPI Summary Strip */}
      <section
        aria-label="Key Financial Indicators"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
      >
        {/* Total Revenue */}
        <div className={`p-6 rounded-2xl border transition-colors ${surfaceClass}`}>
          <div className="flex justify-between items-start gap-3">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center">
                <span className={`text-xs font-semibold ${mutedTextClass}`}>
                  Total Net Revenue
                </span>
                <KPITooltip
                  title="Total Net Revenue"
                  definition="The sum of all successfully completed transactions in the active period before deducting external operating costs."
                  example={`If 100 subscriptions close at ${currencySymbol}10 each, Total Net Revenue is ${currencySymbol}1,000.`}
                  isDarkMode={isDarkMode}
                />
              </div>
              <p
                className={`text-3xl font-extrabold tracking-tight tabular-nums ${
                  isDarkMode ? 'text-white' : 'text-[#001F3F]'
                }`}
              >
                {currencySymbol}{metrics.totalRevenue.toLocaleString()}
              </p>
            </div>
            <div className="p-2.5 bg-indigo-500/10 text-indigo-500 rounded-xl shrink-0">
              {currencyCode === 'USD' ? (
                <DollarSign className="w-5 h-5" />
              ) : (
                <span className="w-5 h-5 flex items-center justify-center text-base font-extrabold leading-none">
                  {currencySymbol}
                </span>
              )}
            </div>
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold tabular-nums">
            {metrics.momGrowth >= 0 ? (
              <ArrowUpRight className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <ArrowDownRight className="w-4 h-4 text-rose-500 shrink-0" />
            )}
            <span className={metrics.momGrowth >= 0 ? 'text-emerald-500' : 'text-rose-500'}>
              MoM Growth: {metrics.momGrowth > 0 ? `+${metrics.momGrowth}%` : `${metrics.momGrowth}%`}
            </span>
          </div>
        </div>

        {/* Monthly Revenue Baseline */}
        <div className={`p-6 rounded-2xl border transition-colors ${surfaceClass}`}>
          <div className="flex justify-between items-start gap-3">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center">
                <span className={`text-xs font-semibold ${mutedTextClass}`}>
                  Monthly Baseline (MRR)
                </span>
                <KPITooltip
                  title="Monthly Baseline (MRR)"
                  definition="Baseline monthly run-rate smoothed across the most recent 3 months of completed transactions."
                  example="Helps measure steady-state recurring cash flow across seasonal fluctuations."
                  isDarkMode={isDarkMode}
                />
              </div>
              <p
                className={`text-3xl font-extrabold tracking-tight tabular-nums ${
                  isDarkMode ? 'text-white' : 'text-[#001F3F]'
                }`}
              >
                {currencySymbol}{metrics.mrrEstimate.toLocaleString()}
              </p>
            </div>
            <div className="p-2.5 bg-emerald-500/10 text-emerald-500 rounded-xl shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className={`mt-4 text-xs font-medium tabular-nums ${mutedTextClass}`}>
            {metrics.transactionCount.toLocaleString()} completed transactions
          </div>
        </div>

        {/* Active Clients & AOV */}
        <div className={`p-6 rounded-2xl border transition-colors ${surfaceClass}`}>
          <div className="flex justify-between items-start gap-3">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center">
                <span className={`text-xs font-semibold ${mutedTextClass}`}>
                  Active Clients
                </span>
                <KPITooltip
                  title="Active Clients & AOV"
                  definition="Unique paying customers in the selected dataset alongside Average Order Value per completed transaction."
                  example="A broader buyer count lowers revenue concentration risk."
                  isDarkMode={isDarkMode}
                />
              </div>
              <p
                className={`text-3xl font-extrabold tracking-tight tabular-nums ${
                  isDarkMode ? 'text-white' : 'text-[#001F3F]'
                }`}
              >
                {metrics.activeCustomers.toLocaleString()}
              </p>
            </div>
            <div className="p-2.5 bg-sky-500/10 text-sky-500 rounded-xl shrink-0">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className={`mt-4 text-xs font-medium tabular-nums ${mutedTextClass}`}>
            Avg Order Value:{' '}
            <span className={`font-bold ${isDarkMode ? 'text-slate-100' : 'text-[#001F3F]'}`}>
              {currencySymbol}{metrics.averageOrderValue.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Revenue Leakage */}
        <div className={`p-6 rounded-2xl border transition-colors ${surfaceClass}`}>
          <div className="flex justify-between items-start gap-3">
            <div className="space-y-2 min-w-0">
              <div className="flex items-center">
                <span className={`text-xs font-semibold ${mutedTextClass}`}>
                  Revenue Leakage
                </span>
                <KPITooltip
                  title="Revenue Leakage"
                  definition="Total monetary value lost to refunds and returns relative to gross transaction volume."
                  example={`If gross sales are ${currencySymbol}10,000 with ${currencySymbol}1,000 refunded, Leakage is ${currencySymbol}1,000 (10.0% rate).`}
                  isDarkMode={isDarkMode}
                />
              </div>
              <p className="text-3xl font-extrabold tracking-tight text-rose-500 tabular-nums">
                {currencySymbol}{metrics.totalRefunds.toLocaleString()}
              </p>
            </div>
            <div className="p-2.5 bg-rose-500/10 text-rose-500 rounded-xl shrink-0">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-rose-500 tabular-nums">
            <ArrowDownRight className="w-4 h-4 shrink-0" />
            <span>Leakage rate: {metrics.refundRate}%</span>
          </div>
        </div>
      </section>

      {/* Recharts Visualizations Grid: Line Chart & Bar Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Recharts LineChart — Monthly Trajectory */}
        <div className={`lg:col-span-7 p-6 sm:p-7 rounded-2xl border flex flex-col justify-between ${surfaceClass}`}>
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base font-bold flex items-center gap-2">
                  <LucideLineChart className="w-4 h-4 text-indigo-500 shrink-0" />
                  <span>Monthly Financial Trajectory</span>
                </h3>
                <p className={`text-xs ${mutedTextClass}`}>
                  {lineMode === 'revenue'
                    ? 'Completed revenue, 3-month rolling average, and refund leakage'
                    : 'Monthly completed order count vs. average order value'}
                </p>
              </div>

              {/* Line Chart Series Toggle */}
              <div className={`inline-flex items-center gap-1 p-1 rounded-xl self-start ${segmentContainerClass}`}>
                <button
                  type="button"
                  onClick={() => setLineMode('revenue')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    lineMode === 'revenue' ? activeSegmentClass : inactiveSegmentClass
                  }`}
                >
                  Revenue & Refunds
                </button>
                <button
                  type="button"
                  onClick={() => setLineMode('volume')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    lineMode === 'volume' ? activeSegmentClass : inactiveSegmentClass
                  }`}
                >
                  Orders & AOV
                </button>
              </div>
            </div>

            <div className="h-[320px] w-full">
              {lineSeriesData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={lineSeriesData}
                    margin={{ top: 12, right: 12, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="monthName"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 11, fill: axisTickColor, fontWeight: 600 }}
                      dy={6}
                    />
                    {lineMode === 'revenue' ? (
                      <>
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          width={58}
                          tick={{ fontSize: 11, fill: axisTickColor }}
                          tickFormatter={(val: number) => formatCompactCurrency(val, currencySymbol)}
                        />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const row = payload[0]?.payload as EnrichedMonthlyPoint;
                            return (
                              <div
                                className={`p-3 rounded-xl border shadow-lg text-xs space-y-1.5 ${
                                  isDarkMode
                                    ? 'bg-slate-950 border-slate-700 text-slate-100'
                                    : 'bg-white border-slate-200 text-slate-800'
                                }`}
                              >
                                <div className={`font-bold border-b pb-1 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                                  {label}
                                </div>
                                <div className="flex justify-between gap-5 tabular-nums">
                                  <span className="text-indigo-500 font-semibold">Completed Revenue</span>
                                  <span className="font-bold">{currencySymbol}{row.revenue.toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between gap-5 tabular-nums">
                                  <span className="text-emerald-500 font-semibold">3-Mo Rolling Avg</span>
                                  <span className="font-bold">{currencySymbol}{row.rollingAvg.toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between gap-5 tabular-nums">
                                  <span className="text-rose-500 font-semibold">Refunds / Leakage</span>
                                  <span className="font-bold">{currencySymbol}{row.refunds.toLocaleString()}</span>
                                </div>
                                <div
                                  className={`pt-1 border-t text-[11px] flex justify-between gap-5 tabular-nums ${
                                    isDarkMode ? 'border-slate-800 text-slate-400' : 'border-slate-100 text-slate-500'
                                  }`}
                                >
                                  <span>{row.transactions} orders</span>
                                  <span>{row.netMarginPct}% net retention</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend
                          wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }}
                          iconType="circle"
                          iconSize={8}
                        />
                        <Line
                          type="monotone"
                          dataKey="revenue"
                          name="Completed Revenue"
                          stroke="#6366f1"
                          strokeWidth={2.5}
                          dot={{ r: 3.5, fill: '#6366f1', strokeWidth: 0 }}
                          activeDot={{ r: 5.5 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="rollingAvg"
                          name="3-Mo Rolling Avg"
                          stroke="#10b981"
                          strokeWidth={2}
                          strokeDasharray="5 4"
                          dot={false}
                          activeDot={{ r: 4.5 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="refunds"
                          name="Refunds / Leakage"
                          stroke="#f43f5e"
                          strokeWidth={2}
                          dot={{ r: 2.5, fill: '#f43f5e', strokeWidth: 0 }}
                          activeDot={{ r: 4.5 }}
                        />
                      </>
                    ) : (
                      <>
                        <YAxis
                          yAxisId="left"
                          axisLine={false}
                          tickLine={false}
                          width={42}
                          tick={{ fontSize: 11, fill: axisTickColor }}
                        />
                        <YAxis
                          yAxisId="right"
                          orientation="right"
                          axisLine={false}
                          tickLine={false}
                          width={56}
                          tick={{ fontSize: 11, fill: axisTickColor }}
                          tickFormatter={(val: number) => formatCompactCurrency(val, currencySymbol)}
                        />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const row = payload[0]?.payload as EnrichedMonthlyPoint;
                            return (
                              <div
                                className={`p-3 rounded-xl border shadow-lg text-xs space-y-1.5 ${
                                  isDarkMode
                                    ? 'bg-slate-950 border-slate-700 text-slate-100'
                                    : 'bg-white border-slate-200 text-slate-800'
                                }`}
                              >
                                <div className={`font-bold border-b pb-1 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                                  {label}
                                </div>
                                <div className="flex justify-between gap-5 tabular-nums">
                                  <span className="text-indigo-500 font-semibold">Completed Orders</span>
                                  <span className="font-bold">{row.transactions.toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between gap-5 tabular-nums">
                                  <span className="text-amber-500 font-semibold">Avg Order Value</span>
                                  <span className="font-bold">{currencySymbol}{row.avgOrderValue.toLocaleString()}</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend
                          wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }}
                          iconType="circle"
                          iconSize={8}
                        />
                        <Line
                          yAxisId="left"
                          type="monotone"
                          dataKey="transactions"
                          name="Completed Orders"
                          stroke="#6366f1"
                          strokeWidth={2.5}
                          dot={{ r: 3.5, fill: '#6366f1', strokeWidth: 0 }}
                          activeDot={{ r: 5.5 }}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="avgOrderValue"
                          name={`Avg Order Value (${currencySymbol})`}
                          stroke="#f59e0b"
                          strokeWidth={2.5}
                          dot={{ r: 3.5, fill: '#f59e0b', strokeWidth: 0 }}
                          activeDot={{ r: 5.5 }}
                        />
                      </>
                    )}
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div
                  className={`h-full flex items-center justify-center border-2 border-dashed rounded-xl ${
                    isDarkMode ? 'border-slate-800' : 'border-slate-200'
                  }`}
                >
                  <p className={`text-xs ${mutedTextClass}`}>
                    No monthly trend data available for the selected range
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right: Recharts BarChart — Segment & Channel Breakdown */}
        <div className={`lg:col-span-5 p-6 sm:p-7 rounded-2xl border flex flex-col justify-between ${surfaceClass}`}>
          <div className="space-y-5">
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-base font-bold flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span>Segment Comparison</span>
                  </h3>
                  <p className={`text-xs ${mutedTextClass}`}>
                    {barDimension === 'category'
                      ? 'Revenue and refunds across product categories'
                      : barDimension === 'paymentMethod'
                      ? 'Performance across payment channels'
                      : 'Monthly completed revenue vs. refunds'}
                  </p>
                </div>

                {barDimension !== 'monthly' && (
                  <div className={`inline-flex items-center gap-1 p-0.5 rounded-lg shrink-0 ${segmentContainerClass}`}>
                    <button
                      type="button"
                      onClick={() => setBarMetric('revenue')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        barMetric === 'revenue' ? activeSegmentClass : inactiveSegmentClass
                      }`}
                    >
                      Revenue
                    </button>
                    <button
                      type="button"
                      onClick={() => setBarMetric('orders')}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        barMetric === 'orders' ? activeSegmentClass : inactiveSegmentClass
                      }`}
                    >
                      Orders
                    </button>
                  </div>
                )}
              </div>

              {/* Dimension Switcher */}
              <div className={`inline-flex items-center gap-1 p-1 rounded-xl self-start ${segmentContainerClass}`}>
                <button
                  type="button"
                  onClick={() => setBarDimension('category')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    barDimension === 'category' ? activeSegmentClass : inactiveSegmentClass
                  }`}
                >
                  Category
                </button>
                <button
                  type="button"
                  onClick={() => setBarDimension('paymentMethod')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    barDimension === 'paymentMethod' ? activeSegmentClass : inactiveSegmentClass
                  }`}
                >
                  Payment Method
                </button>
                <button
                  type="button"
                  onClick={() => setBarDimension('monthly')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    barDimension === 'monthly' ? activeSegmentClass : inactiveSegmentClass
                  }`}
                >
                  Monthly
                </button>
              </div>
            </div>

            <div className="h-[296px] w-full">
              {barChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={barChartData}
                    margin={{ top: 12, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="name"
                      axisLine={false}
                      tickLine={false}
                      interval={0}
                      tick={{ fontSize: 10, fill: axisTickColor, fontWeight: 600 }}
                      tickFormatter={(val: string) =>
                        val.length > 11 ? `${val.slice(0, 10)}…` : val
                      }
                      dy={6}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      width={52}
                      tick={{ fontSize: 11, fill: axisTickColor }}
                      tickFormatter={(val: number) =>
                        barDimension !== 'monthly' && barMetric === 'orders'
                          ? val.toLocaleString()
                          : formatCompactCurrency(val, currencySymbol)
                      }
                    />
                    <Tooltip
                      cursor={{
                        fill: isDarkMode
                          ? 'rgba(148, 163, 184, 0.08)'
                          : 'rgba(15, 23, 42, 0.04)',
                      }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const item = payload[0]?.payload as BreakdownBarItem;
                        return (
                          <div
                            className={`p-3 rounded-xl border shadow-lg text-xs space-y-1.5 ${
                              isDarkMode
                                ? 'bg-slate-950 border-slate-700 text-slate-100'
                                : 'bg-white border-slate-200 text-slate-800'
                            }`}
                          >
                            <div className={`font-bold border-b pb-1 ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                              {item.name}
                            </div>
                            <div className="flex justify-between gap-5 tabular-nums">
                              <span className="text-indigo-500 font-semibold">Revenue</span>
                              <span className="font-bold">
                                {currencySymbol}{item.revenue.toLocaleString()} ({item.sharePct}%)
                              </span>
                            </div>
                            <div className="flex justify-between gap-5 tabular-nums">
                              <span className="text-rose-500 font-semibold">Refunds</span>
                              <span className="font-bold">{currencySymbol}{item.refunds.toLocaleString()}</span>
                            </div>
                            <div
                              className={`pt-1 border-t text-[11px] flex justify-between gap-5 tabular-nums ${
                                isDarkMode
                                  ? 'border-slate-800 text-slate-400'
                                  : 'border-slate-100 text-slate-500'
                              }`}
                            >
                              <span>{item.completedOrders} completed</span>
                              <span>Avg {currencySymbol}{item.avgTicket.toLocaleString()}</span>
                            </div>
                          </div>
                        );
                      }}
                    />
                    <Legend
                      wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }}
                      iconType="circle"
                      iconSize={8}
                    />

                    {barDimension !== 'monthly' && barMetric === 'orders' ? (
                      <>
                        <Bar
                          dataKey="completedOrders"
                          name="Completed Orders"
                          fill="#6366f1"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={40}
                        />
                        <Bar
                          dataKey="refundedOrders"
                          name="Refunded / Cancelled"
                          fill="#f43f5e"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={40}
                        />
                      </>
                    ) : (
                      <>
                        <Bar
                          dataKey="revenue"
                          name="Completed Revenue"
                          fill={isDarkMode ? '#818cf8' : '#001F3F'}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={40}
                        />
                        <Bar
                          dataKey="refunds"
                          name="Refunds"
                          fill="#f43f5e"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={40}
                        />
                      </>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div
                  className={`h-full flex items-center justify-center border-2 border-dashed rounded-xl ${
                    isDarkMode ? 'border-slate-800' : 'border-slate-200'
                  }`}
                >
                  <p className={`text-xs ${mutedTextClass}`}>No segment data parsed</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* High-Density Breakdown Table (Categories / Channels) */}
      {barChartData.length > 0 && (
        <section className={`p-6 rounded-2xl border ${surfaceClass}`}>
          <div className={`flex items-center justify-between gap-4 pb-4 border-b ${isDarkMode ? 'border-slate-800' : 'border-slate-200/70'}`}>
            <h3 className="text-sm font-bold">
              {barDimension === 'category'
                ? 'Category Performance Summary'
                : barDimension === 'paymentMethod'
                ? 'Payment Channel Summary'
                : 'Monthly Breakdown Summary'}
            </h3>
            <span className={`text-xs tabular-nums ${mutedTextClass}`}>
              Showing {barChartData.length}{' '}
              {barDimension === 'category'
                ? 'categories'
                : barDimension === 'paymentMethod'
                ? 'methods'
                : 'months'}
            </span>
          </div>

          <div className="overflow-x-auto mt-2">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className={`border-b ${isDarkMode ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                  <th className="py-2.5 pr-4 font-semibold">Segment</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Completed Orders</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Avg Ticket</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Refunds</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Share</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Net Revenue</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isDarkMode ? 'divide-slate-800/70' : 'divide-slate-200/60'}`}>
                {barChartData.map((row) => (
                  <tr
                    key={row.name}
                    className={isDarkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'}
                  >
                    <td className="py-2.5 pr-4 font-semibold">{row.name}</td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {row.completedOrders.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {currencySymbol}{row.avgTicket.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums text-rose-500 font-medium">
                      {currencySymbol}{row.refunds.toLocaleString()}
                    </td>
                    <td className={`py-2.5 px-4 text-right tabular-nums ${mutedTextClass}`}>
                      {row.sharePct}%
                    </td>
                    <td className="py-2.5 pl-4 text-right tabular-nums font-bold">
                      {currencySymbol}{row.revenue.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
