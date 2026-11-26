import { FinancialRecord, MonthlyData, CategoryData, MetricSummary } from '../types';

export const CUSTOMER_CONCENTRATION_THRESHOLDS = {
  TOP_1_MODERATE_PCT: 10,
  TOP_1_HIGH_PCT: 20,
  TOP_5_MODERATE_PCT: 40,
  TOP_5_HIGH_PCT: 80,
  TOP_10_MODERATE_PCT: 60,
  TOP_10_HIGH_PCT: 90,
  OUTLIER_Z_THRESHOLD: 2.0,
} as const;

export const PRODUCT_DEPENDENCE_THRESHOLDS = {
  MODERATE_SHARE_PCT: 50,
  HIGH_SHARE_PCT: 60,
} as const;

export interface AnomalyInsight {
  id: string;
  title: string;
  desc: string;
  type: 'warning' | 'success' | 'info';
  severity?: 'Moderate' | 'High';
  significanceScore: number; // Internal priority ranking (higher = higher priority)
  metricName: string;
  zScore?: number;
  drivers: {
    label: string;
    items: string[];
    detail?: string;
  };
  statisticalBasis: string;
}

// Math helpers
function calcMean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function calcStdDev(values: number[], mean: number): number {
  if (values.length <= 1) return 0;
  const variance = values.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (values.length - 1);
  return Math.sqrt(variance);
}

