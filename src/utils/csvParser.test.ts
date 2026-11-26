import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import {
  parseCSV,
  parseDate,
  detectDateColumnFormat,
  parseAmount,
  detectCurrencyFromAmountColumn,
  autoDetectColumns,
  processRecordsDetailed,
  buildSkippedRowsCSV,
  calculateSummaries,
} from './csvParser';
import { computeStatisticalForecast } from './forecasting';
import {
  detectDatasetAnomalies,
  CUSTOMER_CONCENTRATION_THRESHOLDS,
  PRODUCT_DEPENDENCE_THRESHOLDS,
} from './anomalyDetection';
import { sampleDatasets } from '../data/sampleDatasets';
import { FinancialRecord, MonthlyData } from '../types';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

function assertDateParts(
  d: Date | null,
  year: number,
  month1Based: number,
  day: number,
  label: string
): void {
  assert(d !== null, `${label}: expected valid Date, got null`);
  if (!d) return;
  assertEqual(d.getFullYear(), year, `${label} year`);
  assertEqual(d.getMonth() + 1, month1Based, `${label} month`);
  assertEqual(d.getDate(), day, `${label} day`);
}

// 1. Date parsing: time suffixes, YYYY/MM/DD, DD/MM/YY pivot, and Excel serials
assertDateParts(parseDate('13/01/2026 14:30', 'DMY'), 2026, 1, 13, 'DMY 24h time suffix');
assertDateParts(parseDate('13/01/2026 2:30 PM', 'DMY'), 2026, 1, 13, 'DMY 12h PM suffix');
assertDateParts(parseDate('01/13/2026 2:30 PM', 'MDY'), 2026, 1, 13, 'MDY 12h PM suffix');
assertDateParts(parseDate('2026-01-13 14:30'), 2026, 1, 13, 'ISO space time suffix');
assertDateParts(parseDate('13 Jan 2026 2:30 PM'), 2026, 1, 13, 'Month name time suffix');
assertEqual(parseDate('13/01/2026 25:99', 'DMY'), null, 'Invalid time suffix rejected');

assertDateParts(parseDate('2026/01/13'), 2026, 1, 13, 'YYYY/MM/DD');
assertDateParts(parseDate('2026/1/5 09:15'), 2026, 1, 5, 'YYYY/M/D with time');

assertDateParts(parseDate('13/01/26', 'DMY'), 2026, 1, 13, 'DD/MM/26 -> 2026');
assertDateParts(parseDate('13/01/00', 'DMY'), 2000, 1, 13, 'DD/MM/00 -> 2000');
assertDateParts(parseDate('13/01/69', 'DMY'), 2069, 1, 13, 'DD/MM/69 -> 2069');
assertDateParts(parseDate('13/01/70', 'DMY'), 1970, 1, 13, 'DD/MM/70 -> 1970');
assertDateParts(parseDate('13/01/99', 'DMY'), 1999, 1, 13, 'DD/MM/99 -> 1999');

// Excel serial numbers (base date 1899-12-30, integers 20000-60000)
assertDateParts(parseDate('46035'), 2026, 1, 13, 'Excel serial 46035 -> 2026-01-13');
assertDateParts(parseDate('20000'), 1954, 10, 3, 'Excel serial lower bound 20000');
assertDateParts(parseDate('60000'), 2064, 4, 8, 'Excel serial upper bound 60000');
assertEqual(parseDate('19999'), null, 'Excel serial below 20000 rejected');
assertEqual(parseDate('60001'), null, 'Excel serial above 60000 rejected');

// 2. detectDateColumnFormat across all new formats
const dmyTimeCol = parseCSV('Date,Amount\n05/02/2026 14:30,100\n13/01/2026 2:30 PM,200');
const dmyTimeRes = detectDateColumnFormat(dmyTimeCol, 'Date');
assertEqual(dmyTimeRes.detectedOrder, 'DMY', 'Time suffix column DMY order');
assertEqual(dmyTimeRes.isAmbiguous, false, 'Time suffix column DMY unambiguous');

const mdyTwoDigitCol = parseCSV('Date,Amount\n05/02/26 09:00,100\n02/15/26 2:30 PM,200');
const mdyTwoDigitRes = detectDateColumnFormat(mdyTwoDigitCol, 'Date');
assertEqual(mdyTwoDigitRes.detectedOrder, 'MDY', '2-digit year time suffix MDY order');
assertEqual(mdyTwoDigitRes.isAmbiguous, false, '2-digit year time suffix MDY unambiguous');

