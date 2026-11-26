import { jsPDF } from 'jspdf';
import { MetricSummary, MonthlyData, CategoryData, SupportedCurrency, CURRENCY_META } from '../types';
import { ForecastResult } from './forecasting';
import { AnomalyInsight } from './anomalyDetection';

export interface ReportData {
  datasetName: string;
  datasetDateRange: {
    start: string;
    end: string;
    count: number;
  };
  metrics: MetricSummary;
  monthlyData: MonthlyData[];
  categoryData: CategoryData[];
  forecastResult: ForecastResult;
  automatedInsights: AnomalyInsight[];
  currencyCode?: SupportedCurrency;
  currencySymbol?: string;
  generatedAt?: Date;
}

/**
 * Format any date object or date string into a clean, concise standard format
 * e.g., "Nov 14, 2025" instead of lengthy GMT timezone strings.
 */
function formatShortDate(val: string | Date | undefined): string {
  if (!val) return 'N/A';
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return 'N/A';
    return val.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === 'N/A' || trimmed === '') return 'N/A';
    
    // If it's already in short format (e.g., "Nov 14, 2025" or "2025-11-14")
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    return trimmed;
  }
  return String(val);
}

/**
 * Truncate a text string with ellipsis if its rendered width exceeds maxWidth
 */
function truncateToFit(doc: jsPDF, text: string, maxWidth: number): string {
  if (doc.getTextWidth(text) <= maxWidth) return text;
  let truncated = text;
  while (truncated.length > 0 && doc.getTextWidth(truncated + '...') > maxWidth) {
    truncated = truncated.slice(0, -1);
  }
  return truncated.length > 0 ? truncated + '...' : text;
}

/**
 * Sanitizes long string descriptions for PDF text wrapping,
 * replacing Greek symbols and non-WinAnsi currency glyphs (₦) with clean equivalents.
 */
function sanitizePDFString(str: string): string {
  return str.replace(/σ/g, ' sigma').replace(/₦/g, 'NGN ');
}

function getPdfCurrencyPrefix(currencyCode?: SupportedCurrency, currencySymbol?: string): string {
  if (currencyCode === 'NGN' || currencySymbol === '₦') return 'NGN ';
  if (currencySymbol && currencySymbol !== '₦') return currencySymbol;
  return CURRENCY_META[currencyCode || 'USD'].pdfPrefix;
}

