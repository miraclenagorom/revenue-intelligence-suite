import { FinancialRecord, MonthlyData, CategoryData, MetricSummary, SupportedCurrency } from '../types';

/**
 * Robust CSV cell parser that handles double quotes, escaped quotes (""), and commas inside cells
 */
export function parseCSV(text: string): string[][] {
  const lines: string[][] = [];
  const rows = text.split(/\r?\n/);

  for (const row of rows) {
    if (!row.trim()) continue;

    const cells: string[] = [];
    let insideQuote = false;
    let currentCell = '';

    for (let i = 0; i < row.length; i++) {
      const char = row[i];
      if (char === '"') {
        if (insideQuote && row[i + 1] === '"') {
          currentCell += '"';
          i++;
        } else {
          insideQuote = !insideQuote;
        }
      } else if (char === ',' && !insideQuote) {
        cells.push(currentCell.trim().replace(/^"|"$/g, ''));
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
    cells.push(currentCell.trim().replace(/^"|"$/g, ''));
    lines.push(cells);
  }
  return lines;
}

export interface ColumnMapping {
  dateCol: string;
  amountCol: string;
  categoryCol: string;
  customerCol: string;
  statusCol: string;
  paymentMethodCol: string;
}

export type DateOrder = 'DMY' | 'MDY';

export interface DateColumnAnalysis {
  detectedOrder: DateOrder;
  isAmbiguous: boolean;
  hasSlashOrDashDates: boolean;
}

export type SkipReason =
  | 'invalid_date'
  | 'invalid_amount'
  | 'ambiguous_amount'
  | 'invalid_date_and_amount';

export interface SkippedRow {
  rowNumber: number;
  reason: SkipReason;
  rawRow: string[];
}

export interface ParsedAmount {
  value: number | null;
  ambiguous: boolean;
  format: 'standard' | 'decimal_comma' | 'thousands_comma' | 'ambiguous' | 'invalid';
}

export interface ProcessRecordsResult {
  records: FinancialRecord[];
  uniqueRecords: FinancialRecord[];
  totalRows: number;
  importedCount: number;
  skippedCount: number;
  invalidDateCount: number;
  invalidAmountCount: number;
  ambiguousAmountCount: number;
  skippedRows: SkippedRow[];
  duplicateCount: number;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function buildValidDate(year: number, month1Based: number, day: number): Date | null {
  if (!Number.isInteger(year) || !Number.isInteger(month1Based) || !Number.isInteger(day)) {
    return null;
  }
  if (year < 1000 || year > 9999) return null;
  if (month1Based < 1 || month1Based > 12) return null;
  if (day < 1 || day > 31) return null;

  const d = new Date(year, month1Based - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month1Based - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

function expandTwoDigitYear(yy: number): number {
  return yy <= 69 ? 2000 + yy : 1900 + yy;
}

function parseYearToken(yearStr: string): number | null {
  const num = parseInt(yearStr, 10);
  if (!Number.isInteger(num)) return null;
  if (yearStr.length === 4) return num;
  if (yearStr.length === 2) return expandTwoDigitYear(num);
  return null;
}

/**
 * Strip and validate an optional time suffix (e.g. " 14:30", " 2:30 PM", "T14:30:00Z").
 * Returns null if a time-like suffix is present but invalid.
 */
function stripOptionalTimeSuffix(s: string): string | null {
  const isoTimeMatch = s.match(
    /^(.+?)T(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i
  );
  if (isoTimeMatch) {
    const hh = parseInt(isoTimeMatch[2], 10);
    const mm = parseInt(isoTimeMatch[3], 10);
    const ss = isoTimeMatch[4] !== undefined ? parseInt(isoTimeMatch[4], 10) : 0;
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
    return isoTimeMatch[1].trim();
  }

  const spaceTimeMatch = s.match(
    /^(.+?)\s+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:\s*(AM|PM))?$/i
  );
  if (spaceTimeMatch) {
    const hh = parseInt(spaceTimeMatch[2], 10);
    const mm = parseInt(spaceTimeMatch[3], 10);
    const ss = spaceTimeMatch[4] !== undefined ? parseInt(spaceTimeMatch[4], 10) : 0;
    const ampm = spaceTimeMatch[5];
    if (mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
    if (ampm) {
      if (hh < 1 || hh > 12) return null;
    } else if (hh < 0 || hh > 23) {
      return null;
    }
    return spaceTimeMatch[1].trim();
  }

  return s;
}

/**
 * Deterministic date parser without calling `new Date(string)`.
 * Handles:
 * - YYYY-MM-DD and YYYY/MM/DD (with optional time suffix)
 * - DD/MM/YYYY, MM/DD/YYYY, DD/MM/YY, MM/DD/YY (with optional time suffix)
 * - DD-MM-YYYY, MM-DD-YYYY, DD-MM-YY, MM-DD-YY (with optional time suffix)
 * - "13 Jan 2026" / "13 January 2026" / "Jan 13, 2026" (with optional time suffix)
 * - Excel serial numbers (integers 20000-60000, base date 1899-12-30)
 */
export function parseDate(raw: string, preferredOrder: DateOrder = 'DMY'): Date | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 0. Excel serial number (integers 20000-60000, base date 1899-12-30)
  if (/^\d{5}$/.test(trimmed)) {
    const serial = parseInt(trimmed, 10);
    if (serial >= 20000 && serial <= 60000) {
      const utc = new Date(Date.UTC(1899, 11, 30 + serial));
      return buildValidDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
    }
    return null;
  }

  const s = stripOptionalTimeSuffix(trimmed);
  if (!s) return null;

  // 1. YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    return buildValidDate(year, month, day);
  }

  // 2. DD/MM/YYYY, MM/DD/YYYY, DD/MM/YY, MM/DD/YY
  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (slashMatch) {
    const p1 = parseInt(slashMatch[1], 10);
    const p2 = parseInt(slashMatch[2], 10);
    const year = parseYearToken(slashMatch[3]);
    if (year === null) return null;
    const day = preferredOrder === 'DMY' ? p1 : p2;
    const month = preferredOrder === 'DMY' ? p2 : p1;
    return buildValidDate(year, month, day);
  }

  // 3. DD-MM-YYYY, MM-DD-YYYY, DD-MM-YY, MM-DD-YY
  const dashMatch = s.match(/^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/);
  if (dashMatch) {
    const p1 = parseInt(dashMatch[1], 10);
    const p2 = parseInt(dashMatch[2], 10);
    const year = parseYearToken(dashMatch[3]);
    if (year === null) return null;
    const day = preferredOrder === 'DMY' ? p1 : p2;
    const month = preferredOrder === 'DMY' ? p2 : p1;
    return buildValidDate(year, month, day);
  }

  // 4. "13 Jan 2026", "13 January 2026", "13-Jan-2026", "13 Jan, 2026"
  const dayMonthNameMatch = s.match(/^(\d{1,2})[\s-]+([A-Za-z]+),?[\s-]+(\d{2}|\d{4})$/);
  if (dayMonthNameMatch) {
    const day = parseInt(dayMonthNameMatch[1], 10);
    const month = MONTH_MAP[dayMonthNameMatch[2].toLowerCase()];
    const year = parseYearToken(dayMonthNameMatch[3]);
    if (!month || year === null) return null;
    return buildValidDate(year, month, day);
  }

  // 5. "Jan 13, 2026" or "Jan 13 2026"
  const monthNameDayMatch = s.match(/^([A-Za-z]+)[\s-]+(\d{1,2}),?[\s-]+(\d{2}|\d{4})$/);
  if (monthNameDayMatch) {
    const month = MONTH_MAP[monthNameDayMatch[1].toLowerCase()];
    const day = parseInt(monthNameDayMatch[2], 10);
    const year = parseYearToken(monthNameDayMatch[3]);
    if (!month || year === null) return null;
    return buildValidDate(year, month, day);
  }

  return null;
}

/**
 * Scan the entire date column to disambiguate DD/MM vs MM/DD formats.
 * Recognizes time suffixes, YYYY/MM/DD, DD/MM/YY, and Excel serial numbers.
 * - Any first part > 12 => DMY (DD/MM)
 * - Any second part > 12 => MDY (MM/DD)
 * - Still ambiguous => defaults to DMY and marks isAmbiguous = true
 */
export function detectDateColumnFormat(
  lines: string[][],
  dateCol: string
): DateColumnAnalysis {
  if (!dateCol || lines.length < 2) {
    return { detectedOrder: 'DMY', isAmbiguous: false, hasSlashOrDashDates: false };
  }

  const headers = lines[0];
  const dateIdx = headers.indexOf(dateCol);
  if (dateIdx === -1) {
    return { detectedOrder: 'DMY', isAmbiguous: false, hasSlashOrDashDates: false };
  }

  let hasSlashOrDashDates = false;
  let firstGt12Count = 0;
  let secondGt12Count = 0;

  for (let i = 1; i < lines.length; i++) {
    const raw = (lines[i][dateIdx] || '').trim();
    if (!raw) continue;

    // Skip unambiguous Excel serial numbers
    if (/^\d{5}$/.test(raw)) continue;

    const datePart = stripOptionalTimeSuffix(raw);
    if (!datePart) continue;

    // Skip unambiguous YYYY-MM-DD / YYYY/MM/DD
    if (/^\d{4}[\/-]\d{1,2}[\/-]\d{1,2}$/.test(datePart)) continue;

    const m = datePart.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2}|\d{4})$/);
    if (!m) continue;

    hasSlashOrDashDates = true;
    const p1 = parseInt(m[1], 10);
    const p2 = parseInt(m[2], 10);

    if (p1 > 12 && p2 >= 1 && p2 <= 12) {
      firstGt12Count++;
    } else if (p2 > 12 && p1 >= 1 && p1 <= 12) {
      secondGt12Count++;
    }
  }

  if (!hasSlashOrDashDates) {
    return { detectedOrder: 'DMY', isAmbiguous: false, hasSlashOrDashDates: false };
  }

  if (firstGt12Count > 0 && secondGt12Count === 0) {
    return { detectedOrder: 'DMY', isAmbiguous: false, hasSlashOrDashDates: true };
  }

  if (secondGt12Count > 0 && firstGt12Count === 0) {
    return { detectedOrder: 'MDY', isAmbiguous: false, hasSlashOrDashDates: true };
  }

  return {
    detectedOrder: firstGt12Count >= secondGt12Count ? 'DMY' : 'MDY',
    isAmbiguous: true,
    hasSlashOrDashDates: true,
  };
}

/**
 * Strictly parse monetary amounts with decimal-comma and ambiguity detection.
 * - Matches `^\d{1,3}(\.\d{3})*,\d{1,2}$` or `^\d+,\d{1,2}$` => comma is decimal separator (unambiguous).
 * - Ambiguous values like "1,234" => assumes thousands separator (1234) and sets `ambiguous: true`.
 * - Never returns a number from an ambiguous parse without flagging `ambiguous: true`.
 */
export function parseAmount(raw: string): ParsedAmount {
  if (typeof raw !== 'string') {
    return { value: null, ambiguous: false, format: 'invalid' };
  }

  let s = raw.trim();
  if (!s) {
    return { value: null, ambiguous: false, format: 'invalid' };
  }

  let isNegative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    isNegative = true;
    s = s.slice(1, -1).trim();
  }

  let cleaned = s
    .replace(/(?:USD|NGN|EUR|GBP|CAD|AUD)/gi, '')
    .replace(/[$€£¥₦\s]/g, '');

  if (cleaned.startsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  if (!cleaned) {
    return { value: null, ambiguous: false, format: 'invalid' };
  }

  const applySign = (num: number) => (isNegative ? -Math.abs(num) : num);

  // 1. Decimal-comma format: "1.234,56", "12,50", "1234,5"
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(cleaned) || /^\d+,\d{1,2}$/.test(cleaned)) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      return { value: null, ambiguous: false, format: 'invalid' };
    }
    return { value: applySign(parsed), ambiguous: false, format: 'decimal_comma' };
  }

  // 2. Unambiguous US/UK thousands separator: "1,234.56" or "1,234,567" or "1,234,567.89"
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(cleaned) || /^\d{1,3}(,\d{3}){2,}$/.test(cleaned)) {
    const parsed = Number(cleaned.replace(/,/g, ''));
    if (!Number.isFinite(parsed)) {
      return { value: null, ambiguous: false, format: 'invalid' };
    }
    return { value: applySign(parsed), ambiguous: false, format: 'thousands_comma' };
  }

  // 3. Ambiguous single comma with 3 trailing digits like "1,234" or "12,345"
  if (/^\d{1,3},\d{3}$/.test(cleaned)) {
    const parsed = Number(cleaned.replace(',', ''));
    if (!Number.isFinite(parsed)) {
      return { value: null, ambiguous: true, format: 'ambiguous' };
    }
    return { value: applySign(parsed), ambiguous: true, format: 'ambiguous' };
  }

  // 4. Other ambiguous comma-containing numeric shapes (e.g. "1234,567") where we can't decide
  if (/^\d+,\d{3,}$/.test(cleaned)) {
    return { value: null, ambiguous: true, format: 'ambiguous' };
  }

  // 5. Plain integer or dot-decimal number (no commas)
  if (/^(?:\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      return { value: null, ambiguous: false, format: 'invalid' };
    }
    return { value: applySign(parsed), ambiguous: false, format: 'standard' };
  }

  return { value: null, ambiguous: false, format: 'invalid' };
}

