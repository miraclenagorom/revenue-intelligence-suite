export interface FinancialRecord {
  id: string;
  date: Date;
  amount: number;
  category: string;
  customer: string;
  status: 'Completed' | 'Refunded' | 'Pending' | 'Cancelled';
  paymentMethod?: string;
  originalRow: Record<string, string>;
}

export interface MetricSummary {
  totalRevenue: number;
  activeCustomers: number;
  transactionCount: number;
  averageOrderValue: number;
  totalRefunds: number;
  refundRate: number;
  mrrEstimate: number;
  momGrowth: number;
}

export interface MonthlyData {
  monthKey: string; // e.g., "2026-03"
  monthName: string; // e.g., "Mar 2026"
  revenue: number;
  transactions: number;
  refunds: number;
}

export interface CategoryData {
  category: string;
  revenue: number;
  percentage: number;
  count: number;
  transactions: number;
  completedTransactions?: number;
  refundedTransactions?: number;
  refundAmount?: number;
}

export interface SampleDataset {
  name: string;
  description: string;
  icon: string;
  data: string; // CSV raw text
}

export type SupportedCurrency = 'USD' | 'NGN' | 'EUR' | 'GBP';

export const CURRENCY_META: Record<
  SupportedCurrency,
  { symbol: string; label: string; pdfPrefix: string }
> = {
  USD: { symbol: '$', label: 'USD ($)', pdfPrefix: '$' },
  NGN: { symbol: '₦', label: 'NGN (₦)', pdfPrefix: 'NGN ' },
  EUR: { symbol: '€', label: 'EUR (€)', pdfPrefix: '€' },
  GBP: { symbol: '£', label: 'GBP (£)', pdfPrefix: '£' },
};