const ambigTwoDigitCol = parseCSV('Date,Amount\n05/02/26 14:30,100\n03/04/26 09:00,200');
const ambigTwoDigitRes = detectDateColumnFormat(ambigTwoDigitCol, 'Date');
assertEqual(ambigTwoDigitRes.detectedOrder, 'DMY', 'Ambiguous 2-digit year defaults to DMY');
assertEqual(ambigTwoDigitRes.isAmbiguous, true, 'Ambiguous 2-digit year flagged');

const ymdSlashCol = parseCSV('Date,Amount\n2026/01/13,100\n2026/02/05,200');
const ymdSlashRes = detectDateColumnFormat(ymdSlashCol, 'Date');
assertEqual(ymdSlashRes.isAmbiguous, false, 'YYYY/MM/DD is unambiguous');

const excelCol = parseCSV('Date,Amount\n46035,100\n46036,200');
const excelRes = detectDateColumnFormat(excelCol, 'Date');
assertEqual(excelRes.isAmbiguous, false, 'Excel serial column is unambiguous');

// 3. parseAmount: decimal-comma & ambiguity flagging
const decComma1 = parseAmount('1.234,56');
assertEqual(decComma1.value, 1234.56, '1.234,56 value');
assertEqual(decComma1.ambiguous, false, '1.234,56 not ambiguous');

const decComma2 = parseAmount('€1.234.567,89');
assertEqual(decComma2.value, 1234567.89, '€1.234.567,89 value');
assertEqual(decComma2.ambiguous, false, '€1.234.567,89 not ambiguous');

const decComma3 = parseAmount('49,95');
assertEqual(decComma3.value, 49.95, '49,95 value');
assertEqual(decComma3.ambiguous, false, '49,95 not ambiguous');

const decComma4 = parseAmount('1234,5');
assertEqual(decComma4.value, 1234.5, '1234,5 value');
assertEqual(decComma4.ambiguous, false, '1234,5 not ambiguous');

const ambigAmt = parseAmount('1,234');
assertEqual(ambigAmt.value, 1234, '1,234 assumes thousands separator');
assertEqual(ambigAmt.ambiguous, true, '1,234 MUST be flagged ambiguous');

const usThousands = parseAmount('$1,234.56');
assertEqual(usThousands.value, 1234.56, '$1,234.56 value');
assertEqual(usThousands.ambiguous, false, '$1,234.56 not ambiguous');

const invalidAmt = parseAmount('N/A');
assertEqual(invalidAmt.value, null, 'N/A returns null');
assertEqual(invalidAmt.ambiguous, false, 'N/A not ambiguous');

// 4. processRecordsDetailed: unresolved "ambiguous_amount" goes to skippedRows
const ambigCsv = parseCSV(
  'Date,Amount,Customer,Category\n2026/01/13,"1,234",Alice,Pro\n2026/01/14,"49,95",Bob,Basic'
);
const ambigResult = processRecordsDetailed(ambigCsv, autoDetectColumns(ambigCsv[0]));
assertEqual(ambigResult.importedCount, 1, 'Decimal-comma row imported');
assertEqual(ambigResult.skippedCount, 1, 'Unresolved ambiguous row skipped');
assertEqual(ambigResult.ambiguousAmountCount, 1, 'ambiguousAmountCount is 1');
assertEqual(ambigResult.skippedRows[0].reason, 'ambiguous_amount', 'Skip reason is ambiguous_amount');

const skippedCsv = buildSkippedRowsCSV(ambigCsv[0], ambigResult.skippedRows);
assert(skippedCsv.includes('Ambiguous Amount'), 'Skipped CSV includes Ambiguous Amount reason');

// Disambiguated thousands-comma column resolves "1,234" safely
const usCsv = parseCSV(
  'Date,Amount,Customer,Category\n2026/01/13,"1,234",Alice,Pro\n2026/01/14,"2,500.00",Bob,Pro'
);
const usResult = processRecordsDetailed(usCsv, autoDetectColumns(usCsv[0]));
assertEqual(usResult.importedCount, 2, 'Disambiguated US thousands column imports both rows');
assertEqual(usResult.skippedCount, 0, 'No skipped rows when column proves US thousands format');
assertEqual(usResult.records[0].amount, 1234, 'Resolved 1,234 to 1234');