/**
 * Detect currency symbol/code present in the mapped amount column (₦, $, £, €).
 * Returns null if no supported currency marker is detected.
 */
export function detectCurrencyFromAmountColumn(
  lines: string[][],
  amountCol: string
): SupportedCurrency | null {
  if (!amountCol || lines.length < 2) return null;

  const headers = lines[0];
  const amountIdx = headers.indexOf(amountCol);
  if (amountIdx === -1) return null;

  const counts: Record<SupportedCurrency, number> = {
    USD: 0,
    NGN: 0,
    EUR: 0,
    GBP: 0,
  };

  for (let i = 1; i < lines.length; i++) {
    const raw = (lines[i][amountIdx] || '').trim();
    if (!raw) continue;

    if (raw.includes('₦') || /\bNGN\b/i.test(raw)) {
      counts.NGN++;
    } else if (raw.includes('€') || /\bEUR\b/i.test(raw)) {
      counts.EUR++;
    } else if (raw.includes('£') || /\bGBP\b/i.test(raw)) {
      counts.GBP++;
    } else if (
      (/\bUSD\b/i.test(raw) || raw.includes('$')) &&
      !/\b(?:CAD|AUD|NZD|SGD|HKD)\b/i.test(raw)
    ) {
      counts.USD++;
    }
  }

  let best: SupportedCurrency | null = null;
  let maxCount = 0;
  (['NGN', 'EUR', 'GBP', 'USD'] as SupportedCurrency[]).forEach((code) => {
    if (counts[code] > maxCount) {
      maxCount = counts[code];
      best = code;
    }
  });

  return maxCount > 0 ? best : null;
}

