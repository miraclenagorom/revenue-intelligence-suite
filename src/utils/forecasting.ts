import { MonthlyData } from '../types';

export interface ForecastPoint {
  name: string;
  type: 'Historical' | 'Forecast';
  actualRevenue: number | null;
  projectedRevenue: number | null;
  lowerBound: number | null;
  upperBound: number | null;
  ciRange: [number, number] | null;
  trendOnly?: number | null;
}

export interface ForecastModelSummary {
  modelType: string;
  monthlyGrowthDelta: number; // in selected currency
  monthlyGrowthRatePct: number; // in %
  rSquared: number | null;
  rmse: number;
  sampleCount: number;
  horizonMonths: number;
  baselineRevenue: number;
  horizonFinalProjected: number;
  horizonFinalLower: number;
  horizonFinalUpper: number;
  totalForecastedRevenue: number;
  isAvailable: boolean;
  isLowConfidence: boolean;
  plainEnglishExplanation: string;
}

export interface ForecastResult {
  dataPoints: ForecastPoint[];
  summary: ForecastModelSummary;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Fit linear regression: y = alpha + beta * t
 */
function fitLinearTrend(y: number[]): { alpha: number; beta: number; rSquared: number | null; rmse: number } {
  const n = y.length;
  if (n === 0) return { alpha: 0, beta: 0, rSquared: null, rmse: 0 };
  if (n === 1) return { alpha: y[0], beta: 0, rSquared: null, rmse: 0 };

  let sumT = 0;
  let sumY = 0;
  let sumT2 = 0;
  let sumTY = 0;

  for (let i = 0; i < n; i++) {
    const t = i + 1;
    sumT += t;
    sumY += y[i];
    sumT2 += t * t;
    sumTY += t * y[i];
  }

  const meanT = sumT / n;
  const meanY = sumY / n;

  const denom = sumT2 - n * meanT * meanT;
  const beta = denom !== 0 ? (sumTY - n * meanT * meanY) / denom : 0;
  const alpha = meanY - beta * meanT;

  // Calculate R^2 (only when n >= 6) and RMSE
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const t = i + 1;
    const yHat = alpha + beta * t;
    ssTot += Math.pow(y[i] - meanY, 2);
    ssRes += Math.pow(y[i] - yHat, 2);
  }

  const rSquared =
    n >= 6
      ? ssTot > 0
        ? Math.max(0, Math.min(1, 1 - ssRes / ssTot))
        : 1
      : null;
  const rmse = Math.sqrt(ssRes / (n > 2 ? n - 2 : n));

  return { alpha, beta, rSquared, rmse };
}

/**
 * Compute real statistical forecasting with linear regression, prediction
 * intervals, robust seasonal decomposition when sufficient history exists (>=24 mo),
 * minimum 6-month history enforcement, non-negative projection clamping, and
 * plain-English basis explanation.
 */