// 5. Currency detection in amount column
assertEqual(
  detectCurrencyFromAmountColumn(parseCSV('Date,Amount\n2026-01-01,₦30000\n2026-01-02,₦45000'), 'Amount'),
  'NGN',
  'Detect ₦ as NGN'
);
assertEqual(
  detectCurrencyFromAmountColumn(parseCSV('Date,Amount\n2026-01-01,€120.50\n2026-01-02,€99.00'), 'Amount'),
  'EUR',
  'Detect € as EUR'
);
assertEqual(
  detectCurrencyFromAmountColumn(parseCSV('Date,Amount\n2026-01-01,£450\n2026-01-02,£200'), 'Amount'),
  'GBP',
  'Detect £ as GBP'
);
assertEqual(
  detectCurrencyFromAmountColumn(parseCSV('Date,Amount\n2026-01-01,$100\n2026-01-02,$250'), 'Amount'),
  'USD',
  'Detect $ as USD'
);
assertEqual(
  detectCurrencyFromAmountColumn(parseCSV('Date,Amount\n2026-01-01,100\n2026-01-02,250'), 'Amount'),
  null,
  'Plain numeric amount returns null'
);

// 6. Forecasting rules: <6 mo hidden, 6-11 mo low confidence, >=0 clamping, R² guard
const makeMonths = (revenues: number[]): MonthlyData[] =>
  revenues.map((rev, idx) => ({
    monthKey: `2025-${String(idx + 1).padStart(2, '0')}`,
    monthName: `M${idx + 1} 2025`,
    revenue: rev,
    transactions: 10,
    refunds: 0,
  }));

const fiveMonthsFc = computeStatisticalForecast(makeMonths([1000, 1200, 1300, 1400, 1500]), 12, 1.645, '₦');
assertEqual(fiveMonthsFc.summary.isAvailable, false, '<6 months disables forecast');
assertEqual(fiveMonthsFc.dataPoints.length, 0, '<6 months returns empty points');
assertEqual(fiveMonthsFc.summary.rSquared, null, '<6 months sets rSquared to null');
assertEqual(
  fiveMonthsFc.summary.plainEnglishExplanation,
  'Forecasts need at least 6 months of history.',
  '<6 months shows required explanation'
);

const eightMonthsFc = computeStatisticalForecast(
  makeMonths([1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700]),
  6,
  1.645,
  '€'
);
assertEqual(eightMonthsFc.summary.isAvailable, true, '8 months enables forecast');
assertEqual(eightMonthsFc.summary.isLowConfidence, true, '6-11 months marks low confidence');
assert(eightMonthsFc.summary.rSquared !== null, '8 months computes R²');
assert(eightMonthsFc.summary.plainEnglishExplanation.includes('Low confidence: limited history'), 'Low confidence explanation');
assert(eightMonthsFc.summary.plainEnglishExplanation.includes('€'), 'Forecast explanation uses € symbol');

const twelveMonthsFc = computeStatisticalForecast(
  makeMonths([1000, 1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000, 2100]),
  6,
  1.645,
  '£'
);
assertEqual(twelveMonthsFc.summary.isAvailable, true, '12 months enables forecast');
assertEqual(twelveMonthsFc.summary.isLowConfidence, false, '12 months is normal confidence');

const decliningFc = computeStatisticalForecast(
  makeMonths([1000, 800, 600, 400, 200, 50]),
  12,
  1.645,
  '$'
);
assert(
  decliningFc.dataPoints.every(
    (p) =>
      (p.projectedRevenue === null || p.projectedRevenue >= 0) &&
      (p.lowerBound === null || p.lowerBound >= 0) &&
      (p.upperBound === null || p.upperBound >= 0)
  ),
  'Forecast points and bounds clamped >= 0'
);
assert(decliningFc.summary.horizonFinalProjected >= 0, 'Final projected revenue clamped >= 0');

// 7. Built-in sample datasets: zero duplicate rows, expected row counts, spread dates
const expectedCounts: Record<string, number> = {
  'SaaS Subscription Model': 240,
  'E-Commerce Retail Sales': 360,
  'Consulting & Professional Services': 72,
};