/**
 * Intelligent Column Detection without positional fallbacks.
 * Any unrecognized field stays '' (unmapped).
 * Strict ID matching ensures "Transaction ID", "Order ID", etc. do not map to Customer.
 */
export function autoDetectColumns(headers: string[]): ColumnMapping {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);

  let dateCol = '';
  let amountCol = '';
  let categoryCol = '';
  let customerCol = '';
  let statusCol = '';
  let paymentMethodCol = '';

  headers.forEach((h) => {
    const nh = norm(h);
    const tokens = tokenize(h);
    const hasToken = (...words: string[]) => words.some((w) => tokens.includes(w));

    if (
      !dateCol &&
      (hasToken('date', 'issued', 'timestamp', 'day', 'month') ||
        nh === 'created' ||
        nh === 'createdat' ||
        nh === 'paidat' ||
        nh === 'orderdate' ||
        nh === 'transactiondate' ||
        nh === 'invoicedate' ||
        (hasToken('time') && !hasToken('lifetime', 'runtime')))
    ) {
      dateCol = h;
    } else if (
      !amountCol &&
      hasToken(
        'amount',
        'revenue',
        'total',
        'price',
        'billing',
        'sales',
        'subtotal',
        'gross',
        'value',
        'charge',
        'fee',
        'income'
      ) &&
      !hasToken('count', 'qty', 'quantity', 'id', 'rate', 'percent', 'percentage')
    ) {
      amountCol = h;
    } else if (
      !statusCol &&
      (hasToken('status') || nh === 'state' || nh === 'paymentstate' || nh === 'orderstate')
    ) {
      statusCol = h;
    } else if (
      !customerCol &&
      (hasToken('customer', 'client', 'buyer', 'subscriber', 'member', 'user', 'email') ||
        nh === 'account' ||
        nh === 'accountname' ||
        nh === 'accountid')
    ) {
      customerCol = h;
    } else if (
      !categoryCol &&
      (hasToken(
        'category',
        'product',
        'segment',
        'plan',
        'tier',
        'service',
        'department',
        'sku',
        'stream'
      ) ||
        nh === 'type' ||
        nh === 'item' ||
        nh === 'lineitem')
    ) {
      categoryCol = h;
    } else if (
      !paymentMethodCol &&
      (hasToken('method', 'gateway', 'channel', 'source', 'platform', 'provider') ||
        nh === 'payment' ||
        nh === 'paymenttype' ||
        nh === 'cardtype')
    ) {
      paymentMethodCol = h;
    }
  });

  return { dateCol, amountCol, categoryCol, customerCol, statusCol, paymentMethodCol };
}