export function computeStatisticalForecast(
  monthlyData: MonthlyData[],
  horizonMonths: number = 12,
  confidenceZ: number = 1.645, // ~90% Confidence Interval (use 1.96 for 95%)
  currencySymbol: string = '$'
): ForecastResult {
  const n = monthlyData.length;

  if (n < 6) {
    const lastRevenue = n > 0 ? Math.max(0, monthlyData[n - 1].revenue) : 0;
    return {
      dataPoints: [],
      summary: {
        modelType: n === 0 ? "No historical data" : "Insufficient history",
        monthlyGrowthDelta: 0,
        monthlyGrowthRatePct: 0,
        rSquared: null,
        rmse: 0,
        sampleCount: n,
        horizonMonths,
        baselineRevenue: lastRevenue,
        horizonFinalProjected: 0,
        horizonFinalLower: 0,
        horizonFinalUpper: 0,
        totalForecastedRevenue: 0,
        isAvailable: false,
        isLowConfidence: false,
        plainEnglishExplanation: "Forecasts need at least 6 months of history."
      }
    };
  }

  const isLowConfidence = n >= 6 && n <= 11;
  const historicalRevenues = monthlyData.map(m => Math.max(0, m.revenue));
  const lastActual = monthlyData[n - 1];
  const lastActualRevenue = Math.max(0, lastActual.revenue);

  // 1. Fit Linear Trend (OLS)
  const { alpha, beta, rSquared, rmse } = fitLinearTrend(historicalRevenues);

  // Mean t and sum of squared diffs for standard error extrapolation
  let sumT = 0;
  let ssT = 0;
  for (let i = 0; i < n; i++) {
    const t = i + 1;
    sumT += t;
  }
  const meanT = sumT / Math.max(1, n);
  for (let i = 0; i < n; i++) {
    const t = i + 1;
    ssT += Math.pow(t - meanT, 2);
  }
  if (ssT === 0) ssT = 1;

  // 2. Seasonality estimation requires at least 2 full annual cycles (>= 24 months)
  // to separate real recurring seasonal patterns from single-period noise.
  const hasSeasonality = n >= 24;
  const seasonalIndices: Record<number, number> = {};

  if (hasSeasonality) {
    const monthRatios: Record<number, number[]> = {};
    monthlyData.forEach((item, idx) => {
      const parts = item.monthKey.split('-');
      const monthIdx = parseInt(parts[1], 10) - 1; // 0..11
      const t = idx + 1;
      const trendVal = Math.max(1, alpha + beta * t);
      const ratio = Math.max(0, item.revenue) / trendVal;

      if (!monthRatios[monthIdx]) monthRatios[monthIdx] = [];
      monthRatios[monthIdx].push(ratio);
    });

    let ratioSum = 0;
    let countedMonths = 0;
    for (let m = 0; m < 12; m++) {
      if (monthRatios[m] && monthRatios[m].length >= 2) {
        const avg = monthRatios[m].reduce((a, b) => a + b, 0) / monthRatios[m].length;
        seasonalIndices[m] = avg;
        ratioSum += avg;
        countedMonths++;
      } else {
        seasonalIndices[m] = 1.0;
        ratioSum += 1.0;
        countedMonths++;
      }
    }

    const factor = countedMonths > 0 ? countedMonths / ratioSum : 1.0;
    for (let m = 0; m < 12; m++) {
      seasonalIndices[m] *= factor;
      seasonalIndices[m] = Math.max(0.7, Math.min(1.4, seasonalIndices[m]));
    }
  }

  // Parse starting date for future projection labels
  const lastParts = lastActual.monthKey.split('-');
  const lastYear = parseInt(lastParts[0], 10);
  const lastMonthIdx = parseInt(lastParts[1], 10) - 1;

  // Construct combined points: Historical points + Bridge + Future Forecast
  const dataPoints: ForecastPoint[] = [];

  // Historical points
  monthlyData.forEach(item => {
    dataPoints.push({
      name: item.monthName,
      type: 'Historical',
      actualRevenue: Math.max(0, item.revenue),
      projectedRevenue: null,
      lowerBound: null,
      upperBound: null,
      ciRange: null
    });
  });

  // Bridge at last actual point
  const lastPointIndex = dataPoints.length - 1;
  if (lastPointIndex >= 0) {
    dataPoints[lastPointIndex] = {
      ...dataPoints[lastPointIndex],
      projectedRevenue: lastActualRevenue,
      lowerBound: lastActualRevenue,
      upperBound: lastActualRevenue,
      ciRange: [lastActualRevenue, lastActualRevenue]
    };
  }

  // Future months projection
  let totalForecastedRevenue = 0;
  let horizonFinalProjected = lastActualRevenue;
  let horizonFinalLower = lastActualRevenue;
  let horizonFinalUpper = lastActualRevenue;

  // Baseline standard error for prediction intervals
  const baseSe = rmse > 0 ? rmse : Math.max(50, lastActualRevenue * 0.08);

  for (let h = 1; h <= horizonMonths; h++) {
    const t = n + h;
    const futureDate = new Date(lastYear, lastMonthIdx + h, 1);
    const futureMonthIdx = futureDate.getMonth();
    const futureYear = futureDate.getFullYear();
    const name = `${MONTH_NAMES[futureMonthIdx]} ${futureYear}`;

    // Linear trend projection anchored to model trend, clamped >= 0 before & after seasonal factor
    let pointForecast = Math.max(0, Math.round(alpha + beta * t));

    // Apply seasonal adjustment if validated multi-year seasonality exists
    if (hasSeasonality) {
      const seasonalFactor = seasonalIndices[futureMonthIdx] || 1.0;
      pointForecast = Math.max(0, Math.round(pointForecast * seasonalFactor));
    }

    // Prediction interval standard error expanding over horizon
    // SE(h) = s_e * sqrt(1 + 1/n + (t - meanT)^2 / sum((t - meanT)^2))
    const seMultiplier = Math.sqrt(1 + 1 / n + Math.pow(t - meanT, 2) / ssT);
    const marginOfError = Math.round(confidenceZ * baseSe * seMultiplier);

    const lowerBound = Math.max(0, pointForecast - marginOfError);
    const upperBound = Math.max(0, pointForecast + marginOfError);

    dataPoints.push({
      name,
      type: 'Forecast',
      actualRevenue: null,
      projectedRevenue: pointForecast,
      lowerBound,
      upperBound,
      ciRange: [lowerBound, upperBound]
    });

    totalForecastedRevenue += pointForecast;

    if (h === horizonMonths) {
      horizonFinalProjected = Math.max(0, pointForecast);
      horizonFinalLower = Math.max(0, lowerBound);
      horizonFinalUpper = Math.max(0, upperBound);
    }
  }

  // Compute model metrics for summary
  const avgMonthlyRev = historicalRevenues.reduce((a, b) => a + b, 0) / n;
  const growthRatePct = avgMonthlyRev > 0 ? (beta / avgMonthlyRev) * 100 : 0;

  // Generate plain-English explanation based on parameters
  let plainEnglishExplanation = "";
  const formattedDelta = `${beta >= 0 ? '+' : '-'}${currencySymbol}${Math.abs(Math.round(beta)).toLocaleString()}/mo`;
  if (hasSeasonality) {
    plainEnglishExplanation = `Based on multi-year seasonal decomposition with trailing ${n}-month trend (${formattedDelta}).`;
  } else if (isLowConfidence) {
    plainEnglishExplanation = `Low confidence: limited history (${n} months). Based on trailing ${n}-month regression trend (${formattedDelta}) with statistical prediction bounds.`;
  } else {
    plainEnglishExplanation = `Based on trailing ${n}-month regression trend (${formattedDelta}) with statistical prediction bounds.`;
  }

  const modelType = hasSeasonality
    ? "Seasonal Decomposition"
    : "Linear Regression Trend";

  return {
    dataPoints,
    summary: {
      modelType,
      monthlyGrowthDelta: Math.round(beta),
      monthlyGrowthRatePct: parseFloat(growthRatePct.toFixed(1)),
      rSquared: rSquared !== null ? parseFloat(rSquared.toFixed(2)) : null,
      rmse: Math.round(rmse),
      sampleCount: n,
      horizonMonths,
      baselineRevenue: lastActualRevenue,
      horizonFinalProjected: Math.max(0, horizonFinalProjected),
      horizonFinalLower: Math.max(0, horizonFinalLower),
      horizonFinalUpper: Math.max(0, horizonFinalUpper),
      totalForecastedRevenue: Math.max(0, totalForecastedRevenue),
      isAvailable: true,
      isLowConfidence,
      plainEnglishExplanation
    }
  };
}