for (const sample of sampleDatasets) {
  const lines = parseCSV(sample.data);
  const mapping = autoDetectColumns(lines[0]);
  const dateOrder = detectDateColumnFormat(lines, mapping.dateCol).detectedOrder;
  const result = processRecordsDetailed(lines, mapping, dateOrder);

  assertEqual(result.duplicateCount, 0, `${sample.name} duplicateCount must be 0`);
  assertEqual(result.skippedCount, 0, `${sample.name} skippedCount must be 0`);
  assertEqual(
    result.totalRows,
    expectedCounts[sample.name],
    `${sample.name} totalRows matches expected count`
  );

  if (sample.name === 'SaaS Subscription Model') {
    const customersByMonth = new Map<string, Set<string>>();
    const distinctDays = new Set<number>();
    for (const rec of result.records) {
      const monthKey = `${rec.date.getFullYear()}-${String(rec.date.getMonth() + 1).padStart(2, '0')}`;
      if (!customersByMonth.has(monthKey)) customersByMonth.set(monthKey, new Set());
      const monthCustomers = customersByMonth.get(monthKey)!;
      assert(
        !monthCustomers.has(rec.customer),
        `SaaS customer ${rec.customer} should appear at most once in ${monthKey}`
      );
      monthCustomers.add(rec.customer);
      distinctDays.add(rec.date.getDate());
    }
    assert(distinctDays.size > 10, `SaaS dates should spread across days 1-28 (got ${distinctDays.size} distinct days)`);
  }

  if (sample.name === 'Consulting & Professional Services') {
    const distinctDays = new Set<number>();
    for (const rec of result.records) {
      distinctDays.add(rec.date.getDate());
    }
    assert(distinctDays.size > 5, `Consulting invoice dates should spread across month (got ${distinctDays.size} distinct days)`);
  }
}

// 8. Customer Concentration & Product Dominance anomaly detection rules

// 8a. SaaS sample: top1 = 4.8% (Client_70, z=4.76), top5 = 15.1%, Enterprise Plan = 80%
const saasSample = sampleDatasets.find((s) => s.name === 'SaaS Subscription Model')!;
const saasLines = parseCSV(saasSample.data);
const saasMap = autoDetectColumns(saasLines[0]);
const saasOrder = detectDateColumnFormat(saasLines, saasMap.dateCol).detectedOrder;
const saasRecs = processRecordsDetailed(saasLines, saasMap, saasOrder).records;
const saasSum = calculateSummaries(saasRecs);
const saasInsights = detectDatasetAnomalies(saasRecs, saasSum.monthlyData, saasSum.categoryData, saasSum.metrics, '$');

assert(
  !saasInsights.some((ins) => ins.id === 'client-concentration'),
  'SaaS should NOT trigger Concentration Risk warning when top1 <= 10%, top5 <= 40%, top10 <= 60%'
);
const saasDiversity = saasInsights.find((ins) => ins.id === 'client-diversity');
assert(Boolean(saasDiversity), 'SaaS should include positive client diversity insight');
assertEqual(saasDiversity?.type, 'success', 'SaaS client diversity type is success');
assert(
  Boolean(saasDiversity?.desc.includes('Revenue is well diversified: top 5 clients = 15.1%')),
  `Expected diversified wording with 15.1%, got: ${saasDiversity?.desc}`
);

const saasOutlier = saasInsights.find((ins) => ins.id === 'largest-client-outlier');
assert(Boolean(saasOutlier), 'SaaS Client_70 should surface as neutral largest account statistical outlier');
assertEqual(saasOutlier?.title, 'Largest account (statistical outlier)', 'Neutral outlier title');
assertEqual(saasOutlier?.type, 'info', 'Neutral outlier uses info type, not warning');
assert(
  Boolean(
    saasOutlier?.desc.includes('4.8% of revenue') &&
      saasOutlier?.desc.includes('not a concentration risk') &&
      saasOutlier?.desc.includes('z-score 4.76')
  ),
  `Expected clear share + z-score separation, got: ${saasOutlier?.desc}`
);

const saasProduct = saasInsights.find((ins) => ins.id === 'category-concentration');
assert(Boolean(saasProduct), 'SaaS 80% Enterprise Plan should surface Product Dominance');
assertEqual(saasProduct?.zScore, undefined, 'Product Dominance must not compute z-score on small category list');
assertEqual(saasProduct?.severity, 'High', 'SaaS 80% > 60% should have High severity');
assert(
  Boolean(saasProduct?.desc.includes('High dependence')),
  `Product Dominance >60% should state High dependence, got: ${saasProduct?.desc}`
);