function getDuplicateKey(r: FinancialRecord): string {
  const y = r.date.getFullYear();
  const m = String(r.date.getMonth() + 1).padStart(2, '0');
  const d = String(r.date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}||${r.amount}||${r.customer.trim()}||${r.category.trim()}`;
}

/**
 * Transform raw CSV rows into validated FinancialRecord structures with skip and duplicate tracking.
 */
export function processRecordsDetailed(
  lines: string[][],
  mapping: ColumnMapping,
  dateOrder: DateOrder = 'DMY'
): ProcessRecordsResult {
  if (lines.length < 2) {
    return {
      records: [],
      uniqueRecords: [],
      totalRows: 0,
      importedCount: 0,
      skippedCount: 0,
      invalidDateCount: 0,
      invalidAmountCount: 0,
      ambiguousAmountCount: 0,
      skippedRows: [],
      duplicateCount: 0,
    };
  }

  const headers = lines[0];
  const dataRows = lines.slice(1);

  const dateIdx = mapping.dateCol ? headers.indexOf(mapping.dateCol) : -1;
  const amountIdx = mapping.amountCol ? headers.indexOf(mapping.amountCol) : -1;
  const categoryIdx = mapping.categoryCol ? headers.indexOf(mapping.categoryCol) : -1;
  const customerIdx = mapping.customerCol ? headers.indexOf(mapping.customerCol) : -1;
  const statusIdx = mapping.statusCol ? headers.indexOf(mapping.statusCol) : -1;
  const methodIdx = mapping.paymentMethodCol ? headers.indexOf(mapping.paymentMethodCol) : -1;

  // Column-wide scan to see if ambiguous amounts (e.g. "1,234") are resolved by other rows
  let hasExplicitDecimalComma = false;
  let hasExplicitThousandsComma = false;
  if (amountIdx !== -1) {
    for (const row of dataRows) {
      const parsed = parseAmount(row[amountIdx] ?? '');
      if (parsed.format === 'decimal_comma') hasExplicitDecimalComma = true;
      else if (parsed.format === 'thousands_comma') hasExplicitThousandsComma = true;
    }
  }
  const canResolveAmbiguousAsThousands =
    hasExplicitThousandsComma && !hasExplicitDecimalComma;

  const records: FinancialRecord[] = [];
  const skippedRows: SkippedRow[] = [];
  let invalidDateCount = 0;
  let invalidAmountCount = 0;
  let ambiguousAmountCount = 0;

  dataRows.forEach((row, idx) => {
    const rawDate = dateIdx !== -1 ? (row[dateIdx] ?? '') : '';
    const rawAmount = amountIdx !== -1 ? (row[amountIdx] ?? '') : '';

    const dateVal = dateIdx !== -1 ? parseDate(rawDate, dateOrder) : null;
    const amountRes: ParsedAmount =
      amountIdx !== -1
        ? parseAmount(rawAmount)
        : { value: null, ambiguous: false, format: 'invalid' };

    const isUnresolvedAmbiguousAmount =
      amountRes.ambiguous &&
      (!canResolveAmbiguousAsThousands || amountRes.value === null);

    const hasInvalidAmount = !amountRes.ambiguous && amountRes.value === null;

    if (dateVal === null || hasInvalidAmount || isUnresolvedAmbiguousAmount) {
      if (dateVal === null) invalidDateCount++;
      if (hasInvalidAmount) invalidAmountCount++;
      if (isUnresolvedAmbiguousAmount) ambiguousAmountCount++;

      let reason: SkipReason;
      if (dateVal === null && (hasInvalidAmount || isUnresolvedAmbiguousAmount)) {
        reason = 'invalid_date_and_amount';
      } else if (dateVal === null) {
        reason = 'invalid_date';
      } else if (isUnresolvedAmbiguousAmount) {
        reason = 'ambiguous_amount';
      } else {
        reason = 'invalid_amount';
      }

      skippedRows.push({
        rowNumber: idx + 2,
        reason,
        rawRow: row,
      });
      return;
    }

    const amountVal = amountRes.value as number;

    let statusVal: 'Completed' | 'Refunded' | 'Pending' | 'Cancelled' = 'Completed';
    if (statusIdx !== -1 && row[statusIdx]) {
      const rawStatus = row[statusIdx].toLowerCase();
      if (rawStatus.includes('refund') || rawStatus.includes('return')) {
        statusVal = 'Refunded';
      } else if (
        rawStatus.includes('cancel') ||
        rawStatus.includes('fail') ||
        rawStatus.includes('void')
      ) {
        statusVal = 'Cancelled';
      } else if (rawStatus.includes('pend') || rawStatus.includes('process')) {
        statusVal = 'Pending';
      }
    }

    const originalRow: Record<string, string> = {};
    headers.forEach((h, i) => {
      originalRow[h] = row[i] || '';
    });

    records.push({
      id: `${dateVal.getTime()}-${amountVal}-${idx}`,
      date: dateVal,
      amount: amountVal,
      category: categoryIdx !== -1 ? row[categoryIdx] || 'Uncategorized' : 'General',
      customer: customerIdx !== -1 ? row[customerIdx] || 'Anonymous' : 'Customer',
      status: statusVal,
      paymentMethod: methodIdx !== -1 ? row[methodIdx] || 'N/A' : 'N/A',
      originalRow,
    });
  });

  const sortedRecords = records.sort((a, b) => a.date.getTime() - b.date.getTime());

  const seenKeys = new Set<string>();
  const uniqueRecords: FinancialRecord[] = [];
  let duplicateCount = 0;

  for (const rec of sortedRecords) {
    const key = getDuplicateKey(rec);
    if (seenKeys.has(key)) {
      duplicateCount++;
    } else {
      seenKeys.add(key);
      uniqueRecords.push(rec);
    }
  }

  return {
    records: sortedRecords,
    uniqueRecords,
    totalRows: dataRows.length,
    importedCount: sortedRecords.length,
    skippedCount: skippedRows.length,
    invalidDateCount,
    invalidAmountCount,
    ambiguousAmountCount,
    skippedRows,
    duplicateCount,
  };
}

/**
 * Backwards-compatible helper returning processed FinancialRecord list
 */
export function processRecords(
  lines: string[][],
  mapping: ColumnMapping,
  dateOrder: DateOrder = 'DMY'
): FinancialRecord[] {
  return processRecordsDetailed(lines, mapping, dateOrder).records;
}

/**
 * Serialize skipped rows into a downloadable CSV string with original headers + Skip Reason
 */
export function buildSkippedRowsCSV(headers: string[], skippedRows: SkippedRow[]): string {
  const escapeCell = (val: string): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const reasonLabel: Record<SkipReason, string> = {
    invalid_date: 'Invalid Date',
    invalid_amount: 'Invalid Amount',
    ambiguous_amount: 'Ambiguous Amount',
    invalid_date_and_amount: 'Invalid Date & Amount',
  };

  const csvHeader = [...headers, 'Skip Reason'].map(escapeCell).join(',');
  const csvBody = skippedRows.map((sr) => {
    const paddedCells = headers.map((_, i) => sr.rawRow[i] ?? '');
    return [...paddedCells, reasonLabel[sr.reason]].map(escapeCell).join(',');
  });

  return [csvHeader, ...csvBody].join('\n');
}

/**
 * Derive high-end analytics metrics
 */
export function calculateSummaries(records: FinancialRecord[]): {
  metrics: MetricSummary;
  monthlyData: MonthlyData[];
  categoryData: CategoryData[];
} {
  if (records.length === 0) {
    return {
      metrics: {
        totalRevenue: 0,
        activeCustomers: 0,
        transactionCount: 0,
        averageOrderValue: 0,
        totalRefunds: 0,
        refundRate: 0,
        mrrEstimate: 0,
        momGrowth: 0,
      },
      monthlyData: [],
      categoryData: [],
    };
  }

  let totalRevenue = 0;
  let totalRefunds = 0;
  const customersSet = new Set<string>();
  let successfulTx = 0;

  const monthBuckets: Record<
    string,
    { revenue: number; transactions: number; refunds: number; date: Date }
  > = {};

  const categoryBuckets: Record<
    string,
    {
      revenue: number;
      count: number;
      completedTransactions: number;
      refundedTransactions: number;
      refundAmount: number;
    }
  > = {};

  records.forEach((r) => {
    customersSet.add(r.customer);

    const monthKey = `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, '0')}`;
    if (!monthBuckets[monthKey]) {
      monthBuckets[monthKey] = {
        revenue: 0,
        transactions: 0,
        refunds: 0,
        date: r.date,
      };
    }

    if (!categoryBuckets[r.category]) {
      categoryBuckets[r.category] = {
        revenue: 0,
        count: 0,
        completedTransactions: 0,
        refundedTransactions: 0,
        refundAmount: 0,
      };
    }

    categoryBuckets[r.category].count++;

    if (r.status === 'Completed') {
      totalRevenue += r.amount;
      successfulTx++;
      monthBuckets[monthKey].revenue += r.amount;
      monthBuckets[monthKey].transactions++;
      categoryBuckets[r.category].revenue += r.amount;
      categoryBuckets[r.category].completedTransactions++;
    } else if (r.status === 'Refunded') {
      totalRefunds += r.amount;
      monthBuckets[monthKey].refunds += r.amount;
      categoryBuckets[r.category].refundedTransactions++;
      categoryBuckets[r.category].refundAmount += r.amount;
    } else if (r.status === 'Cancelled') {
      categoryBuckets[r.category].refundedTransactions++;
    }
  });

  const sortedMonthKeys = Object.keys(monthBuckets).sort();
  const monthlyData: MonthlyData[] = sortedMonthKeys.map((key) => {
    const bucket = monthBuckets[key];
    const parts = key.split('-');
    const year = parts[0];
    const monthIndex = parseInt(parts[1], 10) - 1;
    const monthNames = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return {
      monthKey: key,
      monthName: `${monthNames[monthIndex]} ${year}`,
      revenue: Math.round(bucket.revenue),
      transactions: bucket.transactions,
      refunds: Math.round(bucket.refunds),
    };
  });

  const categoryData: CategoryData[] = Object.keys(categoryBuckets)
    .map((cat) => {
      const bucket = categoryBuckets[cat];
      return {
        category: cat,
        revenue: Math.round(bucket.revenue),
        percentage:
          totalRevenue > 0 ? parseFloat(((bucket.revenue / totalRevenue) * 100).toFixed(1)) : 0,
        count: bucket.count,
        transactions: bucket.count,
        completedTransactions: bucket.completedTransactions,
        refundedTransactions: bucket.refundedTransactions,
        refundAmount: Math.round(bucket.refundAmount),
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  let momGrowth = 0;
  if (monthlyData.length >= 2) {
    const currentMonthRev = monthlyData[monthlyData.length - 1].revenue;
    const lastMonthRev = monthlyData[monthlyData.length - 2].revenue;
    if (lastMonthRev > 0) {
      momGrowth = parseFloat(
        (((currentMonthRev - lastMonthRev) / lastMonthRev) * 100).toFixed(1)
      );
    }
  }

  let mrrEstimate = 0;
  if (monthlyData.length > 0) {
    const recentMonths = monthlyData.slice(-3);
    const sum = recentMonths.reduce((acc, m) => acc + m.revenue, 0);
    mrrEstimate = Math.round(sum / recentMonths.length);
  }

  const metrics: MetricSummary = {
    totalRevenue: Math.round(totalRevenue),
    activeCustomers: customersSet.size,
    transactionCount: successfulTx,
    averageOrderValue: successfulTx > 0 ? Math.round(totalRevenue / successfulTx) : 0,
    totalRefunds: Math.round(totalRefunds),
    refundRate:
      totalRevenue > 0
        ? parseFloat(((totalRefunds / (totalRevenue + totalRefunds)) * 100).toFixed(1))
        : 0,
    mrrEstimate,
    momGrowth,
  };

  return { metrics, monthlyData, categoryData };
}