export async function generateExecutivePDF(data: ReportData): Promise<void> {
  const {
    datasetName,
    datasetDateRange,
    metrics,
    categoryData,
    forecastResult,
    automatedInsights,
    currencyCode = 'USD',
    currencySymbol,
    generatedAt = new Date(),
  } = data;

  const pdfCurr = getPdfCurrencyPrefix(currencyCode, currencySymbol);
  const fmtMoney = (val: number) => `${pdfCurr}${Math.round(val).toLocaleString()}`;

  // Initialize jsPDF (Standard A4 portrait: 210mm x 297mm)
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 182mm

  // Professional executive palette
  const primaryNavy = [0, 31, 63]; // #001F3F
  const secondaryNavy = [15, 23, 42]; // #0f172a
  const indigoColor = [79, 70, 229]; // #4f46e5
  const emeraldColor = [5, 150, 105]; // #059669
  const roseColor = [225, 29, 72]; // #e11d48
  const mutedGray = [100, 116, 139]; // #64748b
  const lightBg = [248, 250, 252]; // #f8fafc
  const cardBorder = [226, 232, 240]; // #e2e8f0

  let currentY = margin;

  // -------------------------------------------------------------
  // 1. TOP EXECUTIVE HEADER
  // -------------------------------------------------------------
  doc.setFillColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.rect(margin, currentY, contentWidth, 23, 'F');

  // Decorative accent line
  doc.setFillColor(indigoColor[0], indigoColor[1], indigoColor[2]);
  doc.rect(margin, currentY + 22, contentWidth, 1, 'F');

  // Header Title & Subtitle
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('REVENUE INTELLIGENCE SUITE', margin + 6, currentY + 8.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text('Executive Financial Audit & Econometric Forecast Report', margin + 6, currentY + 15.5);

  // Top-right audit pill
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pageWidth - margin - 32, currentY + 5.5, 26, 6, 1.5, 1.5, 'F');
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryNavy[0], primaryNavy[1], primaryNavy[2]);
  doc.text('OFFICIAL AUDIT', pageWidth - margin - 30, currentY + 9.7);

  currentY += 27;

  // -------------------------------------------------------------
  // 2. METADATA SUMMARY BAR (Dataset, Date Range, Timestamp)
  // Cleanly formatted, no overflow, auto-fitted text
  // -------------------------------------------------------------
  doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
  doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
  doc.roundedRect(margin, currentY, contentWidth, 14, 2, 2, 'FD');

  const metaColWidth = contentWidth / 3; // ~60.67mm per col
  const colInnerWidth = metaColWidth - 8; // ~52.67mm available width

  // Meta 1: Dataset & Records
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
  doc.text('DATASET AUDITED', margin + 4, currentY + 4.5);
  
  doc.setFontSize(7.5);
  doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
  const rawDatasetText = `${datasetName} (${datasetDateRange.count} records)`;
  const safeDatasetText = truncateToFit(doc, rawDatasetText, colInnerWidth);
  doc.text(safeDatasetText, margin + 4, currentY + 10);

  // Meta 2: Data Timeline (concise, cleanly formatted dates e.g. "Aug 15, 2025 – Jul 15, 2026")
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
  doc.text('DATA TIME HORIZON', margin + metaColWidth + 4, currentY + 4.5);
  
  doc.setFontSize(7.5);
  doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
  const formattedStart = formatShortDate(datasetDateRange.start);
  const formattedEnd = formatShortDate(datasetDateRange.end);
  const dateRangeStr = (formattedStart !== 'N/A' && formattedEnd !== 'N/A')
    ? `${formattedStart} – ${formattedEnd}`
    : 'Full Historical Range';
  const safeDateRangeStr = truncateToFit(doc, dateRangeStr, colInnerWidth);
  doc.text(safeDateRangeStr, margin + metaColWidth + 4, currentY + 10);

  // Meta 3: Report Timestamp
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
  doc.text('GENERATION TIMESTAMP', margin + metaColWidth * 2 + 4, currentY + 4.5);
  
  doc.setFontSize(7.5);
  doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
  const timestampStr = generatedAt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  const safeTimestampStr = truncateToFit(doc, timestampStr, colInnerWidth);
  doc.text(safeTimestampStr, margin + metaColWidth * 2 + 4, currentY + 10);

  currentY += 18;

  // -------------------------------------------------------------
  // 3. EXECUTIVE KPIS (4 Clean Cards)
  // -------------------------------------------------------------
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
  doc.text('EXECUTIVE FINANCIAL SUMMARY', margin, currentY);
  currentY += 3.5;

  const cardWidth = (contentWidth - 9) / 4;
  const cardHeight = 21;

  const kpis = [
    {
      title: 'TOTAL REVENUE',
      value: fmtMoney(metrics.totalRevenue),
      sub: `MoM Growth: ${metrics.momGrowth >= 0 ? '+' : ''}${metrics.momGrowth}%`,
      subColor: metrics.momGrowth >= 0 ? emeraldColor : roseColor,
    },
    {
      title: 'BASELINE MRR',
      value: fmtMoney(metrics.mrrEstimate),
      sub: 'Trailing 3-month run-rate',
      subColor: mutedGray,
    },
    {
      title: 'ACTIVE CLIENTS',
      value: metrics.activeCustomers.toLocaleString(),
      sub: `Avg Order: ${fmtMoney(metrics.averageOrderValue)}`,
      subColor: indigoColor,
    },
    {
      title: 'REVENUE LEAKAGE',
      value: fmtMoney(metrics.totalRefunds),
      sub: `Refund rate: ${metrics.refundRate}%`,
      subColor: metrics.refundRate > 5 ? roseColor : mutedGray,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cardX = margin + idx * (cardWidth + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
    doc.roundedRect(cardX, currentY, cardWidth, cardHeight, 2, 2, 'FD');

    // Title
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
    doc.text(kpi.title, cardX + 3.5, currentY + 5);

    // Value
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
    const safeValue = truncateToFit(doc, kpi.value, cardWidth - 7);
    doc.text(safeValue, cardX + 3.5, currentY + 11.5);

    // Subtitle
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(kpi.subColor[0], kpi.subColor[1], kpi.subColor[2]);
    const safeSub = truncateToFit(doc, kpi.sub, cardWidth - 7);
    doc.text(safeSub, cardX + 3.5, currentY + 17);
  });

  currentY += cardHeight + 7;

  // -------------------------------------------------------------
  // 4. TWO-COLUMN SECTION: REVENUE STREAMS & ECONOMETRIC FORECAST
  // -------------------------------------------------------------
  const colW = (contentWidth - 6) / 2;

  // LEFT COLUMN: Revenue by Product Stream Table
  const leftX = margin;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
  doc.text('REVENUE BY PRODUCT / STREAM', leftX, currentY);

  // Table container
  const tableY = currentY + 3;
  const tableH = 46;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
  doc.roundedRect(leftX, tableY, colW, tableH, 2, 2, 'FD');

  // Table Header
  doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
  doc.roundedRect(leftX, tableY, colW, 6.5, 2, 2, 'F');
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
  doc.text('CATEGORY / STREAM', leftX + 3.5, tableY + 4.5);
  doc.text('REVENUE', leftX + colW - 44, tableY + 4.5);
  doc.text('ORDERS', leftX + colW - 24, tableY + 4.5);
  doc.text('SHARE', leftX + colW - 10, tableY + 4.5);

  let rowY = tableY + 11.5;
  const displayCats = categoryData.slice(0, 5);
  displayCats.forEach((cat) => {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
    const maxCatW = colW - 48;
    const catName = truncateToFit(doc, cat.category, maxCatW);
    doc.text(catName, leftX + 3.5, rowY);

    doc.setFont('helvetica', 'normal');
    doc.text(fmtMoney(cat.revenue), leftX + colW - 44, rowY);
    doc.text(`${cat.count || cat.transactions || 0}`, leftX + colW - 24, rowY);
    
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(indigoColor[0], indigoColor[1], indigoColor[2]);
    doc.text(`${cat.percentage}%`, leftX + colW - 10, rowY);

    // Divider line
    doc.setDrawColor(241, 245, 249);
    doc.line(leftX + 2, rowY + 2, leftX + colW - 2, rowY + 2);

    rowY += 6.8;
  });

  // RIGHT COLUMN: 12-Month Econometric Forecast
  const rightX = margin + colW + 6;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
  doc.text('ECONOMETRIC FORECAST HORIZON', rightX, currentY);

  const forecastBoxY = currentY + 3;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
  doc.roundedRect(rightX, forecastBoxY, colW, tableH, 2, 2, 'FD');

  if (forecastResult.summary && forecastResult.summary.isAvailable) {
    const s = forecastResult.summary;

    // Projected Final Run Rate highlight container
    doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
    doc.roundedRect(rightX + 3, forecastBoxY + 3, colW - 6, 13.5, 1.5, 1.5, 'F');

    // Metric Label
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
    doc.text(`PROJECTED ${s.horizonMonths}-MONTH RUN-RATE`, rightX + 5, forecastBoxY + 7);

    // Projected Value
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(indigoColor[0], indigoColor[1], indigoColor[2]);
    doc.text(fmtMoney(s.horizonFinalProjected), rightX + 5, forecastBoxY + 13.5);

    // Model Name / Confidence & Variance Fit (Right aligned inside highlight card)
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(indigoColor[0], indigoColor[1], indigoColor[2]);
    const modelLabel = s.isLowConfidence ? 'Low confidence: limited history' : s.modelType;
    const safeModelType = truncateToFit(doc, modelLabel, 44);
    doc.text(safeModelType, rightX + colW - 5, forecastBoxY + 7, { align: 'right' });

    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
    const fitLabel =
      s.rSquared !== null && s.sampleCount >= 6
        ? `R2: ${(s.rSquared * 100).toFixed(0)}% (+/-${fmtMoney(s.rmse)} RMSE)`
        : `+/-${fmtMoney(s.rmse)} RMSE`;
    doc.text(fitLabel, rightX + colW - 5, forecastBoxY + 13.5, { align: 'right' });

    // Confidence Interval details
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
    doc.text('Confidence Bounds:', rightX + 4.5, forecastBoxY + 21);
    doc.setFont('helvetica', 'normal');
    doc.text(`${fmtMoney(s.horizonFinalLower)} – ${fmtMoney(s.horizonFinalUpper)}`, rightX + 37, forecastBoxY + 21);

    doc.setFont('helvetica', 'bold');
    doc.text('Historical Growth Rate:', rightX + 4.5, forecastBoxY + 26.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(s.monthlyGrowthDelta >= 0 ? emeraldColor[0] : roseColor[0], s.monthlyGrowthDelta >= 0 ? emeraldColor[1] : roseColor[1], s.monthlyGrowthDelta >= 0 ? emeraldColor[2] : roseColor[2]);
    doc.text(`${s.monthlyGrowthDelta >= 0 ? '+' : '-'}${fmtMoney(Math.abs(s.monthlyGrowthDelta))} / month`, rightX + 37, forecastBoxY + 26.5);

    // Plain English Forecast Basis with clean multi-line wrapping
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
    const cleanBasis = sanitizePDFString(s.plainEnglishExplanation);
    const expLines = doc.splitTextToSize(cleanBasis, colW - 9);
    doc.text(expLines.slice(0, 3), rightX + 4.5, forecastBoxY + 32);
  } else {
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
    doc.text('Forecast Unavailable', rightX + 5, forecastBoxY + 14);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
    const msg = forecastResult.summary?.plainEnglishExplanation || 'Forecasts need at least 6 months of history.';
    const lines = doc.splitTextToSize(sanitizePDFString(msg), colW - 10);
    doc.text(lines, rightX + 5, forecastBoxY + 21);
  }

  currentY += tableH + 8;

  // -------------------------------------------------------------
  // 5. STATISTICAL ANOMALIES & AUDITOR FINDINGS (Top 3 Ranked)
  // Generously spaced with clean line-height and padding
  // -------------------------------------------------------------
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
  doc.text('KEY AUDITOR FINDINGS & STATISTICAL ANOMALIES', margin, currentY);
  currentY += 4;

  const topInsights = automatedInsights.slice(0, 3);
  if (topInsights.length > 0) {
    const insightBoxHeight = 18.5; // Generous height for title + 2-line description
    const insightGap = 3.5; // Balanced gap between cards

    topInsights.forEach((ins, idx) => {
      const bY = currentY + idx * (insightBoxHeight + insightGap);

      // Card background & border
      doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
      doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
      doc.roundedRect(margin, bY, contentWidth, insightBoxHeight, 2, 2, 'FD');

      // Rank Pill Badge
      doc.setFillColor(indigoColor[0], indigoColor[1], indigoColor[2]);
      doc.roundedRect(margin + 3.5, bY + 3, 14, 4.5, 1, 1, 'F');
      doc.setFontSize(6);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(255, 255, 255);
      doc.text(`RANK #${idx + 1}`, margin + 4.6, bY + 6.2);

      // Title & Z-Score (render Greek sigma without character corruption)
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(secondaryNavy[0], secondaryNavy[1], secondaryNavy[2]);
      
      const zStr = ins.zScore !== undefined ? `(z-score ${ins.zScore.toFixed(2)})` : '';
      const availableTitleW = contentWidth - 45 - (zStr ? 26 : 0);
      const safeTitle = truncateToFit(doc, sanitizePDFString(ins.title), availableTitleW);
      const titleWidth = doc.getTextWidth(safeTitle);
      doc.text(safeTitle, margin + 20.5, bY + 6.3);

      if (ins.zScore !== undefined) {
        doc.setFontSize(6.8);
        doc.setTextColor(indigoColor[0], indigoColor[1], indigoColor[2]);
        doc.text(zStr, margin + 22.5 + titleWidth, bY + 6.3);
      }

      // Description with proper line height and bottom margin
      doc.setFontSize(6.8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
      const cleanDesc = sanitizePDFString(ins.desc);
      const descLines = doc.splitTextToSize(cleanDesc, contentWidth - 10);
      
      // Render lines with 3.6mm line height
      if (descLines.length > 0) {
        doc.text(descLines[0], margin + 4, bY + 11.2);
      }
      if (descLines.length > 1) {
        doc.text(descLines[1], margin + 4, bY + 15.0);
      }
    });

    currentY += topInsights.length * (insightBoxHeight + insightGap) + 2;
  } else {
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
    doc.text('No critical statistical deviations detected across historical distributions.', margin, currentY + 5);
    currentY += 12;
  }

  // -------------------------------------------------------------
  // 6. BOTTOM EXECUTIVE SIGN-OFF & FOOTER
  // -------------------------------------------------------------
  const footerY = pageHeight - 11;
  doc.setDrawColor(cardBorder[0], cardBorder[1], cardBorder[2]);
  doc.line(margin, footerY - 4, pageWidth - margin, footerY - 4);

  doc.setFontSize(6.8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(mutedGray[0], mutedGray[1], mutedGray[2]);
  doc.text('REVENUE INTELLIGENCE SUITE · CONFIDENTIAL EXECUTIVE AUDIT REPORT', margin, footerY);

  doc.setFont('helvetica', 'normal');
  const pageLabel = `Exported: ${timestampStr} · Page 1 of 1`;
  doc.text(
    pageLabel,
    pageWidth - margin - doc.getTextWidth(pageLabel),
    footerY
  );

  // Clean filename with timestamp
  const safeName = datasetName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Revenue_Audit_Report_${safeName}_${generatedAt.toISOString().slice(0, 10)}.pdf`;

  // Trigger browser download
  doc.save(filename);
}