// 8b. Consulting sample: top1 = 10.7%, top5 = 41.7%, top10 = 66.2% -> Moderate Concentration Risk
const consultSample = sampleDatasets.find((s) => s.name === 'Consulting & Professional Services')!;
const consultLines = parseCSV(consultSample.data);
const consultMap = autoDetectColumns(consultLines[0]);
const consultOrder = detectDateColumnFormat(consultLines, consultMap.dateCol).detectedOrder;
const consultRecs = processRecordsDetailed(consultLines, consultMap, consultOrder).records;
const consultSum = calculateSummaries(consultRecs);
const consultInsights = detectDatasetAnomalies(consultRecs, consultSum.monthlyData, consultSum.categoryData, consultSum.metrics, '$');
const consultRisk = consultInsights.find((ins) => ins.id === 'client-concentration');
assert(Boolean(consultRisk), 'Consulting exceeding thresholds must trigger Concentration Risk');
assertEqual(consultRisk?.severity, 'Moderate', 'Consulting 10.7% / 41.7% / 66.2% is Moderate severity');
assertEqual(consultRisk?.title, 'Moderate Concentration Risk', 'Consulting title shows Moderate severity');
assertEqual(consultRisk?.type, 'warning', 'Concentration Risk is warning type');

// 8c. High severity Concentration Risk (top1 > 20% threshold)
const highRiskRecords: FinancialRecord[] = [
  { id: '1', date: new Date(2026, 0, 5), amount: 3000, category: 'A', customer: 'WhaleCorp', status: 'Completed', paymentMethod: 'Wire', originalRow: {} },
  ...Array.from({ length: 14 }, (_, idx) => ({
    id: `r-${idx + 2}`,
    date: new Date(2026, 0, idx + 6),
    amount: 500,
    category: idx % 2 === 0 ? 'A' : 'B',
    customer: `Small_${idx + 1}`,
    status: 'Completed' as const,
    paymentMethod: 'Wire',
    originalRow: {},
  })),
];
const highSum = calculateSummaries(highRiskRecords);
const highInsights = detectDatasetAnomalies(highRiskRecords, highSum.monthlyData, highSum.categoryData, highSum.metrics, '$');
const highRisk = highInsights.find((ins) => ins.id === 'client-concentration');
assert(
  CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_HIGH_PCT === 20 && PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT === 60,
  'Named threshold constants exported cleanly'
);

assertEqual(highRisk?.severity, 'High', 'Top client 30% (>20%) should be High Concentration Risk');
assertEqual(highRisk?.title, 'High Concentration Risk', 'High risk title check');

// 9. AI Advisor Markdown rendering (react-markdown default settings disallow raw HTML)
const sampleAdvisorMarkdown = [
  '### Revenue Summary',
  '',
  'Net revenue is **$45,000** across **120** transactions.',
  '',
  '- **Top plan:** Enterprise ($36,000)',
  '- **Refunds:** $1,200',
  '',
  '---',
  '',
  'Raw HTML test: <span data-raw="1">inline</span> <script>window.__xss=1</script>',
].join('\n');

const renderedAdvisorHtml = renderToStaticMarkup(
  React.createElement(ReactMarkdown, null, sampleAdvisorMarkdown)
);
assert(renderedAdvisorHtml.includes('<h3>Revenue Summary</h3>'), 'Heading renders as <h3> without ###');
assert(renderedAdvisorHtml.includes('<strong>$45,000</strong>'), 'Bold renders as <strong> without **');
assert(renderedAdvisorHtml.includes('<ul>') && renderedAdvisorHtml.includes('<li>'), 'Bullet list renders as <ul><li>');
assert(renderedAdvisorHtml.includes('<hr/>') || renderedAdvisorHtml.includes('<hr>'), 'Horizontal rule renders as <hr> without ---');
assert(!renderedAdvisorHtml.includes('###'), 'No raw ### characters in rendered output');
assert(!renderedAdvisorHtml.includes('**'), 'No raw ** characters in rendered output');
assert(!renderedAdvisorHtml.includes('---'), 'No raw --- characters in rendered output');
assert(!renderedAdvisorHtml.includes('<span data-raw="1">'), 'Raw HTML <span> tag must NOT be rendered');
assert(!renderedAdvisorHtml.includes('<script>'), 'Raw <script> tag must NOT be rendered');

console.log('ALL_PARSER_TEST_SUITE_PASSED');