function calcPercentiles(values: number[]): { q1: number; median: number; q3: number; iqr: number } {
  if (values.length === 0) return { q1: 0, median: 0, q3: 0, iqr: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = sorted[Math.floor(sorted.length * 0.25)];
  const median = sorted[Math.floor(sorted.length * 0.5)];
  const q3 = sorted[Math.floor(sorted.length * 0.75)];
  const iqr = q3 - q1;
  return { q1, median, q3, iqr };
}

/**
 * Business-Risk-Aware Anomaly Detection & Insights Engine
 */
export function detectDatasetAnomalies(
  records: FinancialRecord[],
  monthlyData: MonthlyData[],
  categoryData: CategoryData[],
  metrics: MetricSummary,
  currencySymbol: string = '$'
): AnomalyInsight[] {
  if (records.length === 0) return [];

  const insights: AnomalyInsight[] = [];
  const completedRecords = records.filter(r => r.status === 'Completed');
  const refundRecords = records.filter(r => r.status === 'Refunded' || r.status === 'Cancelled');

  // -------------------------------------------------------------
  // 1. Transaction Size Outlier Detection (IQR & Z-Score on transaction amounts)
  // -------------------------------------------------------------
  if (completedRecords.length >= 3) {
    const amounts = completedRecords.map(r => r.amount);
    const meanAmount = calcMean(amounts);
    const stdAmount = calcStdDev(amounts, meanAmount);
    const { q3, iqr } = calcPercentiles(amounts);
    const iqrThreshold = q3 + 1.5 * iqr;

    const outlierTxs = completedRecords
      .filter(r => (stdAmount > 0 && (r.amount - meanAmount) / stdAmount >= 2.0) || (iqr > 0 && r.amount > iqrThreshold))
      .sort((a, b) => b.amount - a.amount);

    if (outlierTxs.length > 0) {
      const topOutliers = outlierTxs.slice(0, 3);
      const topDriverNames = topOutliers.map(
        t => `${t.customer} (${currencySymbol}${t.amount.toLocaleString()} on ${t.date.toISOString().split('T')[0]})`
      );
      const maxZ = stdAmount > 0 ? (topOutliers[0].amount - meanAmount) / stdAmount : 2.5;
      const outlierRevShare = (outlierTxs.reduce((sum, t) => sum + t.amount, 0) / Math.max(1, metrics.totalRevenue)) * 100;

      insights.push({
        id: 'tx-outliers',
        title: `${outlierTxs.length} High-Value Transaction Outlier${outlierTxs.length > 1 ? 's' : ''} Detected`,
        desc: `${outlierTxs.length} transaction${outlierTxs.length > 1 ? 's' : ''} sit above the historical ticket baseline (${currencySymbol}${Math.round(meanAmount).toLocaleString()}, z-score ${maxZ.toFixed(2)}), driving ${outlierRevShare.toFixed(1)}% of total revenue.`,
        type: 'info',
        significanceScore: Math.min(100, Math.round(maxZ * 15 + outlierRevShare)),
        metricName: 'Ticket Size Z-Score Outliers',
        zScore: parseFloat(maxZ.toFixed(2)),
        drivers: {
          label: 'Key outlier transactions',
          items: topDriverNames,
          detail: `Dataset mean = ${currencySymbol}${Math.round(meanAmount).toLocaleString()} (std dev = ${currencySymbol}${Math.round(stdAmount).toLocaleString()})`
        },
        statisticalBasis: `z-score ${maxZ.toFixed(2)} above mean transaction size (IQR upper bound: ${currencySymbol}${Math.round(iqrThreshold).toLocaleString()}).`
      });
    }
  }

  // -------------------------------------------------------------
  // 2. Client Concentration Risk (Business Share Thresholds + Neutral Outlier Separation)
  // -------------------------------------------------------------
  const customerRevenues: Record<string, { total: number; count: number; name: string }> = {};
  completedRecords.forEach(r => {
    if (!customerRevenues[r.customer]) {
      customerRevenues[r.customer] = { total: 0, count: 0, name: r.customer };
    }
    customerRevenues[r.customer].total += r.amount;
    customerRevenues[r.customer].count += 1;
  });

  const customerList = Object.values(customerRevenues).sort((a, b) => b.total - a.total);
  if (customerList.length > 0) {
    const custValues = customerList.map(c => c.total);
    const meanCustRev = calcMean(custValues);
    const stdCustRev = calcStdDev(custValues, meanCustRev);
    const totalRev = Math.max(1, metrics.totalRevenue);

    const top5 = customerList.slice(0, 5);
    const top5Total = top5.reduce((sum, c) => sum + c.total, 0);
    const top5Share = (top5Total / totalRev) * 100;

    const top10 = customerList.slice(0, 10);
    const top10Total = top10.reduce((sum, c) => sum + c.total, 0);
    const top10Share = (top10Total / totalRev) * 100;

    const topClient = customerList[0];
    const topClientZ = stdCustRev > 0 ? (topClient.total - meanCustRev) / stdCustRev : 0;
    const topClientShare = (topClient.total / totalRev) * 100;

    const isHighRisk =
      topClientShare > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_HIGH_PCT ||
      top5Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_5_HIGH_PCT ||
      top10Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_10_HIGH_PCT;

    const isModerateRisk =
      topClientShare > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_MODERATE_PCT ||
      top5Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_5_MODERATE_PCT ||
      top10Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_10_MODERATE_PCT;

    if (isModerateRisk) {
      const severity: 'Moderate' | 'High' = isHighRisk ? 'High' : 'Moderate';
      const topDrivers = top5.slice(0, 3).map(
        c => `${c.name}: ${currencySymbol}${c.total.toLocaleString()} (${((c.total / totalRev) * 100).toFixed(1)}% of revenue)`
      );

      insights.push({
        id: 'client-concentration',
        title: `${severity} Concentration Risk`,
        desc: `Top client (${topClient.name}) is ${topClientShare.toFixed(1)}% of revenue (z-score ${topClientZ.toFixed(2)}). Top 5 clients = ${top5Share.toFixed(1)}% of revenue; top 10 clients = ${top10Share.toFixed(1)}% of revenue.`,
        type: 'warning',
        severity,
        significanceScore: isHighRisk ? 95 : 80,
        metricName: 'Client Portfolio Concentration',
        zScore: parseFloat(topClientZ.toFixed(2)),
        drivers: {
          label: 'Primary concentration drivers',
          items: topDrivers,
          detail: `Severity: ${severity}. Top 5 = ${currencySymbol}${top5Total.toLocaleString()} (${top5Share.toFixed(1)}% of revenue); top 10 = ${top10Share.toFixed(1)}% of revenue.`
        },
        statisticalBasis: `Exceeds risk threshold (top 1 > ${CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_MODERATE_PCT}%, top 5 > ${CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_5_MODERATE_PCT}%, or top 10 > ${CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_10_MODERATE_PCT}%).`
      });
    } else {
      // Concentration is healthy under all business thresholds
      insights.push({
        id: 'client-diversity',
        title: 'Well-Diversified Client Base',
        desc: `Revenue is well diversified: top 5 clients = ${top5Share.toFixed(1)}%.`,
        type: 'success',
        significanceScore: 25,
        metricName: 'Client Distribution Dispersion',
        drivers: {
          label: 'Top contributing clients',
          items: top5.slice(0, 3).map(
            c => `${c.name}: ${currencySymbol}${c.total.toLocaleString()} (${((c.total / totalRev) * 100).toFixed(1)}% of revenue)`
          ),
          detail: `Top client (${topClient.name}) = ${topClientShare.toFixed(1)}% of revenue; top 10 clients = ${top10Share.toFixed(1)}% of revenue across ${customerList.length} accounts.`
        },
        statisticalBasis: `All tiers below concentration thresholds (top 1 <= ${CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_MODERATE_PCT}%, top 5 <= ${CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_5_MODERATE_PCT}%, top 10 <= ${CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_10_MODERATE_PCT}%).`
      });

      // If the largest account is statistically high vs average client, surface as neutral informational outlier
      if (topClientZ >= CUSTOMER_CONCENTRATION_THRESHOLDS.OUTLIER_Z_THRESHOLD) {
        insights.push({
          id: 'largest-client-outlier',
          title: 'Largest account (statistical outlier)',
          desc: `${topClient.name} is ${topClientShare.toFixed(1)}% of revenue, well above the average client (${currencySymbol}${Math.round(meanCustRev).toLocaleString()}, z-score ${topClientZ.toFixed(2)}) but not a concentration risk.`,
          type: 'info',
          significanceScore: 45,
          metricName: 'Largest Account Statistical Outlier',
          zScore: parseFloat(topClientZ.toFixed(2)),
          drivers: {
            label: 'Account comparison',
            items: [
              `${topClient.name}: ${currencySymbol}${topClient.total.toLocaleString()} (${topClientShare.toFixed(1)}% of revenue)`,
              `Portfolio client average: ${currencySymbol}${Math.round(meanCustRev).toLocaleString()} across ${customerList.length} accounts`,
            ],
            detail: `Remaining top 5 share is ${top5Share.toFixed(1)}% of revenue.`
          },
          statisticalBasis: `${topClientShare.toFixed(1)}% of revenue with z-score ${topClientZ.toFixed(2)} vs portfolio mean; below the ${CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_MODERATE_PCT}% concentration threshold.`
        });
      }
    }
  }

  // -------------------------------------------------------------
  // 3. Time Series Monthly Trajectory & Monthly Outliers (Z-score on monthly revenue)
  // -------------------------------------------------------------
  if (monthlyData.length >= 3) {
    const monthRevs = monthlyData.map(m => m.revenue);
    const meanMonthRev = calcMean(monthRevs);
    const stdMonthRev = calcStdDev(monthRevs, meanMonthRev);

    const momDeltas: { month: string; delta: number; deltaPct: number; zScore: number }[] = [];
    for (let i = 1; i < monthlyData.length; i++) {
      const prev = monthlyData[i - 1].revenue;
      const curr = monthlyData[i].revenue;
      const delta = curr - prev;
      const deltaPct = prev > 0 ? (delta / prev) * 100 : 0;
      const z = stdMonthRev > 0 ? (curr - meanMonthRev) / stdMonthRev : 0;
      momDeltas.push({ month: monthlyData[i].monthName, delta, deltaPct, zScore: z });
    }

    momDeltas.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    const biggestShift = momDeltas[0];

    const monthlyZScores = monthlyData.map(m => ({
      month: m.monthName,
      rev: m.revenue,
      z: stdMonthRev > 0 ? (m.revenue - meanMonthRev) / stdMonthRev : 0
    }));
    monthlyZScores.sort((a, b) => b.z - a.z);
    const peakMonth = monthlyZScores[0];
    const troughMonth = monthlyZScores[monthlyZScores.length - 1];

    if (peakMonth.z >= 1.5) {
      insights.push({
        id: 'monthly-peak-anomaly',
        title: `Positive Revenue Surge in ${peakMonth.month}`,
        desc: `${peakMonth.month} generated ${currencySymbol}${peakMonth.rev.toLocaleString()}, sitting above the monthly baseline of ${currencySymbol}${Math.round(meanMonthRev).toLocaleString()} (z-score ${peakMonth.z.toFixed(2)}).`,
        type: 'success',
        significanceScore: Math.min(100, Math.round(peakMonth.z * 25)),
        metricName: 'Monthly Volume Anomaly',
        zScore: parseFloat(peakMonth.z.toFixed(2)),
        drivers: {
          label: 'Contributing period breakdown',
          items: [
            `${peakMonth.month}: ${currencySymbol}${peakMonth.rev.toLocaleString()} (z-score ${peakMonth.z.toFixed(2)})`,
            biggestShift ? `Largest single change: ${biggestShift.month} (${biggestShift.delta >= 0 ? '+' : '-'}${currencySymbol}${Math.abs(biggestShift.delta).toLocaleString()} MoM / ${biggestShift.deltaPct.toFixed(1)}%)` : ''
          ].filter(Boolean),
          detail: `Historical monthly mean: ${currencySymbol}${Math.round(meanMonthRev).toLocaleString()} (std dev = ${currencySymbol}${Math.round(stdMonthRev).toLocaleString()})`
        },
        statisticalBasis: `Monthly revenue z-score ${peakMonth.z.toFixed(2)} above historical monthly average.`
      });
    }

    if (troughMonth.z <= -1.5) {
      insights.push({
        id: 'monthly-dip-anomaly',
        title: `Significant Performance Dip in ${troughMonth.month}`,
        desc: `${troughMonth.month} revenue (${currencySymbol}${troughMonth.rev.toLocaleString()}) fell below the monthly baseline of ${currencySymbol}${Math.round(meanMonthRev).toLocaleString()} (z-score ${troughMonth.z.toFixed(2)}).`,
        type: 'warning',
        significanceScore: Math.min(100, Math.round(Math.abs(troughMonth.z) * 28)),
        metricName: 'Monthly Downward Volatility',
        zScore: parseFloat(troughMonth.z.toFixed(2)),
        drivers: {
          label: 'Contributing time period',
          items: [`${troughMonth.month}: ${currencySymbol}${troughMonth.rev.toLocaleString()} (z-score ${troughMonth.z.toFixed(2)} vs mean ${currencySymbol}${Math.round(meanMonthRev).toLocaleString()})`],
          detail: `Investigate customer churn or seasonality patterns during this interval.`
        },
        statisticalBasis: `Trough month z-score ${troughMonth.z.toFixed(2)} relative to historical monthly distribution.`
      });
    }
  }

  // -------------------------------------------------------------
  // 4. Product / Stream Revenue Dominance (Share-of-Revenue Thresholds, No Z-Score)
  // -------------------------------------------------------------
  if (categoryData.length >= 2) {
    const topCat = categoryData[0];

    if (topCat.percentage > PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT || topCat.percentage >= PRODUCT_DEPENDENCE_THRESHOLDS.MODERATE_SHARE_PCT) {
      const isHighDependence = topCat.percentage > PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT;
      const severity: 'Moderate' | 'High' = isHighDependence ? 'High' : 'Moderate';

      const catCustomers: Record<string, number> = {};
      completedRecords
        .filter(r => r.category === topCat.category)
        .forEach(r => {
          catCustomers[r.customer] = (catCustomers[r.customer] || 0) + r.amount;
        });
      const topCatCusts = Object.entries(catCustomers)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([name, val]) => `${name} (${currencySymbol}${val.toLocaleString()} in ${topCat.category})`);

      insights.push({
        id: 'category-concentration',
        title: `Product Dominance: "${topCat.category}"`,
        desc: isHighDependence
          ? `High dependence: "${topCat.category}" generates ${topCat.percentage}% of revenue (${currencySymbol}${topCat.revenue.toLocaleString()} across ${topCat.count || topCat.transactions} orders).`
          : `Moderate dependence: "${topCat.category}" generates ${topCat.percentage}% of revenue (${currencySymbol}${topCat.revenue.toLocaleString()} across ${topCat.count || topCat.transactions} orders).`,
        type: isHighDependence ? 'warning' : 'info',
        severity,
        significanceScore: isHighDependence ? 72 : 52,
        metricName: 'Category Revenue Share',
        drivers: {
          label: `Key clients driving ${topCat.category}`,
          items: topCatCusts.length > 0 ? topCatCusts : [`${topCat.category} total volume: ${currencySymbol}${topCat.revenue.toLocaleString()} (${topCat.count || topCat.transactions} orders)`],
          detail: `${topCat.category} contributes ${topCat.percentage}% of revenue (${currencySymbol}${topCat.revenue.toLocaleString()} of ${currencySymbol}${metrics.totalRevenue.toLocaleString()}).`
        },
        statisticalBasis: isHighDependence
          ? `Share of revenue exceeds ${PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT}% (High dependence across ${categoryData.length} categories).`
          : `Share of revenue is ${topCat.percentage}% across ${categoryData.length} categories (Moderate dependence threshold: ${PRODUCT_DEPENDENCE_THRESHOLDS.MODERATE_SHARE_PCT}%).`
      });
    }
  }

  // -------------------------------------------------------------
  // 5. Revenue Leakage & Refund Driver Analysis
  // -------------------------------------------------------------
  if (refundRecords.length > 0) {
    const refundByCustomer: Record<string, number> = {};
    const refundByCategory: Record<string, number> = {};
    refundRecords.forEach(r => {
      refundByCustomer[r.customer] = (refundByCustomer[r.customer] || 0) + r.amount;
      refundByCategory[r.category] = (refundByCategory[r.category] || 0) + r.amount;
    });

    const topRefundCusts = Object.entries(refundByCustomer).sort((a, b) => b[1] - a[1]);
    const topRefundCat = Object.entries(refundByCategory).sort((a, b) => b[1] - a[1])[0];

    const totalRefunds = metrics.totalRefunds;
    const topCustRefund = topRefundCusts[0];
    const topCustRefundShare = totalRefunds > 0 ? (topCustRefund[1] / totalRefunds) * 100 : 0;

    const isHighLeakage = metrics.refundRate >= 5.0 || topCustRefundShare >= 40;
    const priority = isHighLeakage ? 78 : 30;

    const topRefundDrivers = topRefundCusts.slice(0, 3).map(
      ([name, amt]) => `${name} (${currencySymbol}${amt.toLocaleString()} / ${((amt / Math.max(1, totalRefunds)) * 100).toFixed(1)}% of all refunds)`
    );

    insights.push({
      id: 'refund-leakage-drivers',
      title: isHighLeakage ? 'Concentrated Revenue Leakage Detected' : 'Baseline Refund & Churn Profile',
      desc: isHighLeakage
        ? `Refunds total ${currencySymbol}${totalRefunds.toLocaleString()} (${metrics.refundRate}% leakage). ${topCustRefund[0]} and ${topRefundCat ? topRefundCat[0] : 'core stream'} account for the primary share of cancelled transaction value.`
        : `Overall refund leakage is maintained at a healthy ${metrics.refundRate}% baseline (${currencySymbol}${totalRefunds.toLocaleString()}).`,
      type: isHighLeakage ? 'warning' : 'success',
      significanceScore: priority,
      metricName: 'Refund Leakage Drivers',
      drivers: {
        label: 'Primary refund driver accounts',
        items: topRefundDrivers,
        detail: topRefundCat ? `Most affected product stream: "${topRefundCat[0]}" (${currencySymbol}${topRefundCat[1].toLocaleString()} refunded)` : undefined
      },
      statisticalBasis: `${topRefundCusts.length} account(s) drive ${currencySymbol}${totalRefunds.toLocaleString()} in cancellations (${topCustRefundShare.toFixed(1)}% in top account).`
    });
  }

  // Rank insights by priority score
  insights.sort((a, b) => b.significanceScore - a.significanceScore);

  return insights;
}
