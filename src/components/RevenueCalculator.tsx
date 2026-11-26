import React, { useState, useEffect, useMemo, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { 
  Area, ComposedChart, Line, XAxis, YAxis, 
  CartesianGrid, Tooltip, ResponsiveContainer 
} from 'recharts';
import { 
  TrendingUp, Calculator, Upload, FileSpreadsheet, Download,
  AlertCircle, ShoppingBag, 
  Sparkles, Search, Sliders, ChevronRight,
  LineChart as LucideLineChart, Target,
  Database, Send, Loader2, FileText, Lock, ShieldCheck, CreditCard, Zap, X, Check, Info, HelpCircle
} from 'lucide-react';
import KPIDashboard from './KPIDashboard';
import { sampleDatasets } from '../data/sampleDatasets';
import {
  parseCSV,
  autoDetectColumns,
  detectDateColumnFormat,
  detectCurrencyFromAmountColumn,
  processRecordsDetailed,
  buildSkippedRowsCSV,
  calculateSummaries,
  ColumnMapping,
  DateOrder,
  DateColumnAnalysis,
} from '../utils/csvParser';
import { computeStatisticalForecast, ForecastResult } from '../utils/forecasting';
import { detectDatasetAnomalies, AnomalyInsight } from '../utils/anomalyDetection';
import { generateExecutivePDF } from '../utils/pdfGenerator';
import { FinancialRecord, SupportedCurrency, CURRENCY_META } from '../types';
import SiteFooter, { AppRoute } from './SiteFooter';

declare global {
  interface Window {
    FlutterwaveCheckout?: (options: any) => void;
  }
}

interface RevenueCalculatorProps {
  isDarkMode?: boolean;
  onToggleDarkMode?: (dark: boolean) => void;
  onNavigate?: (route: AppRoute) => void;
}

export default function RevenueCalculator({
  isDarkMode: controlledDarkMode,
  onToggleDarkMode,
  onNavigate,
}: RevenueCalculatorProps = {}) {
  const [internalDarkMode, setInternalDarkMode] = useState(false);
  const isDarkMode = controlledDarkMode ?? internalDarkMode;
  const setIsDarkMode = (dark: boolean) => {
    if (onToggleDarkMode) {
      onToggleDarkMode(dark);
    } else {
      setInternalDarkMode(dark);
    }
  };
  const navigateTo = (route: AppRoute) => {
    if (onNavigate) {
      onNavigate(route);
    } else if (typeof window !== 'undefined') {
      window.history.pushState({}, '', route);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };
  const [csvContent, setCsvContent] = useState<string>(sampleDatasets[0].data);
  const [datasetName, setDatasetName] = useState<string>(sampleDatasets[0].name);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawLines, setRawLines] = useState<string[][]>([]);
  
  // Custom Mapping state
  const [mapping, setMapping] = useState<ColumnMapping>({
    dateCol: '', amountCol: '', categoryCol: '', customerCol: '', statusCol: '', paymentMethodCol: ''
  });
  const [showMappingEditor, setShowMappingEditor] = useState(false);

  // Upload confirmation, date disambiguation, and deduplication state
  const [pendingUpload, setPendingUpload] = useState<{
    fileName: string;
    rawLines: string[][];
    headers: string[];
    draftMapping: ColumnMapping;
    dateOrderOverride: DateOrder | null;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string>('');
  const [hasUploadedDataset, setHasUploadedDataset] = useState<boolean>(false);
  const [dateOrderOverride, setDateOrderOverride] = useState<DateOrder | null>(null);
  const [removeDuplicates, setRemoveDuplicates] = useState<boolean>(false);
  const [displayCurrency, setDisplayCurrency] = useState<SupportedCurrency>('USD');
  const currencySymbol = CURRENCY_META[displayCurrency].symbol;

  // Subscription & Free Trial System (derived strictly from server /api/trial/status and verified subscription status)
  const [trialUses, setTrialUses] = useState<number>(0);
  const [trialLimit, setTrialLimit] = useState<number>(3);
  const [isTrialExhausted, setIsTrialExhausted] = useState<boolean>(false);
  const [hasLoadedServerAccess, setHasLoadedServerAccess] = useState<boolean>(false);

  // UI cache only; verified against /api/subscription/status on load and before paid actions
  const [isSubscribed, setIsSubscribed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('revenue_calculator_is_subscribed') === 'true';
    } catch {
      return false;
    }
  });
  const [subscriptionData, setSubscriptionData] = useState<{
    email?: string;
    planCurrency?: string;
    amountPaid?: number;
    paymentReference?: string;
    transactionId?: string;
    subscriptionStartDate?: string;
    expiryDate?: string;
    daysRemaining?: number;
    customerName?: string;
  } | null>(null);

  const [isCheckingSubscription, setIsCheckingSubscription] = useState<boolean>(false);
  const [subscriptionCheckMessage, setSubscriptionCheckMessage] = useState<string>('');
  const [isConfirmingUpload, setIsConfirmingUpload] = useState<boolean>(false);

  const [showCheckoutModal, setShowCheckoutModal] = useState<boolean>(false);

  // Paywall is shown ONLY when server reports trial is exhausted and user has no active subscription
  const showPaywall = hasLoadedServerAccess && isTrialExhausted && !isSubscribed;

  // Currency & Billing details ($49 USD or ₦30,000 NGN)
  const [selectedCurrency, setSelectedCurrency] = useState<'USD' | 'NGN'>('USD');
  const [billingEmail, setBillingEmail] = useState<string>(() => {
    try {
      return localStorage.getItem('revenue_calculator_subscriber_email') || '';
    } catch {
      return '';
    }
  });
  const [billingName, setBillingName] = useState<string>('');

  // Verification & Processing States
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verificationSuccess, setVerificationSuccess] = useState<boolean>(false);
  const [verificationError, setVerificationError] = useState<string>('');
  const [paymentError, setPaymentError] = useState<string>('');

  const applyServerTrialStatus = (data: {
    trialUses?: number;
    trialLimit?: number;
    remaining?: number;
    exhausted?: boolean;
    trialExceeded?: boolean;
  }) => {
    const limit = typeof data.trialLimit === 'number' && data.trialLimit > 0 ? data.trialLimit : trialLimit;
    const uses = typeof data.trialUses === 'number' ? Math.max(0, data.trialUses) : trialUses;
    const exhausted =
      typeof data.exhausted === 'boolean'
        ? data.exhausted
        : typeof data.trialExceeded === 'boolean'
        ? data.trialExceeded
        : typeof data.remaining === 'number'
        ? data.remaining <= 0
        : uses >= limit;

    setTrialLimit(limit);
    setTrialUses(uses);
    setIsTrialExhausted(exhausted);
    setHasLoadedServerAccess(true);
  };

  // Check Firestore subscription record via server-side endpoint (treats localStorage strictly as UI cache)
  const checkFirestoreSubscription = async (emailToCheck: string, isInitialLoad = false): Promise<boolean> => {
    const trimmed = (emailToCheck || '').trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setIsSubscribed(false);
      setSubscriptionData(null);
      try {
        localStorage.removeItem('revenue_calculator_is_subscribed');
      } catch {}
      if (!isInitialLoad) {
        setSubscriptionCheckMessage('Please enter a valid subscriber email address.');
      }
      setIsCheckingSubscription(false);
      return false;
    }

    if (!isInitialLoad) {
      setIsCheckingSubscription(true);
      setSubscriptionCheckMessage('');
    }

    try {
      const res = await fetch(`/api/subscription/status?email=${encodeURIComponent(trimmed)}`);
      const data = await res.json();

      if (res.ok && data.isSubscribed && data.subscription) {
        setIsSubscribed(true);
        setSubscriptionData(data.subscription);
        try {
          localStorage.setItem('revenue_calculator_is_subscribed', 'true');
          localStorage.setItem('revenue_calculator_subscriber_email', trimmed);
        } catch {}
        if (!isInitialLoad) {
          setSubscriptionCheckMessage(
            `Active subscription confirmed: ${data.subscription.daysRemaining} days remaining.`
          );
        }
        return true;
      } else {
        setIsSubscribed(false);
        setSubscriptionData(null);
        try {
          localStorage.removeItem('revenue_calculator_is_subscribed');
        } catch {}

        if (res.status === 429) {
          if (!isInitialLoad) {
            setSubscriptionCheckMessage(data?.error || 'Too many verification attempts. Please wait and try again.');
          }
        } else if (data.expired) {
          setSubscriptionCheckMessage(
            `Subscription for ${trimmed} expired on ${new Date(data.expiryDate).toLocaleDateString()}. Please renew below.`
          );
        } else if (!isInitialLoad) {
          setSubscriptionCheckMessage(`No active subscription found for ${trimmed}.`);
        }
        return false;
      }
    } catch (err: any) {
      console.error('Error querying subscription status from Firestore:', err);
      if (!isInitialLoad) {
        setSubscriptionCheckMessage('Unable to reach subscription verification service.');
      }
      return false;
    } finally {
      if (!isInitialLoad) {
        setIsCheckingSubscription(false);
      }
    }
  };

  // On load: clear any legacy localStorage trial counter, fetch /api/trial/status, and confirm subscription status
  useEffect(() => {
    let cancelled = false;

    try {
      localStorage.removeItem('revenue_calculator_trial_uses');
    } catch {}

    const verifyOnLoad = async () => {
      const storedEmail = (billingEmail || '').trim().toLowerCase();

      const trialPromise = fetch('/api/trial/status')
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);

      const subPromise =
        storedEmail && storedEmail.includes('@')
          ? checkFirestoreSubscription(storedEmail, true)
          : Promise.resolve().then(() => {
              if (!cancelled) {
                setIsSubscribed(false);
                setSubscriptionData(null);
                try {
                  localStorage.removeItem('revenue_calculator_is_subscribed');
                } catch {}
              }
              return false;
            });

      const [trialData] = await Promise.all([trialPromise, subPromise]);
      if (cancelled) return;

      if (trialData && typeof trialData.trialUses === 'number') {
        applyServerTrialStatus(trialData);
      }
    };

    verifyOnLoad();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Confirm active subscription with server OR consume 1 server-tracked trial use before paid actions
  const confirmAccessOrConsumeTrial = async (): Promise<boolean> => {
    const emailToVerify = (billingEmail || '').trim().toLowerCase();
    if (emailToVerify && emailToVerify.includes('@')) {
      const confirmed = await checkFirestoreSubscription(emailToVerify, true);
      if (confirmed) return true;
    } else if (isSubscribed) {
      setIsSubscribed(false);
      setSubscriptionData(null);
      try {
        localStorage.removeItem('revenue_calculator_is_subscribed');
      } catch {}
    }

    try {
      const res = await fetch('/api/trial/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailToVerify }),
      });
      const data = await res.json();

      if (res.ok && data.allowed) {
        if (data.isSubscribed && data.subscription) {
          setIsSubscribed(true);
          setSubscriptionData(data.subscription);
          try {
            localStorage.setItem('revenue_calculator_is_subscribed', 'true');
          } catch {}
          return true;
        }
        if (typeof data.trialUses === 'number') {
          applyServerTrialStatus(data);
        }
        return true;
      }

      if (typeof data?.trialUses === 'number') {
        applyServerTrialStatus(data);
      }
      if (data?.trialExceeded || res.status === 403) {
        setIsTrialExhausted(true);
        setHasLoadedServerAccess(true);
        setShowCheckoutModal(true);
        return false;
      }

      setUploadError(data?.error || 'Unable to verify access. Please try again.');
      return false;
    } catch (err: any) {
      console.error('Server trial/subscription verification failed:', err);
      setUploadError('Unable to reach access verification server. Please retry.');
      return false;
    }
  };

  // Check for redirect return parameters from Flutterwave on load
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const params = new URLSearchParams(window.location.search);
      const statusParam = params.get('status');
      const txRef = params.get('tx_ref');
      const transactionId = params.get('transaction_id');

      if ((statusParam === 'successful' || statusParam === 'completed') && (txRef || transactionId)) {
        // Clean URL params to prevent duplicate verification
        window.history.replaceState({}, document.title, window.location.pathname);

        setIsVerifying(true);
        fetch('/api/flutterwave/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transaction_id: transactionId,
            tx_ref: txRef,
            customer_name: billingName,
          }),
        })
          .then(res => res.json())
          .then(data => {
            if (data.success && data.verified) {
              setIsSubscribed(true);
              try {
                localStorage.setItem('revenue_calculator_is_subscribed', 'true');
                if (data.subscription?.email) {
                  setBillingEmail(data.subscription.email);
                  localStorage.setItem('revenue_calculator_subscriber_email', data.subscription.email);
                }
              } catch {}
              if (data.subscription) {
                setSubscriptionData(data.subscription);
              }
              setShowCheckoutModal(false);
            } else if (data?.error) {
              setVerificationError(data.error);
            }
          })
          .catch(() => {})
          .finally(() => setIsVerifying(false));
      }
    } catch {
      // ignore URL parsing error
    }
  }, [billingName]);

  // Launch Flutterwave Payment Modal using server-generated tx_ref tied to email & currency in Firestore
  // After modal completion, transaction is strictly verified server-side using FLUTTERWAVE_SECRET_KEY
  const handleOpenFlutterwaveModal = async () => {
    setPaymentError('');
    setVerificationError('');
    setIsVerifying(false);
    setVerificationSuccess(false);

    // Collect and validate subscriber email before checkout
    const emailToUse = (billingEmail || '').trim().toLowerCase();
    if (!emailToUse || !emailToUse.includes('@')) {
      setPaymentError('Please enter a valid billing email address before proceeding to checkout.');
      return;
    }

    // Persist email locally as input convenience for subsequent sessions
    try {
      localStorage.setItem('revenue_calculator_subscriber_email', emailToUse);
    } catch {}

    // Strictly client-side public key access (VITE_FLUTTERWAVE_PUB or VITE_FLUTTERWAVE_PUBLIC_KEY)
    const publicKey = (
      import.meta.env.VITE_FLUTTERWAVE_PUB || 
      import.meta.env.VITE_FLUTTERWAVE_PUBLIC_KEY || 
      ''
    ).trim();

    if (!publicKey) {
      setPaymentError('Flutterwave public key (VITE_FLUTTERWAVE_PUB) is not configured.');
      return;
    }

    if (typeof window === 'undefined' || typeof window.FlutterwaveCheckout !== 'function') {
      setPaymentError('Flutterwave checkout script is loading. Please retry in a few seconds.');
      return;
    }

    // Request a unique server-generated tx_ref bound in Firestore as "pending" to this email & currency
    let initData: { success?: boolean; tx_ref?: string; email?: string; currency?: string; amount?: number; error?: string };
    try {
      const initRes = await fetch('/api/subscription/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailToUse,
          currency: selectedCurrency,
          customer_name: billingName,
        }),
      });
      initData = await initRes.json();
      if (!initRes.ok || !initData.success || !initData.tx_ref) {
        setPaymentError(initData?.error || 'Unable to initialize secure checkout session.');
        return;
      }
    } catch (err: any) {
      setPaymentError('Failed to connect to checkout initialization service: ' + (err.message || 'Network error'));
      return;
    }

    const serverTxRef = initData.tx_ref;
    const serverAmount = initData.amount ?? (selectedCurrency === 'NGN' ? 30000 : 49);
    const serverCurrency = initData.currency || selectedCurrency;
    const serverEmail = initData.email || emailToUse;

    try {
      window.FlutterwaveCheckout({
        public_key: publicKey,
        tx_ref: serverTxRef,
        amount: serverAmount,
        currency: serverCurrency,
        payment_options: 'card,banktransfer,ussd',
        customer: {
          email: serverEmail,
          name: billingName || 'Revenue Intelligence Subscriber',
        },
        customizations: {
          title: 'Revenue Intelligence Pro',
          description: `Pro Monthly Subscription (${serverCurrency === 'NGN' ? '₦30,000 NGN' : '$49.00 USD'})`,
          logo: 'https://checkout.flutterwave.com/assets/img/rave-logo.png',
        },
        callback: async function (response: any) {
          // CRITICAL: NEVER unlock access based on client-side callback alone.
          // Strictly verify transaction server-side against the server-generated pending tx_ref & Firestore record.
          setIsVerifying(true);
          setVerificationError('');

          try {
            const verifyRes = await fetch('/api/flutterwave/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                transaction_id: response.transaction_id,
                tx_ref: response.tx_ref || serverTxRef,
                customer_name: billingName,
              }),
            });

            const verifyData = await verifyRes.json();

            if (verifyRes.ok && verifyData.success && verifyData.verified) {
              // Confirmed by server and saved in Firestore!
              setIsSubscribed(true);
              try {
                localStorage.setItem('revenue_calculator_is_subscribed', 'true');
                if (verifyData.subscription?.email) {
                  setBillingEmail(verifyData.subscription.email);
                  localStorage.setItem('revenue_calculator_subscriber_email', verifyData.subscription.email);
                }
              } catch {}
              if (verifyData.subscription) {
                setSubscriptionData(verifyData.subscription);
              }
              setVerificationSuccess(true);

              setTimeout(() => {
                setShowCheckoutModal(false);
                setVerificationSuccess(false);
              }, 2200);
            } else {
              setVerificationError(
                verifyData.error || 'Server-side payment verification failed. Full access cannot be unlocked.'
              );
            }
          } catch (err: any) {
            console.error('Server verification error:', err);
            setVerificationError('Error connecting to verification server: ' + (err.message || 'Network error'));
          } finally {
            setIsVerifying(false);
          }
        },
        onclose: function () {
          console.log('Flutterwave checkout modal closed');
        },
      });
    } catch (err: any) {
      console.error('Failed to open Flutterwave modal:', err);
      setPaymentError(err.message || 'Failed to initialize Flutterwave checkout.');
    }
  };

  
  // Statistical Forecaster parameters
  const [forecastHorizon, setForecastHorizon] = useState<number>(12); // months forecast horizon
  const [confidenceZ, setConfidenceZ] = useState<number>(1.645); // 1.645 (~90% CI) or 1.96 (~95% CI)
  
  // Filtering and Table explorer
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // AI Analyst Simulation State
  const [selectedAIQuestion, setSelectedAIQuestion] = useState<string>('');
  const [customQuestion, setCustomQuestion] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiResponse, setAiResponse] = useState<{
    text: string;
    groundedMetadata?: {
      recordCount: number;
      dateRange: string;
      model?: string;
      isFallback?: boolean;
      sourceLabel?: string;
    };
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Helper to apply raw CSV string into active state (used on initial load and sample selection)
  const applyCsvDataset = (name: string, content: string) => {
    try {
      const parsed = parseCSV(content);
      if (parsed.length > 0) {
        const headerRow = parsed[0];
        const autoMap = autoDetectColumns(headerRow);
        setCsvContent(content);
        setDatasetName(name);
        setRawLines(parsed);
        setHeaders(headerRow);
        setMapping(autoMap);
        setDateOrderOverride(null);
        setRemoveDuplicates(false);
        setHasUploadedDataset(false);
      }
    } catch (err) {
      console.error("Failed to parse CSV", err);
    }
  };

  // Parse initial sample dataset on mount
  useEffect(() => {
    if (!csvContent) return;
    applyCsvDataset(datasetName, csvContent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-detect currency from mapped amount column (₦, $, £, €), defaulting to USD
  useEffect(() => {
    if (rawLines.length < 2 || !mapping.amountCol) {
      setDisplayCurrency('USD');
      return;
    }
    const detected = detectCurrencyFromAmountColumn(rawLines, mapping.amountCol);
    setDisplayCurrency(detected ?? 'USD');
  }, [rawLines, mapping.amountCol]);

  // Column-wide date format scan for active dataset
  const dateColumnAnalysis = useMemo<DateColumnAnalysis>(() => {
    return detectDateColumnFormat(rawLines, mapping.dateCol);
  }, [rawLines, mapping.dateCol]);

  const activeDateOrder: DateOrder = dateOrderOverride ?? dateColumnAnalysis.detectedOrder;

  // Live date format scan for pending upload mapping confirmation
  const pendingDateAnalysis = useMemo<DateColumnAnalysis>(() => {
    if (!pendingUpload) {
      return { detectedOrder: 'DMY', isAmbiguous: false, hasSlashOrDashDates: false };
    }
    return detectDateColumnFormat(pendingUpload.rawLines, pendingUpload.draftMapping.dateCol);
  }, [pendingUpload]);

  const pendingActiveDateOrder: DateOrder =
    pendingUpload?.dateOrderOverride ?? pendingDateAnalysis.detectedOrder;

  // Deterministic row parsing, skip counting, and duplicate detection
  const parseResult = useMemo(() => {
    return processRecordsDetailed(rawLines, mapping, activeDateOrder);
  }, [rawLines, mapping, activeDateOrder]);

  const records = useMemo<FinancialRecord[]>(() => {
    return removeDuplicates ? parseResult.uniqueRecords : parseResult.records;
  }, [parseResult, removeDuplicates]);

  // Reset table pagination & AI responses whenever dataset, mapping, or date order changes
  useEffect(() => {
    setCurrentPage(1);
    setSelectedAIQuestion('');
    setCustomQuestion('');
    setAiResponse(null);
  }, [rawLines, mapping, activeDateOrder]);

  // Calculate summaries based on current processed records
  const { metrics, monthlyData, categoryData } = useMemo(() => {
    return calculateSummaries(records);
  }, [records]);

  // Dataset date range calculation for grounding metadata and reports
  const datasetDateRange = useMemo(() => {
    if (records.length === 0) return { start: 'N/A', end: 'N/A', count: 0 };
    const sorted = [...records].sort((a, b) => a.date.getTime() - b.date.getTime());
    if (sorted.length === 0) return { start: 'N/A', end: 'N/A', count: records.length };

    const formatDate = (d: Date) => {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    };

    return {
      start: formatDate(sorted[0].date),
      end: formatDate(sorted[sorted.length - 1].date),
      count: records.length
    };
  }, [records]);

  // Unique categories list for filters
  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    records.forEach(r => set.add(r.category));
    return Array.from(set);
  }, [records]);

  // Real statistical forecast calculation directly from monthly transaction series
  const forecastResult = useMemo<ForecastResult>(() => {
    return computeStatisticalForecast(monthlyData, forecastHorizon, confidenceZ, currencySymbol);
  }, [monthlyData, forecastHorizon, confidenceZ, currencySymbol]);

  // Filtered Records for explorer
  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      const matchesSearch = 
        r.customer.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (r.paymentMethod && r.paymentMethod.toLowerCase().includes(searchQuery.toLowerCase()));
      
      const matchesStatus = statusFilter === 'All' || r.status === statusFilter;
      const matchesCategory = categoryFilter === 'All' || r.category === categoryFilter;

      return matchesSearch && matchesStatus && matchesCategory;
    });
  }, [records, searchQuery, statusFilter, categoryFilter]);

  // Paginated records
  const paginatedRecords = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredRecords.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredRecords, currentPage]);

  const totalPages = Math.ceil(filteredRecords.length / itemsPerPage);

  // File loading handlers: parse headers and open mapping confirmation step before analysis runs
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      try {
        const parsed = parseCSV(text || '');
        if (parsed.length < 2 || parsed[0].length === 0) {
          setUploadError('The uploaded CSV must include a header row and at least one data row.');
          return;
        }
        setUploadError('');
        const headerRow = parsed[0];
        const autoMapping = autoDetectColumns(headerRow);
        setPendingUpload({
          fileName: file.name,
          rawLines: parsed,
          headers: headerRow,
          draftMapping: autoMapping,
          dateOrderOverride: null,
        });
        setShowMappingEditor(false);
      } catch (err) {
        console.error('Failed to parse uploaded CSV:', err);
        setUploadError('Unable to read the uploaded CSV file.');
      }
    };
    reader.readAsText(file);

    // Clear input so same file can be uploaded again if needed
    if (e.target) {
      e.target.value = '';
    }
  };

  const handleConfirmPendingUpload = async () => {
    if (!pendingUpload || isConfirmingUpload) return;
    if (!pendingUpload.draftMapping.dateCol || !pendingUpload.draftMapping.amountCol) {
      setUploadError('Please map both Date and Amount columns before running analysis.');
      return;
    }

    setIsConfirmingUpload(true);
    try {
      const allowed = await confirmAccessOrConsumeTrial();
      if (!allowed) return;

      setUploadError('');
      setRawLines(pendingUpload.rawLines);
      setHeaders(pendingUpload.headers);
      setMapping(pendingUpload.draftMapping);
      setDatasetName(pendingUpload.fileName);
      setDateOrderOverride(pendingUpload.dateOrderOverride);
      setRemoveDuplicates(false);
      setHasUploadedDataset(true);
      setPendingUpload(null);
    } finally {
      setIsConfirmingUpload(false);
    }
  };

  const handleDownloadSkippedCSV = () => {
    if (parseResult.skippedRows.length === 0) return;
    const csvText = buildSkippedRowsCSV(headers, parseResult.skippedRows);
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = datasetName.replace(/\.csv$/i, '').replace(/[^a-z0-9_-]+/gi, '_');
    link.href = url;
    link.download = `skipped-rows-${safeName || 'dataset'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Load built-in sample dataset WITHOUT consuming a trial use or requiring payment
  const handleTrySampleData = (index: number = 0) => {
    const sample = sampleDatasets[index] || sampleDatasets[0];
    setPendingUpload(null);
    setUploadError('');
    applyCsvDataset(sample.name, sample.data);
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        document.getElementById('kpi-dashboard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const loadSample = (index: number) => {
    handleTrySampleData(index);
  };

  // PDF Export State & Handler
  const [isExportingPDF, setIsExportingPDF] = useState(false);

  const handleExportPDF = async () => {
    if (records.length === 0 || isExportingPDF) return;
    setIsExportingPDF(true);
    try {
      const allowed = await confirmAccessOrConsumeTrial();
      if (!allowed) return;

      await generateExecutivePDF({
        datasetName,
        datasetDateRange,
        metrics,
        monthlyData,
        categoryData,
        forecastResult,
        automatedInsights,
        currencyCode: displayCurrency,
        currencySymbol,
        generatedAt: new Date()
      });
    } catch (err) {
      console.error('Failed to generate executive PDF report:', err);
    } finally {
      setIsExportingPDF(false);
    }
  };

  // Statistical Anomaly Detection & Adaptive Auditor Insights
  const automatedInsights = useMemo<AnomalyInsight[]>(() => {
    return detectDatasetAnomalies(records, monthlyData, categoryData, metrics, currencySymbol);
  }, [records, monthlyData, categoryData, metrics, currencySymbol]);

  // Data-grounded AI Financial Advisor analysis execution
  const runAIQuestionAnalysis = async (question: string) => {
    if (!question || !question.trim() || aiLoading) return;
    const cleanQ = question.trim();
    setSelectedAIQuestion(cleanQ);
    
    if (records.length === 0) {
      setAiResponse({ 
        text: "Please upload or load a financial dataset to run AI analysis.",
        groundedMetadata: {
          recordCount: 0,
          dateRange: 'N/A'
        }
      });
      return;
    }

    setAiLoading(true);

    // Confirm cached subscription status with server before executing paid AI action
    const emailToVerify = (billingEmail || '').trim().toLowerCase();
    if (emailToVerify && emailToVerify.includes('@')) {
      await checkFirestoreSubscription(emailToVerify, true);
    } else if (isSubscribed) {
      setIsSubscribed(false);
      setSubscriptionData(null);
      try {
        localStorage.removeItem('revenue_calculator_is_subscribed');
      } catch {}
    }

    // Compute payment methods & gateways aggregation
    const paymentMethodAgg: Record<string, { revenue: number; totalTransactions: number; completedCount: number; refundAmount: number }> = {};
    records.forEach(r => {
      const method = r.paymentMethod || 'Standard';
      if (!paymentMethodAgg[method]) {
        paymentMethodAgg[method] = { revenue: 0, totalTransactions: 0, completedCount: 0, refundAmount: 0 };
      }
      paymentMethodAgg[method].totalTransactions += 1;
      if (r.status === 'Completed') {
        paymentMethodAgg[method].revenue += r.amount;
        paymentMethodAgg[method].completedCount += 1;
      } else if (r.status === 'Refunded' || r.status === 'Cancelled') {
        paymentMethodAgg[method].refundAmount += r.amount;
      }
    });
    const paymentMethods = Object.entries(paymentMethodAgg).map(([method, d]) => ({
      method,
      revenue: Math.round(d.revenue),
      totalTransactions: d.totalTransactions,
      completedCount: d.completedCount,
      refundAmount: Math.round(d.refundAmount),
      sharePct: metrics.totalRevenue > 0 ? Number(((d.revenue / metrics.totalRevenue) * 100).toFixed(1)) : 0
    })).sort((a, b) => b.revenue - a.revenue);

    // Compute status breakdown
    const statusAgg: Record<string, { count: number; totalAmount: number }> = {};
    records.forEach(r => {
      const st = r.status || 'Unknown';
      if (!statusAgg[st]) statusAgg[st] = { count: 0, totalAmount: 0 };
      statusAgg[st].count += 1;
      statusAgg[st].totalAmount += r.amount;
    });
    const statusBreakdown = Object.entries(statusAgg).map(([st, d]) => ({
      status: st,
      count: d.count,
      totalAmount: Math.round(d.totalAmount),
      percentage: records.length > 0 ? Number(((d.count / records.length) * 100).toFixed(1)) : 0
    })).sort((a, b) => b.count - a.count);

    // Compute ticket size and amount distribution
    const completedAmounts = records.filter(r => r.status === 'Completed').map(r => r.amount).sort((a, b) => a - b);
    const minTx = completedAmounts.length > 0 ? completedAmounts[0] : 0;
    const maxTx = completedAmounts.length > 0 ? completedAmounts[completedAmounts.length - 1] : 0;
    const medianTx = completedAmounts.length > 0 ? completedAmounts[Math.floor(completedAmounts.length / 2)] : 0;
    const under50 = records.filter(r => r.status === 'Completed' && r.amount < 50).length;
    const between50and200 = records.filter(r => r.status === 'Completed' && r.amount >= 50 && r.amount <= 200).length;
    const over200 = records.filter(r => r.status === 'Completed' && r.amount > 200).length;
    const amountDistribution = {
      min: minTx,
      max: maxTx,
      median: medianTx,
      under50,
      between50and200,
      over200
    };

    // Compute detailed customer concentration portfolio
    const customerRev: Record<string, { total: number; count: number }> = {};
    let completedTotal = 0;
    records.forEach(r => {
      if (r.status === 'Completed') {
        if (!customerRev[r.customer]) customerRev[r.customer] = { total: 0, count: 0 };
        customerRev[r.customer].total += r.amount;
        customerRev[r.customer].count += 1;
        completedTotal += r.amount;
      }
    });

    const sortedCustomers = Object.entries(customerRev).sort((a, b) => b[1].total - a[1].total);
    const topCustomers = sortedCustomers
      .slice(0, 8)
      .map(([name, c]) => ({
        name,
        total: c.total,
        count: c.count,
        sharePct: completedTotal > 0 ? Number(((c.total / completedTotal) * 100).toFixed(1)) : 0
      }));

    const custTotalSafe = Math.max(1, completedTotal);
    const customerConcentrationSummary = {
      totalCustomers: sortedCustomers.length,
      top1SharePct: sortedCustomers[0] ? Number(((sortedCustomers[0][1].total / custTotalSafe) * 100).toFixed(1)) : 0,
      top5SharePct: Number(((sortedCustomers.slice(0, 5).reduce((sum, [, c]) => sum + c.total, 0) / custTotalSafe) * 100).toFixed(1)),
      top10SharePct: Number(((sortedCustomers.slice(0, 10).reduce((sum, [, c]) => sum + c.total, 0) / custTotalSafe) * 100).toFixed(1)),
    };

    // Compute granular refund leakage drivers
    const refundRecords = records.filter(r => r.status === 'Refunded' || r.status === 'Cancelled');
    const refundByCust: Record<string, number> = {};
    const refundByCat: Record<string, number> = {};
    refundRecords.forEach(r => {
      refundByCust[r.customer] = (refundByCust[r.customer] || 0) + r.amount;
      refundByCat[r.category] = (refundByCat[r.category] || 0) + r.amount;
    });
    const topRefundAccounts = Object.entries(refundByCust)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name, amt]) => `${name} (${currencySymbol}${amt.toLocaleString()})`);
    const topRefundCatEntry = Object.entries(refundByCat).sort((a, b) => b[1] - a[1])[0];

    // Build context payload grounded in actual dataset calculations
    const computedContext = {
      currency: {
        code: displayCurrency,
        symbol: currencySymbol,
      },
      metrics: {
        ...metrics,
        totalTransactions: records.length,
        successfulTransactions: metrics.transactionCount,
        refundedTransactions: refundRecords.length,
      },
      dateRange: datasetDateRange,
      monthlyBreakdown: monthlyData.map(m => ({ name: m.monthName, revenue: m.revenue, transactions: m.transactions })),
      categories: categoryData.map(c => ({ category: c.category, revenue: c.revenue, percentage: c.percentage, count: c.count })),
      paymentMethods,
      statusBreakdown,
      amountDistribution,
      topCustomers,
      customerConcentrationSummary,
      refundAnalysis: {
        totalRefunds: metrics.totalRefunds,
        refundRate: metrics.refundRate,
        topRefundAccounts,
        topRefundCategory: topRefundCatEntry ? `${topRefundCatEntry[0]} (${currencySymbol}${topRefundCatEntry[1].toLocaleString()})` : 'None'
      },
      statisticalAnomalies: automatedInsights.slice(0, 5),
      forecastSummary: {
        isAvailable: forecastResult.summary.isAvailable,
        isLowConfidence: forecastResult.summary.isLowConfidence,
        modelType: forecastResult.summary.modelType,
        horizonMonths: forecastHorizon,
        horizonFinalProjected: forecastResult.summary.horizonFinalProjected,
        horizonFinalLower: forecastResult.summary.horizonFinalLower,
        horizonFinalUpper: forecastResult.summary.horizonFinalUpper,
        monthlyGrowthDelta: forecastResult.summary.monthlyGrowthDelta,
      },
      sampleTransactions: records.slice(0, 15).map(r => ({
        date: r.date.toISOString().split('T')[0],
        customer: r.customer,
        paymentMethod: r.paymentMethod,
        category: r.category,
        amount: r.amount,
        status: r.status
      }))
    };

    try {
      const response = await fetch('/api/gemini/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: cleanQ,
          context: computedContext,
          email: emailToVerify,
        })
      });

      if (response.status === 403) {
        const errData = await response.json().catch(() => ({}));
        if (typeof errData?.trialUses === 'number') {
          applyServerTrialStatus(errData);
        } else {
          setIsTrialExhausted(true);
          setHasLoadedServerAccess(true);
        }
        setIsSubscribed(false);
        setSubscriptionData(null);
        try {
          localStorage.removeItem('revenue_calculator_is_subscribed');
        } catch {}
        setShowCheckoutModal(true);
        return;
      }

      if (response.status === 429) {
        const rateData = await response.json().catch(() => ({}));
        setAiResponse({
          text: rateData?.error || 'Rate limit reached for AI advisor requests. Please wait before sending more questions.',
          groundedMetadata: {
            recordCount: datasetDateRange.count,
            dateRange: `${datasetDateRange.start} – ${datasetDateRange.end}`,
            model: 'Rate Limit Guard',
            isFallback: true,
          }
        });
        return;
      }

      if (!response.ok) {
        throw new Error(`Advisor service returned status ${response.status}`);
      }

      const data = await response.json();
      if (data?.trialStatus && typeof data.trialStatus.trialUses === 'number') {
        applyServerTrialStatus(data.trialStatus);
      }

      setAiResponse({
        text: data.answer,
        groundedMetadata: data.groundedMetadata || {
          recordCount: datasetDateRange.count,
          dateRange: `${datasetDateRange.start} – ${datasetDateRange.end}`,
          isFallback: false,
          model: 'Gemini Analysis'
        }
      });
    } catch (err: any) {
      console.error("AI Advisor Query failed:", err);
      setAiResponse({
        text: `Net realized revenue is **${currencySymbol}${metrics.totalRevenue.toLocaleString()}** across **${metrics.transactionCount}** completed transactions (${datasetDateRange.start} to ${datasetDateRange.end}), with an estimated MRR of **${currencySymbol}${metrics.mrrEstimate.toLocaleString()}**.`,
        groundedMetadata: {
          recordCount: datasetDateRange.count,
          dateRange: `${datasetDateRange.start} – ${datasetDateRange.end}`,
          model: 'Deterministic Local Engine',
          isFallback: true,
          sourceLabel: 'Deterministic Local Fallback (Live AI Offline)'
        }
      });
    } finally {
      setAiLoading(false);
    }
  };



  return (
    <div className={`min-h-screen font-sans transition-colors duration-300 ${isDarkMode ? 'bg-[#050B14] text-white' : 'bg-slate-50 text-slate-900'}`}>
      
      {/* Top Header */}
      <header className={`sticky top-0 z-40 border-b backdrop-blur-md px-6 py-4 transition-colors ${isDarkMode ? 'bg-[#050B14]/80 border-slate-800' : 'bg-white/80 border-slate-200'}`}>
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${isDarkMode ? 'bg-white text-[#050B14]' : 'bg-[#001F3F] text-white'}`}>
              <Calculator className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <h1 className={`text-xl font-extrabold tracking-tight ${isDarkMode ? 'text-white' : 'text-[#001F3F]'}`}>
                Revenue Intelligence Suite
              </h1>
              <p className="text-xs font-semibold uppercase tracking-widest opacity-60">
                Automated Financial Audit & Analytics
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            {/* Free Trial Counter Badge or Pro Status Indicator */}
            {isCheckingSubscription ? (
              <div 
                id="subscription-checking-badge"
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-indigo-500/20 bg-indigo-500/5 text-xs text-indigo-500 font-bold"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Verifying subscription...</span>
              </div>
            ) : isSubscribed ? (
              <div className="flex items-center gap-2">
                <div 
                  id="pro-active-badge"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500/15 via-teal-500/15 to-indigo-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-extrabold text-xs shadow-sm"
                  title={`Active Subscription Confirmed: ${subscriptionData?.planCurrency || 'USD'} plan (${subscriptionData?.daysRemaining ?? 30} days remaining). Subscriber: ${subscriptionData?.email || billingEmail}`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 animate-pulse" />
                  <span className="tracking-wide">PRO ACTIVE</span>
                  <span className="hidden md:inline text-[10px] opacity-75 font-semibold">
                    • {subscriptionData?.daysRemaining ? `${subscriptionData.daysRemaining}d left` : 'Unlimited Intelligence'}
                  </span>
                </div>
                <button
                  id="refresh-subscription-btn"
                  onClick={() => checkFirestoreSubscription(billingEmail)}
                  title="Re-verify subscription status"
                  className="text-[10px] font-bold opacity-40 hover:opacity-100 hover:text-indigo-500 px-1 py-1 transition-all"
                >
                  [Sync]
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {/* Trial Counter Badge (server-tracked free trial) */}
                <div 
                  id="trial-counter-badge"
                  onClick={() => setShowCheckoutModal(true)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-all shadow-sm ${
                    isTrialExhausted
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20'
                      : isDarkMode
                      ? 'bg-slate-900 border-slate-700 text-slate-200 hover:border-indigo-500'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-indigo-400'
                  }`}
                  title="Free Trial Usage. Click to view subscription plans."
                >
                  <div className="flex items-center gap-1.5">
                    {isTrialExhausted ? (
                      <Lock className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                    ) : (
                      <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    )}
                    <span>
                      {isTrialExhausted ? (
                        <span className="font-extrabold text-rose-500">Trial: 0/{trialLimit} left (Limit Reached)</span>
                      ) : (
                        <span>Trial: <strong className="text-indigo-600 dark:text-indigo-400">{Math.max(0, trialLimit - trialUses)}</strong>/{trialLimit} uses left</span>
                      )}
                    </span>
                  </div>

                  {/* Mini step indicators */}
                  <div className="flex items-center gap-1" title={`${trialUses} of ${trialLimit} free trial uses used`}>
                    {[0, 1, 2].map((idx) => (
                      <span
                        key={idx}
                        className={`w-1.5 h-1.5 rounded-full transition-all ${
                          idx < trialUses
                            ? isTrialExhausted ? 'bg-rose-500' : 'bg-amber-500'
                            : isDarkMode ? 'bg-slate-700' : 'bg-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Upgrade & Pay Button */}
                <button
                  id="header-upgrade-btn"
                  onClick={() => setShowCheckoutModal(true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-indigo-800 hover:from-indigo-500 hover:to-indigo-600 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-indigo-600/30 active:scale-95 transition-all"
                  title="Upgrade to Pro: Pay $49 USD or ₦30,000 NGN/month"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Pay to Upgrade</span>
                  <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded font-black tracking-tight">
                    $49 / ₦30k
                  </span>
                </button>
              </div>
            )}

            {/* Display Currency Selector */}
            <div className="flex items-center">
              <label htmlFor="display-currency-select" className="sr-only">
                Display Currency
              </label>
              <select
                id="display-currency-select"
                aria-label="Display Currency"
                value={displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value as SupportedCurrency)}
                className={`text-xs font-extrabold px-3 py-2 rounded-xl border focus:outline-none transition-all cursor-pointer shadow-sm ${
                  isDarkMode
                    ? 'border-slate-700 bg-slate-900/90 text-white hover:border-slate-600'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'
                }`}
                title="Display currency symbol across KPIs, charts, PDF export, and AI Advisor"
              >
                {(Object.keys(CURRENCY_META) as SupportedCurrency[]).map((code) => (
                  <option key={code} value={code}>
                    {CURRENCY_META[code].label}
                  </option>
                ))}
              </select>
            </div>

            {/* Generate PDF Executive Report Button */}
            <button
              onClick={handleExportPDF}
              disabled={isExportingPDF || records.length === 0}
              className={`flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider px-3.5 py-2 rounded-xl border transition-all shadow-sm active:scale-95 disabled:opacity-50 ${
                isDarkMode 
                  ? 'border-slate-700 bg-slate-900/90 text-white hover:bg-slate-800 hover:border-slate-600' 
                  : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50 hover:border-slate-300'
              }`}
              title="Export current KPIs, forecasts, and auditor insights as a shareable executive PDF"
            >
              {isExportingPDF ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                  <span>Generating PDF...</span>
                </>
              ) : (
                <>
                  <FileText className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Generate Report</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5 p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50">
              <button
                onClick={() => setIsDarkMode(false)}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${!isDarkMode ? 'bg-white text-[#001F3F] shadow-sm' : 'text-slate-400 hover:text-white'}`}
              >
                Light
              </button>
              <button
                onClick={() => setIsDarkMode(true)}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${isDarkMode ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-[#001F3F]'}`}
              >
                Dark
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-10 space-y-10">
        {/* Prominent Landing Demo Bar (never consumes trial uses or requires payment) */}
        <section
          aria-label="Quick Start Sample Data"
          className={`p-5 sm:p-6 rounded-3xl border flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${
            isDarkMode
              ? 'bg-slate-900/60 border-slate-800'
              : 'bg-white border-slate-200 shadow-sm'
          }`}
        >
          <div className="space-y-1">
            <h2 className={`text-base sm:text-lg font-extrabold tracking-tight ${isDarkMode ? 'text-white' : 'text-[#001F3F]'}`}>
              Explore Interactive Revenue Analytics &amp; Forecasting
            </h2>
            <p className="text-xs opacity-70 font-medium max-w-2xl">
              Upload your own CSV ledger below or jump straight into a built-in financial dataset—no payment or trial credit required.
            </p>
          </div>
          <button
            id="try-sample-data-btn"
            type="button"
            onClick={() => handleTrySampleData(0)}
            className="w-full md:w-auto px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-indigo-600/25 active:scale-95 transition-all flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>Try with sample data</span>
          </button>
        </section>

        {/* Quick Upgrade Callout Strip (Click to Pay anytime) */}
        {!isSubscribed && !showPaywall && (
          <div className={`p-4 sm:p-5 rounded-2xl border transition-all flex flex-col sm:flex-row items-center justify-between gap-4 ${
            isDarkMode
              ? 'bg-gradient-to-r from-indigo-950/40 via-slate-900 to-slate-900 border-indigo-500/30'
              : 'bg-gradient-to-r from-indigo-50/80 via-white to-white border-indigo-200 shadow-sm'
          }`}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <CreditCard className="w-5 h-5 text-indigo-500" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-indigo-500">Pro Plan Available</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold">
                    $49 USD / ₦30,000 NGN
                  </span>
                </div>
                <p className="text-xs opacity-75 mt-0.5 font-medium">
                  {Math.max(0, trialLimit - trialUses)} free trial audits remaining. Upgrade now for unlimited forecasting, PDF exports, and AI analysis.
                </p>
              </div>
            </div>

            <button
              id="banner-pay-btn"
              onClick={() => setShowCheckoutModal(true)}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider shadow-md shadow-indigo-600/20 active:scale-95 transition-all flex items-center justify-center gap-2 shrink-0"
            >
              <CreditCard className="w-4 h-4" />
              <span>Pay to Upgrade</span>
            </button>
          </div>
        )}

        {/* Paywall Overlay Banner shown ONLY when server reports trial is exhausted and user has no active subscription */}
        {showPaywall && (
          <section id="paywall-overlay" className={`p-8 rounded-3xl border-2 transition-all relative overflow-hidden ${
            isDarkMode 
              ? 'bg-gradient-to-b from-indigo-950/40 via-slate-900 to-slate-900 border-indigo-500/40 shadow-2xl shadow-indigo-950/50' 
              : 'bg-gradient-to-b from-indigo-50/70 via-white to-white border-indigo-300 shadow-xl shadow-indigo-100'
          }`}>
            <div className="max-w-4xl mx-auto space-y-8">
              {/* Badge & Heading */}
              <div className="text-center space-y-3">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs font-black uppercase tracking-wider">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Free Trial Limit Reached ({trialLimit} of {trialLimit} Uses Used)</span>
                </div>
                <h2 className={`text-2xl sm:text-3xl font-black tracking-tight ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                  Upgrade to Pro to Continue Your Financial Intelligence
                </h2>
                <p className="text-sm max-w-2xl mx-auto opacity-75 font-medium leading-relaxed">
                  You have completed all 3 complimentary dataset audits. Upgrade to Revenue Intelligence Pro for unlimited dataset imports, multi-period statistical forecasts, automated executive PDF reports, and AI financial queries.
                </p>
              </div>

              {/* Currency Selector ($49 USD or ₦30,000 NGN) */}
              <div className="space-y-3">
                <label className="block text-center text-xs font-bold uppercase tracking-wider opacity-60">
                  Select Billing Currency
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl mx-auto">
                  {/* USD Plan */}
                  <button
                    type="button"
                    id="currency-usd-btn"
                    onClick={() => setSelectedCurrency('USD')}
                    className={`p-5 rounded-2xl border-2 text-left transition-all relative ${
                      selectedCurrency === 'USD'
                        ? 'border-indigo-600 bg-indigo-500/10 shadow-md ring-2 ring-indigo-500/30'
                        : isDarkMode
                        ? 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {selectedCurrency === 'USD' && (
                      <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">
                        ✓
                      </span>
                    )}
                    <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-500">
                      United States Dollar (USD)
                    </div>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-3xl font-black">$49</span>
                      <span className="text-xs opacity-60 font-semibold">/ month</span>
                    </div>
                    <p className="mt-2 text-xs opacity-70">
                      Standard international billing. Accepts cards & international wallets.
                    </p>
                  </button>

                  {/* NGN Plan */}
                  <button
                    type="button"
                    id="currency-ngn-btn"
                    onClick={() => setSelectedCurrency('NGN')}
                    className={`p-5 rounded-2xl border-2 text-left transition-all relative ${
                      selectedCurrency === 'NGN'
                        ? 'border-indigo-600 bg-indigo-500/10 shadow-md ring-2 ring-indigo-500/30'
                        : isDarkMode
                        ? 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {selectedCurrency === 'NGN' && (
                      <span className="absolute top-3 right-3 w-5 h-5 rounded-full bg-indigo-600 text-white flex items-center justify-center text-xs font-bold">
                        ✓
                      </span>
                    )}
                    <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-500">
                      Nigerian Naira (NGN)
                    </div>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-3xl font-black">₦30,000</span>
                      <span className="text-xs opacity-60 font-semibold">/ month</span>
                    </div>
                    <p className="mt-2 text-xs opacity-70">
                      Local Nigerian pricing. Accepts Nigerian Cards, Bank Transfer & USSD.
                    </p>
                  </button>
                </div>
              </div>

              {/* Billing Info Inputs (Keyed by Email in Firestore) */}
              <div className="max-w-xl mx-auto space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold uppercase tracking-wider opacity-70">
                        Subscriber Email <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] text-indigo-500 font-semibold">
                        (Account Key)
                      </span>
                    </div>
                    <input
                      id="billing-email-input"
                      type="email"
                      required
                      value={billingEmail}
                      onChange={(e) => {
                        setBillingEmail(e.target.value);
                        try {
                          localStorage.setItem('revenue_calculator_subscriber_email', e.target.value);
                        } catch {}
                      }}
                      placeholder="you@company.com"
                      className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ${
                        isDarkMode 
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-indigo-500' 
                          : 'bg-white border-slate-300 text-slate-900 focus:border-indigo-500'
                      }`}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider opacity-70">
                      Subscriber Name
                    </label>
                    <input
                      id="billing-name-input"
                      type="text"
                      value={billingName}
                      onChange={(e) => setBillingName(e.target.value)}
                      placeholder="Full Name / Company"
                      className={`w-full px-4 py-2.5 rounded-xl border text-sm font-medium transition-all ${
                        isDarkMode 
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-indigo-500' 
                          : 'bg-white border-slate-300 text-slate-900 focus:border-indigo-500'
                      }`}
                    />
                  </div>
                </div>

                {/* Returning Subscriber Firestore Verification Option */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] opacity-60 font-medium text-center sm:text-left">
                    Already paid? Check your email's subscription status:
                  </span>
                  <button
                    type="button"
                    id="check-firestore-status-btn"
                    disabled={isCheckingSubscription}
                    onClick={() => checkFirestoreSubscription(billingEmail)}
                    className="shrink-0 px-3 py-1.5 rounded-lg border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 text-xs font-bold transition-all disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isCheckingSubscription ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Checking subscription...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Verify Email Status</span>
                      </>
                    )}
                  </button>
                </div>

                {subscriptionCheckMessage && (
                  <div className={`p-3 rounded-xl text-xs font-medium border ${
                    subscriptionCheckMessage.includes('confirmed') || subscriptionCheckMessage.includes('Active')
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-500'
                  }`}>
                    {subscriptionCheckMessage}
                  </div>
                )}
              </div>

              {/* Server Verification & Error Feedback */}
              {isVerifying && (
                <div className="max-w-xl mx-auto p-4 rounded-xl border border-indigo-500/40 bg-indigo-500/10 flex items-center gap-3 text-indigo-400">
                  <Loader2 className="w-5 h-5 animate-spin shrink-0 text-indigo-500" />
                  <div className="text-xs">
                    <p className="font-bold">Verifying payment with Flutterwave...</p>
                    <p className="opacity-80">Confirming transaction and activating your subscription.</p>
                  </div>
                </div>
              )}

              {verificationSuccess && (
                <div className="max-w-xl mx-auto p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center gap-3 text-emerald-500">
                  <Check className="w-5 h-5 shrink-0 text-emerald-500" />
                  <div className="text-xs">
                    <p className="font-bold">Payment Confirmed &amp; Subscription Activated!</p>
                    <p className="opacity-80">Full Pro access unlocked for 30 days. You now have unlimited access.</p>
                  </div>
                </div>
              )}

              {verificationError && (
                <div className="max-w-xl mx-auto p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 flex items-center gap-3 text-rose-500">
                  <AlertCircle className="w-5 h-5 shrink-0 text-rose-500" />
                  <div className="text-xs">
                    <p className="font-bold">Server Verification Failed</p>
                    <p className="opacity-80">{verificationError}</p>
                  </div>
                </div>
              )}

              {paymentError && (
                <div className="max-w-xl mx-auto p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex items-center gap-3 text-amber-500">
                  <AlertCircle className="w-5 h-5 shrink-0 text-amber-500" />
                  <div className="text-xs">
                    <p className="font-bold">Payment Error</p>
                    <p className="opacity-80">{paymentError}</p>
                  </div>
                </div>
              )}

              {/* Checkout Action Button */}
              <div className="max-w-xl mx-auto space-y-3">
                <button
                  type="button"
                  id="paywall-checkout-btn"
                  onClick={handleOpenFlutterwaveModal}
                  disabled={isVerifying}
                  className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-indigo-800 hover:from-indigo-500 hover:to-indigo-700 text-white font-black text-sm uppercase tracking-wider shadow-lg shadow-indigo-600/30 active:scale-98 transition-all flex items-center justify-center gap-2.5 disabled:opacity-50"
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Confirming Subscription...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span>Pay {selectedCurrency === 'NGN' ? '₦30,000 NGN' : '$49.00 USD'} with Flutterwave</span>
                    </>
                  )}
                </button>

                <p className={`text-xs text-center leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  By paying you agree to the{' '}
                  <a
                    href="/terms"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo('/terms');
                    }}
                    className="font-semibold underline underline-offset-2 text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                  >
                    Terms of Service
                  </a>{' '}
                  and{' '}
                  <a
                    href="/refund-policy"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo('/refund-policy');
                    }}
                    className="font-semibold underline underline-offset-2 text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                  >
                    Refund Policy
                  </a>
                  .
                </p>

                <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] opacity-60 font-semibold text-center">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    Payments by Flutterwave
                  </span>
                  <span>•</span>
                  <span>Account-Linked Access</span>
                  <span>•</span>
                  <span>30-Day Active Access</span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Dataset Loader / Dropzone */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* Main Upload Dropzone */}
          <div className={`lg:col-span-7 p-8 rounded-3xl border transition-all ${isDarkMode ? 'bg-slate-900/50 border-slate-800 hover:border-slate-700' : 'bg-white border-slate-200 shadow-sm hover:shadow-md'}`}>
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <div className="space-y-1">
                  <h2 className={`text-lg font-bold ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
                    Upload Your Financial Dataset
                  </h2>
                  <p className="text-xs opacity-60 font-medium">
                    Drag and drop your financial transactions CSV file below
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-bold uppercase px-2.5 py-1 rounded-full ${isDarkMode ? 'bg-white/10 text-white' : 'bg-slate-100 text-slate-800'}`}>
                    Active: {datasetName}
                  </span>
                </div>
              </div>

              {/* Visual Dropzone */}
              <div 
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${isDarkMode ? 'border-slate-800 hover:border-slate-600 bg-slate-950/40 hover:bg-slate-950/80' : 'border-slate-200 hover:border-slate-400 bg-slate-50 hover:bg-slate-100/50'}`}
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileUpload} 
                  accept=".csv" 
                  className="hidden" 
                />
                <div className="flex flex-col items-center justify-center space-y-4">
                  <div className={`p-4 rounded-full ${isDarkMode ? 'bg-slate-900 text-white' : 'bg-white text-slate-800 shadow-sm'}`}>
                    <Upload className="w-6 h-6 text-indigo-500 animate-bounce" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold">Click to browse or drop your CSV file here</p>
                    <p className="text-xs opacity-60">Supports Date, Amount, Product, Client, Status and Method columns</p>
                  </div>
                </div>
              </div>

              {/* Upload Error Notice */}
              {uploadError && (
                <div className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                  isDarkMode
                    ? 'bg-rose-950/30 border-rose-500/40 text-rose-300'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}>
                  <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {/* Step 2: Column Mapping Confirmation Step before analysis runs */}
              {pendingUpload ? (
                <div className={`p-6 rounded-2xl border space-y-4 animate-fadeIn ${isDarkMode ? 'bg-slate-950/80 border-indigo-500/40' : 'bg-slate-50 border-indigo-200'}`}>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <Sliders className="w-4 h-4 text-indigo-500" />
                        Confirm Column Mapping
                      </h3>
                      <p className="text-xs opacity-70">
                        File: <span className="font-bold">{pendingUpload.fileName}</span> ({pendingUpload.rawLines.length - 1} data rows). Review and adjust detected fields before running analysis.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-1">
                    {([
                      { key: 'dateCol', label: 'Date Column (Required)' },
                      { key: 'amountCol', label: 'Amount / Revenue (Required)' },
                      { key: 'statusCol', label: 'Status Column' },
                      { key: 'customerCol', label: 'Customer / Client' },
                      { key: 'categoryCol', label: 'Category / Product' },
                      { key: 'paymentMethodCol', label: 'Payment Method / Platform' },
                    ] as const).map(({ key, label }) => (
                      <div key={key} className="space-y-1.5">
                        <label className="text-[10px] font-extrabold uppercase tracking-widest opacity-60">
                          {label}
                        </label>
                        <select
                          value={pendingUpload.draftMapping[key]}
                          onChange={(e) =>
                            setPendingUpload((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    draftMapping: {
                                      ...prev.draftMapping,
                                      [key]: e.target.value,
                                    },
                                  }
                                : null
                            )
                          }
                          className={`w-full text-xs font-semibold p-2.5 rounded-xl border focus:outline-none transition-all ${isDarkMode ? 'bg-slate-900 border-slate-800 text-white focus:border-indigo-500' : 'bg-white border-slate-200 text-slate-800 focus:border-indigo-500 shadow-sm'}`}
                        >
                          <option value="">-- Unmapped --</option>
                          {pendingUpload.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  {/* Ambiguous Date Format Notice & Switch inside confirmation step */}
                  {pendingUpload.draftMapping.dateCol && pendingDateAnalysis.isAmbiguous && (
                    <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      isDarkMode
                        ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}>
                      <div className="flex items-start gap-2">
                        <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          Ambiguous dates detected in <strong>{pendingUpload.draftMapping.dateCol}</strong> (e.g. 05/02/2026). Assumed format:{' '}
                          <strong>{pendingActiveDateOrder === 'DMY' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'}</strong>.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingUpload((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  dateOrderOverride:
                                    pendingActiveDateOrder === 'DMY' ? 'MDY' : 'DMY',
                                }
                              : null
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border shrink-0 transition-all ${
                          isDarkMode
                            ? 'border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200'
                            : 'border-amber-300 bg-white hover:bg-amber-100/60 text-amber-900'
                        }`}
                      >
                        Switch to {pendingActiveDateOrder === 'DMY' ? 'MM/DD' : 'DD/MM'}
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPendingUpload(null);
                        setUploadError('');
                      }}
                      className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                        isDarkMode
                          ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmPendingUpload}
                      disabled={isConfirmingUpload || !pendingUpload.draftMapping.dateCol || !pendingUpload.draftMapping.amountCol}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                    >
                      {isConfirmingUpload ? 'Verifying Access...' : 'Confirm Mapping & Run Analysis'}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Import Summary Banner after upload */}
                  {hasUploadedDataset && (
                    <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      parseResult.skippedCount > 0
                        ? isDarkMode
                          ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                        : isDarkMode
                        ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}>
                      <div className="flex items-start gap-2.5">
                        <Info className={`w-4 h-4 shrink-0 mt-0.5 ${parseResult.skippedCount > 0 ? 'text-amber-500' : 'text-emerald-500'}`} />
                        <span className="font-semibold tabular-nums">
                          {parseResult.importedCount} of {parseResult.totalRows} rows imported. {parseResult.skippedCount} skipped (invalid date: {parseResult.invalidDateCount}, invalid amount: {parseResult.invalidAmountCount}{parseResult.ambiguousAmountCount > 0 ? `, ambiguous amount: ${parseResult.ambiguousAmountCount}` : ''})
                        </span>
                      </div>
                      {parseResult.skippedCount > 0 && (
                        <button
                          type="button"
                          onClick={handleDownloadSkippedCSV}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold border shrink-0 transition-all ${
                            isDarkMode
                              ? 'border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200'
                              : 'border-amber-300 bg-white hover:bg-amber-100/70 text-amber-900'
                          }`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download skipped rows CSV</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Ambiguous Date Format Notice with Toggle */}
                  {dateColumnAnalysis.isAmbiguous && (
                    <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      isDarkMode
                        ? 'bg-indigo-950/25 border-indigo-500/30 text-indigo-200'
                        : 'bg-indigo-50 border-indigo-200 text-indigo-900'
                    }`}>
                      <div className="flex items-start gap-2">
                        <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                        <span>
                          Ambiguous date format in <strong>{mapping.dateCol}</strong>. Assumed{' '}
                          <strong>{activeDateOrder === 'DMY' ? 'DD/MM/YYYY' : 'MM/DD/YYYY'}</strong>.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDateOrderOverride(activeDateOrder === 'DMY' ? 'MDY' : 'DMY')}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border shrink-0 transition-all ${
                          isDarkMode
                            ? 'border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-200'
                            : 'border-indigo-300 bg-white hover:bg-indigo-100/60 text-indigo-900'
                        }`}
                      >
                        Switch to {activeDateOrder === 'DMY' ? 'MM/DD' : 'DD/MM'}
                      </button>
                    </div>
                  )}

                  {/* Duplicate Rows Warning + Checkbox */}
                  {parseResult.duplicateCount > 0 && (
                    <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                      isDarkMode
                        ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}>
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        <span>
                          <strong>{parseResult.duplicateCount}</strong> exact duplicate {parseResult.duplicateCount === 1 ? 'row' : 'rows'} detected (same date, amount, customer, and category).
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 font-bold cursor-pointer shrink-0 select-none">
                        <input
                          type="checkbox"
                          checked={removeDuplicates}
                          onChange={(e) => setRemoveDuplicates(e.target.checked)}
                          className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                        />
                        <span>Remove duplicates</span>
                      </label>
                    </div>
                  )}

                  {/* Row parsing indicator & column configuration trigger */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pt-2">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-5 h-5 text-indigo-500" />
                      <span className="text-xs font-bold">
                        Successfully parsed <span className="text-indigo-500 font-extrabold">{records.length}</span> transaction records.
                      </span>
                    </div>
                    <button
                      onClick={() => setShowMappingEditor(!showMappingEditor)}
                      className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 px-3.5 py-2 border rounded-xl transition-all ${isDarkMode ? 'border-slate-800 hover:border-slate-700 bg-slate-950/40 text-slate-300' : 'border-slate-200 hover:bg-slate-50 text-slate-700 shadow-sm'}`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      {showMappingEditor ? 'Hide Column Mapping' : 'Configure Column Mapping'}
                    </button>
                  </div>

                  {/* Column Mapping Configuration Editor */}
                  {showMappingEditor && (
                    <div className={`p-6 rounded-2xl border space-y-4 animate-fadeIn ${isDarkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold flex items-center gap-2">
                          <Sliders className="w-4 h-4 text-indigo-500" />
                          Configure Dataset Columns
                        </h3>
                        <p className="text-xs opacity-60">If auto-detection made an error, map your specific file headers below.</p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 pt-2">
                        {([
                          { key: 'dateCol', label: 'Date Column' },
                          { key: 'amountCol', label: 'Amount / Revenue' },
                          { key: 'statusCol', label: 'Status Column' },
                          { key: 'customerCol', label: 'Customer / Client' },
                          { key: 'categoryCol', label: 'Category / Product' },
                          { key: 'paymentMethodCol', label: 'Payment Method / Platform' },
                        ] as const).map(({ key, label }) => (
                          <div key={key} className="space-y-1.5">
                            <label className="text-[10px] font-extrabold uppercase tracking-widest opacity-60">
                              {label}
                            </label>
                            <select
                              value={mapping[key]}
                              onChange={(e) => setMapping(prev => ({ ...prev, [key]: e.target.value }))}
                              className={`w-full text-xs font-semibold p-2.5 rounded-xl border focus:outline-none transition-all ${isDarkMode ? 'bg-slate-900 border-slate-800 text-white focus:border-indigo-500' : 'bg-white border-slate-200 text-slate-800 focus:border-indigo-500 shadow-sm'}`}
                            >
                              <option value="">-- Unmapped --</option>
                              {headers.map(h => (
                                <option key={h} value={h}>{h}</option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Sample Dataset Presets */}
          <div className="lg:col-span-5 space-y-4">
            <div className="space-y-1">
              <h2 className={`text-md font-extrabold uppercase tracking-wider ${isDarkMode ? 'text-white' : 'text-slate-800'}`}>
                Or Load a Sample Model
              </h2>
              <p className="text-xs opacity-60">Instantly experience full features with preset datasets</p>
            </div>

            <div className="space-y-3">
              {sampleDatasets.map((sample, idx) => {
                const isActive = datasetName === sample.name;
                return (
                  <button
                    key={sample.name}
                    onClick={() => loadSample(idx)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all flex items-start gap-4 group ${isActive ? (isDarkMode ? 'bg-indigo-950/40 border-indigo-500' : 'bg-indigo-50/50 border-indigo-200 shadow-sm') : (isDarkMode ? 'bg-slate-900/40 border-slate-800 hover:border-slate-700 hover:bg-slate-900/70' : 'bg-white border-slate-200 hover:border-slate-300 shadow-sm hover:shadow')}`}
                  >
                    <div className={`p-3 rounded-xl transition-all ${isActive ? 'bg-indigo-500 text-white' : (isDarkMode ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600')}`}>
                      {sample.icon === 'Layers' && <Sparkles className="w-5 h-5" />}
                      {sample.icon === 'ShoppingBag' && <ShoppingBag className="w-5 h-5" />}
                      {sample.icon === 'Briefcase' && <Sliders className="w-5 h-5" />}
                    </div>
                    <div className="space-y-1 flex-1">
                      <div className="flex justify-between items-center">
                        <h4 className="text-xs font-extrabold tracking-tight group-hover:text-indigo-500 transition-colors">
                          {sample.name}
                        </h4>
                        {isActive && <Check className="w-4 h-4 text-indigo-500" />}
                      </div>
                      <p className="text-[11px] leading-relaxed opacity-60 font-medium">
                        {sample.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* KPI Dashboard Component (Metrics + Recharts Line & Bar Charts) */}
        <KPIDashboard
          metrics={metrics}
          monthlyData={monthlyData}
          categoryData={categoryData}
          records={records}
          datasetName={datasetName}
          isDarkMode={isDarkMode}
          currencySymbol={currencySymbol}
          currencyCode={displayCurrency}
          onUploadClick={() => fileInputRef.current?.click()}
        />

        {/* Statistical Revenue Forecast & Prediction Engine */}
        <section className={`p-8 rounded-3xl border ${isDarkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            
            {/* Control Parameters & Statistical Model Indicators */}
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="p-1.5 bg-indigo-500/10 text-indigo-500 rounded-lg">
                    <LucideLineChart className="w-4 h-4" />
                  </div>
                  <h3 className="text-md font-bold">Statistical Revenue Forecast</h3>
                  {forecastResult.summary.isAvailable && forecastResult.summary.isLowConfidence && (
                    <span className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                      isDarkMode
                        ? 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                        : 'bg-amber-50 border-amber-300 text-amber-800'
                    }`}>
                      Low confidence: limited history
                    </span>
                  )}
                </div>
                <p className="text-xs opacity-60 leading-relaxed">
                  Data-driven statistical projection fitted directly to your monthly transaction series using trend regression, seasonal adjustment, and prediction confidence intervals.
                </p>
              </div>

              {forecastResult.summary.isAvailable ? (
                <>
                  <div className="space-y-5">
                    {/* Horizon slider */}
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="opacity-60 uppercase tracking-wider">Forecast Horizon</span>
                        <span className="text-indigo-500 font-extrabold">{forecastHorizon} Months</span>
                      </div>
                      <input 
                        type="range"
                        min="3"
                        max="36"
                        step="3"
                        value={forecastHorizon}
                        onChange={(e) => setForecastHorizon(Number(e.target.value))}
                        className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-800 accent-indigo-500"
                      />
                      <div className="flex justify-between text-[10px] opacity-40 font-semibold">
                        <span>3 mo</span>
                        <span>12 mo</span>
                        <span>24 mo</span>
                        <span>36 mo</span>
                      </div>
                    </div>

                    {/* Confidence Level Selector */}
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="opacity-60 uppercase tracking-wider">Prediction Band Interval</span>
                        <span className="text-indigo-500 font-extrabold">{confidenceZ === 1.645 ? '90% Confidence (±1.65σ)' : '95% Confidence (±1.96σ)'}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConfidenceZ(1.645)}
                          className={`py-2 px-3 text-xs font-bold rounded-xl border transition-all ${confidenceZ === 1.645 ? 'bg-indigo-500/15 border-indigo-500 text-indigo-500' : (isDarkMode ? 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100')}`}
                        >
                          90% Interval
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfidenceZ(1.96)}
                          className={`py-2 px-3 text-xs font-bold rounded-xl border transition-all ${confidenceZ === 1.96 ? 'bg-indigo-500/15 border-indigo-500 text-indigo-500' : (isDarkMode ? 'bg-slate-950/50 border-slate-800 text-slate-400 hover:border-slate-700' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100')}`}
                        >
                          95% Interval
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Statistical forecast summary cards */}
                  <div className={`p-5 rounded-2xl border space-y-3 ${isDarkMode ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-100'}`}>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] font-extrabold uppercase tracking-widest opacity-60">
                        Projected Month {forecastHorizon} Run-Rate
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-500">
                        {forecastResult.summary.modelType}
                      </span>
                    </div>

                    {forecastResult.summary.isLowConfidence && (
                      <div className={`px-3 py-2 rounded-xl border text-[11px] font-bold flex items-center gap-2 ${
                        isDarkMode
                          ? 'bg-amber-950/30 border-amber-500/30 text-amber-300'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}>
                        <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>Low confidence: limited history ({forecastResult.summary.sampleCount} months)</span>
                      </div>
                    )}
                    
                    <div className="text-2xl font-black tracking-tight text-indigo-500 tabular-nums">
                      {currencySymbol}{forecastResult.summary.horizonFinalProjected.toLocaleString()}
                    </div>

                    <div className="text-[11px] font-medium opacity-80 flex flex-wrap items-center gap-1.5 tabular-nums">
                      <span>Confidence range:</span>
                      <span className={`font-bold ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                        {currencySymbol}{forecastResult.summary.horizonFinalLower.toLocaleString()} – {currencySymbol}{forecastResult.summary.horizonFinalUpper.toLocaleString()}
                      </span>
                    </div>

                    <div className={`pt-2 border-t grid ${forecastResult.summary.rSquared !== null && forecastResult.summary.sampleCount >= 6 ? 'grid-cols-2' : 'grid-cols-1'} gap-2 text-[10px]`}>
                      <div>
                        <span className="opacity-50 block">Historical Trajectory</span>
                        <span className={`font-bold tabular-nums ${forecastResult.summary.monthlyGrowthDelta >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                          {forecastResult.summary.monthlyGrowthDelta >= 0 ? '+' : '-'}{currencySymbol}{Math.abs(forecastResult.summary.monthlyGrowthDelta).toLocaleString()}/mo
                        </span>
                      </div>
                      {forecastResult.summary.rSquared !== null && forecastResult.summary.sampleCount >= 6 && (
                        <div>
                          <span className="opacity-50 block">Model R² Variance</span>
                          <span className="font-bold text-indigo-400 tabular-nums">
                            {(forecastResult.summary.rSquared * 100).toFixed(0)}% fit (±{currencySymbol}{forecastResult.summary.rmse.toLocaleString()} RMSE)
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className={`p-5 rounded-2xl border space-y-2 ${isDarkMode ? 'bg-slate-950/60 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                  <div className="flex items-center gap-2 text-amber-500 font-bold text-xs">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>Forecasts need at least 6 months of history.</span>
                  </div>
                  <p className="text-xs opacity-70">
                    Currently detected {monthlyData.length} month{monthlyData.length === 1 ? '' : 's'} of transaction history. Upload a dataset spanning 6 or more months to unlock projections and R² model diagnostics.
                  </p>
                </div>
              )}
            </div>

            {/* Statistical Projection & Confidence Band Chart */}
            <div className="lg:col-span-7 flex flex-col justify-between">
              {forecastResult.summary.isAvailable && forecastResult.dataPoints.length > 0 ? (
                <>
                  {/* Chart container */}
                  <div className="h-[280px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={forecastResult.dataPoints} margin={{ top: 10, right: 15, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="ciBandGradient" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#6366f1" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#6366f1" stopOpacity={0.08} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'} />
                        <XAxis 
                          dataKey="name" 
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 9, fill: isDarkMode ? '#94a3b8' : '#64748b' }}
                        />
                        <YAxis 
                          axisLine={false}
                          tickLine={false}
                          tick={{ fontSize: 9, fill: isDarkMode ? '#94a3b8' : '#64748b' }}
                          tickFormatter={(val: number) =>
                            Math.abs(val) >= 1000
                              ? `${currencySymbol}${(val / 1000).toFixed(0)}k`
                              : `${currencySymbol}${val.toLocaleString()}`
                          }
                        />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: isDarkMode ? '#090d16' : '#ffffff',
                            borderColor: isDarkMode ? '#1e293b' : '#e2e8f0',
                            borderRadius: '14px',
                            fontSize: '11px',
                            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3)',
                            padding: '10px 14px'
                          }}
                          formatter={(val: any, name: string, item: any) => {
                            if (name === 'ciRange' || name === 'Confidence Interval Band') {
                              const p = item.payload;
                              if (p.lowerBound !== null && p.upperBound !== null && p.type === 'Forecast') {
                                return [`${currencySymbol}${p.lowerBound.toLocaleString()} – ${currencySymbol}${p.upperBound.toLocaleString()}`, `${confidenceZ === 1.645 ? '90%' : '95%'} Confidence Band`];
                              }
                              return null;
                            }
                            if (val === null || val === undefined) return null;
                            return [`${currencySymbol}${Number(val).toLocaleString()}`, name];
                          }}
                        />

                        {/* Shaded Confidence Band around forecast */}
                        <Area 
                          type="monotone" 
                          dataKey="ciRange" 
                          stroke="none" 
                          fill="url(#ciBandGradient)" 
                          name="Confidence Interval Band"
                          connectNulls={false}
                        />

                        {/* Historical Actual Line */}
                        <Line 
                          type="monotone" 
                          dataKey="actualRevenue" 
                          stroke={isDarkMode ? '#ffffff' : '#0f172a'} 
                          strokeWidth={2.5} 
                          dot={{ r: 3, fill: isDarkMode ? '#ffffff' : '#0f172a' }} 
                          activeDot={{ r: 5 }}
                          name="Historical Actual"
                          connectNulls={false}
                        />

                        {/* Projected Statistical Forecast Line */}
                        <Line 
                          type="monotone" 
                          dataKey="projectedRevenue" 
                          stroke="#6366f1" 
                          strokeWidth={2.5} 
                          strokeDasharray="4 4"
                          dot={{ r: 3, fill: '#6366f1' }} 
                          activeDot={{ r: 5 }}
                          name="Statistical Forecast"
                          connectNulls={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Chart Legend Indicators */}
                  <div className="flex flex-wrap items-center justify-center gap-5 mt-3 text-[11px] font-bold">
                    <div className="flex items-center gap-2">
                      <div className={`w-3 h-0.5 ${isDarkMode ? 'bg-white' : 'bg-slate-900'} rounded-full`} />
                      <span className="opacity-70">Historical Actual</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-0.5 border-t-2 border-dashed border-indigo-500" />
                      <span className="text-indigo-500">Projected Forecast</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-2 bg-indigo-500/25 rounded-sm" />
                      <span className="opacity-70">{confidenceZ === 1.645 ? '90%' : '95%'} Confidence Band</span>
                    </div>
                  </div>

                  {/* Plain English Basis Explanation (Below Chart) */}
                  <div className={`mt-4 p-3.5 rounded-2xl border flex items-start gap-2.5 ${isDarkMode ? 'bg-slate-950/40 border-slate-800/80 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                    <Info className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                    <p className="text-xs font-medium leading-relaxed">
                      <span className="font-extrabold text-indigo-400 mr-1">Forecast Basis:</span>
                      {forecastResult.summary.plainEnglishExplanation}
                    </p>
                  </div>
                </>
              ) : (
                <div className={`h-[280px] w-full flex flex-col items-center justify-center text-center p-6 border-2 border-dashed rounded-2xl space-y-2 ${
                  isDarkMode ? 'border-slate-800 text-slate-300' : 'border-slate-200 text-slate-700'
                }`}>
                  <LucideLineChart className="w-7 h-7 text-indigo-500/60" />
                  <p className="text-sm font-bold">Forecasts need at least 6 months of history.</p>
                  <p className="text-xs opacity-60 max-w-md">
                    {monthlyData.length} month{monthlyData.length === 1 ? '' : 's'} detected in the active dataset.
                  </p>
                </div>
              )}
            </div>

          </div>
        </section>

        {/* AI Financial Auditor & Assistant */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Statistical Anomaly Detection & Auditor Highlights List */}
          <div className={`lg:col-span-6 p-8 rounded-3xl border space-y-6 flex flex-col justify-between ${isDarkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-1">
                  <h3 className="text-md font-bold flex items-center gap-2 text-indigo-500">
                    <Sparkles className="w-5 h-5" />
                    Adaptive Statistical Insights & Anomaly Detection
                  </h3>
                  <p className="text-xs opacity-60">Concentration risk, product dependence, and statistical deviation checks</p>
                </div>
                {automatedInsights.length > 0 && (
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                    {automatedInsights.length} Insight{automatedInsights.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              <div className="space-y-3.5 max-h-[380px] overflow-y-auto pr-1">
                {automatedInsights.length > 0 ? (
                  automatedInsights.map((ins, i) => (
                    <div 
                      key={ins.id || i} 
                      className={`p-4 rounded-2xl border flex flex-col gap-3 transition-all ${
                        ins.type === 'warning' 
                          ? (isDarkMode ? 'bg-amber-950/20 border-amber-500/30' : 'bg-amber-50 border-amber-200') 
                          : ins.type === 'info'
                          ? (isDarkMode ? 'bg-indigo-950/20 border-indigo-500/30' : 'bg-indigo-50/70 border-indigo-200')
                          : (isDarkMode ? 'bg-emerald-950/20 border-emerald-500/30' : 'bg-emerald-50 border-emerald-200')
                      }`}
                    >
                      {/* Top title and badges */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div className={`p-1.5 rounded-lg mt-0.5 shrink-0 ${
                            ins.type === 'warning' 
                              ? 'bg-amber-500/10 text-amber-500' 
                              : ins.type === 'info'
                              ? 'bg-indigo-500/10 text-indigo-400'
                              : 'bg-emerald-500/10 text-emerald-500'
                          }`}>
                            <AlertCircle className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <h4 className="text-xs font-bold tracking-tight">{ins.title}</h4>
                              {ins.severity && (
                                <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                                  ins.severity === 'High'
                                    ? 'bg-rose-500/20 text-rose-500 border border-rose-500/30'
                                    : 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                                }`}>
                                  Severity: {ins.severity}
                                </span>
                              )}
                              {ins.zScore !== undefined && (
                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 ${
                                  ins.type === 'warning' && Math.abs(ins.zScore) >= 2.0 
                                    ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30' 
                                    : 'bg-indigo-500/15 text-indigo-500 dark:text-indigo-400 border border-indigo-500/30'
                                }`}>
                                  z-score {ins.zScore.toFixed(2)}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] leading-relaxed opacity-85 font-medium mt-1">{ins.desc}</p>
                          </div>
                        </div>

                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 opacity-70 bg-slate-200/50 dark:bg-slate-800/80">
                          Rank #{i + 1}
                        </span>
                      </div>

                      {/* Contributing Drivers Section */}
                      {ins.drivers && ins.drivers.items && ins.drivers.items.length > 0 && (
                        <div className={`p-2.5 rounded-xl border text-[10px] space-y-1.5 ${
                          isDarkMode ? 'bg-slate-950/60 border-slate-800/80' : 'bg-white/80 border-slate-200/80'
                        }`}>
                          <div className="flex items-center gap-1.5 font-bold opacity-75">
                            <Target className="w-3 h-3 text-indigo-400 shrink-0" />
                            <span>{ins.drivers.label}:</span>
                          </div>
                          <ul className="space-y-1 pl-4 list-disc opacity-90 font-medium">
                            {ins.drivers.items.map((item, idx) => (
                              <li key={idx} className="leading-snug">{item}</li>
                            ))}
                          </ul>
                          {ins.drivers.detail && (
                            <p className="text-[9px] opacity-60 pt-1 border-t border-slate-200/50 dark:border-slate-800/50">
                              {ins.drivers.detail}
                            </p>
                          )}
                        </div>
                      )}

                      {/* Statistical basis footer */}
                      {ins.statisticalBasis && (
                        <div className="text-[9px] opacity-60 font-semibold px-0.5">
                          <span>{ins.statisticalBasis}</span>
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="h-44 flex items-center justify-center border-2 border-dashed border-slate-800 rounded-2xl">
                    <p className="text-xs opacity-60">Load dataset to detect statistical anomalies</p>
                  </div>
                )}
              </div>
            </div>
            
            <div className="pt-2 text-[10px] opacity-50 flex items-center gap-1">
              <Info className="w-3 h-3 text-indigo-400" />
              <span>Anomalies dynamically calculated against current dataset mean, standard deviation, and IQR distributions.</span>
            </div>
          </div>

          {/* Interactive AI Financial Q&A Simulator */}
          <div className={`lg:col-span-6 p-8 rounded-3xl border flex flex-col justify-between space-y-6 ${isDarkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-md font-bold flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-indigo-500" />
                  Ask AI Financial Advisor
                </h3>
                <p className="text-xs opacity-60">Generate targeted mathematical and strategic feedback instantly grounded in your dataset</p>
              </div>

              {/* Free-text custom inquiry input */}
              <form 
                onSubmit={(e) => {
                  e.preventDefault();
                  if (customQuestion.trim() && !aiLoading) {
                    runAIQuestionAnalysis(customQuestion);
                  }
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={customQuestion}
                  onChange={(e) => setCustomQuestion(e.target.value)}
                  placeholder="Ask a custom question (e.g. Which tier had highest volume?)..."
                  disabled={aiLoading}
                  className={`w-full text-xs font-semibold px-3.5 py-2.5 rounded-xl border focus:outline-none transition-all ${
                    isDarkMode 
                      ? 'bg-slate-950/60 border-slate-800 focus:border-indigo-500 text-white placeholder:text-slate-500' 
                      : 'bg-slate-50 border-slate-200 focus:border-indigo-500 text-slate-900 placeholder:text-slate-400 shadow-sm'
                  }`}
                />
                <button
                  type="submit"
                  disabled={!customQuestion.trim() || aiLoading}
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 ${
                    customQuestion.trim() && !aiLoading
                      ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-500/20'
                      : 'bg-slate-800/40 text-slate-500 cursor-not-allowed border border-slate-800'
                  }`}
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Ask</span>
                </button>
              </form>

              {/* Sample questions selector */}
              <div className="flex flex-col gap-2">
                {[
                  "What is the breakdown of revenue and volume across payment methods?",
                  "When did peak performance occur and what does it indicate?",
                  "Analyze our overall leakage and cancellation risk.",
                  "Identify concentration risk within the top customer portfolio.",
                  "What is our estimated MRR and future run-rate parameters?"
                ].map((q) => {
                  const isSelected = selectedAIQuestion === q;
                  return (
                    <button
                      key={q}
                      disabled={aiLoading}
                      onClick={() => runAIQuestionAnalysis(q)}
                      className={`text-left text-xs font-semibold p-3 rounded-xl border flex items-center justify-between gap-4 transition-all ${
                        isSelected 
                          ? 'border-indigo-500 bg-indigo-500/10 text-indigo-500' 
                          : (isDarkMode ? 'bg-slate-950/40 border-slate-800 hover:border-slate-700' : 'bg-slate-50 border-slate-100 hover:bg-slate-100 shadow-sm')
                      }`}
                    >
                      <span>{q}</span>
                      <ChevronRight className="w-4 h-4 opacity-55" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Simulated response content */}
            <div className={`p-5 rounded-2xl border min-h-[120px] flex flex-col justify-center ${isDarkMode ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              {aiLoading ? (
                <div className="flex flex-col items-center justify-center py-6 space-y-2 text-indigo-400">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                  <span className="text-xs font-semibold">Auditing dataset & synthesizing field-grounded analysis...</span>
                </div>
              ) : aiResponse ? (
                <div className="space-y-3 animate-fadeIn">
                  {/* Status header & visible fallback indicator */}
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-[9px] font-extrabold uppercase tracking-widest text-indigo-500 flex items-center gap-1">
                      <Sparkles className="w-3 h-3" />
                      Grounded Financial Diagnostics
                    </span>
                    
                    {/* Visible Fallback / Live AI Badge */}
                    {aiResponse.groundedMetadata?.isFallback ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400">
                        <AlertCircle className="w-3 h-3 text-amber-500 shrink-0" />
                        <span>Deterministic Local Fallback</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
                        <Sparkles className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span>Live AI Analysis ({aiResponse.groundedMetadata?.model || 'Gemini'})</span>
                      </span>
                    )}
                  </div>

                  {/* Fallback Notice Banner */}
                  {aiResponse.groundedMetadata?.isFallback && (
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                      <Info className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                      <span><strong>Deterministic Engine:</strong> Live Gemini API offline/busy; response calculated deterministically from parsed data rows.</span>
                    </div>
                  )}

                  {/* AI response content (formatted Markdown, raw HTML disallowed by default) */}
                  <div className="text-xs leading-relaxed space-y-2.5">
                    <ReactMarkdown
                      components={{
                        h1: ({ children }) => (
                          <h3 className={`text-sm font-extrabold tracking-tight pt-1 ${isDarkMode ? 'text-white' : 'text-[#001F3F]'}`}>
                            {children}
                          </h3>
                        ),
                        h2: ({ children }) => (
                          <h4 className={`text-xs font-extrabold tracking-tight pt-1 ${isDarkMode ? 'text-white' : 'text-[#001F3F]'}`}>
                            {children}
                          </h4>
                        ),
                        h3: ({ children }) => (
                          <h5 className={`text-xs font-bold pt-0.5 ${isDarkMode ? 'text-slate-100' : 'text-slate-800'}`}>
                            {children}
                          </h5>
                        ),
                        h4: ({ children }) => (
                          <h6 className={`text-xs font-bold pt-0.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-800'}`}>
                            {children}
                          </h6>
                        ),
                        p: ({ children }) => (
                          <p className={`leading-relaxed font-medium ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                            {children}
                          </p>
                        ),
                        strong: ({ children }) => (
                          <strong className={`font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>
                            {children}
                          </strong>
                        ),
                        ul: ({ children }) => (
                          <ul className={`list-disc pl-5 space-y-1.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                            {children}
                          </ul>
                        ),
                        ol: ({ children }) => (
                          <ol className={`list-decimal pl-5 space-y-1.5 ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                            {children}
                          </ol>
                        ),
                        li: ({ children }) => <li className="leading-relaxed pl-0.5">{children}</li>,
                        hr: () => <hr className={`my-2 border-t ${isDarkMode ? 'border-slate-800' : 'border-slate-200'}`} />,
                        blockquote: ({ children }) => (
                          <blockquote className={`border-l-2 pl-3 italic ${isDarkMode ? 'border-indigo-500/60 text-slate-300' : 'border-indigo-400 text-slate-600'}`}>
                            {children}
                          </blockquote>
                        ),
                        code: ({ children }) => (
                          <code className={`px-1 py-0.5 rounded font-mono text-[11px] ${isDarkMode ? 'bg-slate-900 text-indigo-300' : 'bg-slate-200/70 text-indigo-700'}`}>
                            {children}
                          </code>
                        ),
                      }}
                    >
                      {aiResponse.text}
                    </ReactMarkdown>
                  </div>

                  {/* Grounding metadata tag */}
                  {aiResponse.groundedMetadata && (
                    <div className="flex items-center gap-1.5 pt-2 text-[10px] opacity-70 border-t border-slate-200/50 dark:border-slate-800/50 font-semibold text-indigo-400">
                      <Database className="w-3 h-3 shrink-0" />
                      <span>
                        Based on {aiResponse.groundedMetadata.recordCount} verified records (data as of {aiResponse.groundedMetadata.dateRange})
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center space-y-2 py-4">
                  <HelpCircle className="w-6 h-6 text-indigo-500/40 mx-auto" />
                  <p className="text-xs opacity-60 font-semibold">Select a preset or ask a custom question to see automated AI diagnostics report.</p>
                </div>
              )}
            </div>
          </div>

        </section>

        {/* Transaction Table Dataset Explorer */}
        <section className={`p-8 rounded-3xl border space-y-6 ${isDarkMode ? 'bg-slate-900/50 border-slate-800' : 'bg-white border-slate-200 shadow-sm'}`}>
          
          {/* Filters & search header */}
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
            <div className="space-y-1">
              <h3 className="text-md font-bold flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-indigo-500" />
                Raw Financial Transaction Explorer
              </h3>
              <p className="text-xs opacity-60">Full paginated explorer containing parsed metrics database</p>
            </div>

            {/* Inputs & Filters */}
            <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
              
              {/* Search bar */}
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search clients, category..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                  className={`w-full sm:w-[220px] text-xs font-semibold pl-9 pr-4 py-2.5 rounded-xl border focus:outline-none transition-all ${isDarkMode ? 'bg-slate-950 border-slate-800 focus:border-indigo-500' : 'bg-white border-slate-200 focus:border-indigo-500 shadow-sm'}`}
                />
              </div>

              {/* Status select */}
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
                className={`text-xs font-semibold px-3 py-2.5 rounded-xl border focus:outline-none transition-all ${isDarkMode ? 'bg-slate-950 border-slate-800 text-white focus:border-indigo-500' : 'bg-white border-slate-200 text-slate-700 focus:border-indigo-500 shadow-sm'}`}
              >
                <option value="All">All Statuses</option>
                <option value="Completed">Completed</option>
                <option value="Refunded">Refunded</option>
                <option value="Pending">Pending</option>
                <option value="Cancelled">Cancelled</option>
              </select>

              {/* Category select */}
              <select
                value={categoryFilter}
                onChange={(e) => { setCategoryFilter(e.target.value); setCurrentPage(1); }}
                className={`text-xs font-semibold px-3 py-2.5 rounded-xl border focus:outline-none transition-all ${isDarkMode ? 'bg-slate-950 border-slate-800 text-white focus:border-indigo-500' : 'bg-white border-slate-200 text-slate-700 focus:border-indigo-500 shadow-sm'}`}
              >
                <option value="All">All Categories ({records.length})</option>
                {categoryData.map(c => (
                  <option key={c.category} value={c.category}>{c.category} ({c.count})</option>
                ))}
              </select>

            </div>
          </div>

          {/* Table display */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className={`${isDarkMode ? 'bg-slate-950 text-slate-400' : 'bg-slate-100 text-slate-600'}`}>
                  <th className="p-4 font-extrabold uppercase tracking-wider">Date</th>
                  <th className="p-4 font-extrabold uppercase tracking-wider">Customer / Client</th>
                  <th className="p-4 font-extrabold uppercase tracking-wider">Category / Product</th>
                  <th className="p-4 font-extrabold uppercase tracking-wider">Payment Status</th>
                  <th className="p-4 font-extrabold uppercase tracking-wider">Method</th>
                  <th className="p-4 font-extrabold uppercase tracking-wider text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {paginatedRecords.length > 0 ? (
                  paginatedRecords.map((rec) => (
                    <tr key={rec.id} className={`transition-all hover:bg-slate-100/30 dark:hover:bg-slate-900/30`}>
                      <td className="p-4 font-bold">{rec.date.toISOString().split('T')[0]}</td>
                      <td className="p-4 font-bold">{rec.customer}</td>
                      <td className="p-4 font-semibold text-slate-500 dark:text-slate-400">{rec.category}</td>
                      <td className="p-4">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${rec.status === 'Completed' ? 'bg-emerald-500/10 text-emerald-500' : rec.status === 'Refunded' ? 'bg-rose-500/10 text-rose-500' : rec.status === 'Pending' ? 'bg-amber-500/10 text-amber-500' : 'bg-slate-500/10 text-slate-400'}`}>
                          {rec.status}
                        </span>
                      </td>
                      <td className="p-4 font-semibold text-slate-500 dark:text-slate-400">{rec.paymentMethod}</td>
                      <td className="p-4 font-extrabold text-right text-indigo-500 tabular-nums">{currencySymbol}{rec.amount.toLocaleString()}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="p-10 text-center opacity-60">
                      No matching records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination controls */}
          {totalPages > 1 && (
            <div className="flex justify-between items-center pt-2">
              <span className="text-xs font-semibold opacity-60">
                Showing {Math.min(filteredRecords.length, (currentPage - 1) * itemsPerPage + 1)} to {Math.min(filteredRecords.length, currentPage * itemsPerPage)} of {filteredRecords.length} records
              </span>

              <div className="flex items-center gap-2">
                <button
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  className={`px-3 py-1.5 text-xs font-extrabold uppercase rounded-lg border transition-all ${currentPage === 1 ? 'opacity-40 cursor-not-allowed' : (isDarkMode ? 'border-slate-800 hover:border-slate-700 bg-slate-950 text-white' : 'border-slate-200 hover:bg-slate-50 text-slate-700')}`}
                >
                  Prev
                </button>
                <button
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  className={`px-3 py-1.5 text-xs font-extrabold uppercase rounded-lg border transition-all ${currentPage === totalPages ? 'opacity-40 cursor-not-allowed' : (isDarkMode ? 'border-slate-800 hover:border-slate-700 bg-slate-950 text-white' : 'border-slate-200 hover:bg-slate-50 text-slate-700')}`}
                >
                  Next
                </button>
              </div>
            </div>
          )}

        </section>
      </main>

      {/* Flutterwave Checkout Modal */}
      {showCheckoutModal && (
        <div 
          id="checkout-modal-backdrop" 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto"
        >
          <div 
            id="checkout-modal-card"
            className={`w-full max-w-xl my-8 p-6 sm:p-8 rounded-3xl border-2 transition-all relative shadow-2xl ${
              isDarkMode 
                ? 'bg-slate-900 border-indigo-500/40 text-white shadow-indigo-950/60' 
                : 'bg-white border-indigo-200 text-slate-900 shadow-xl'
            }`}
          >
            {/* Close Modal Button */}
            <button
              id="close-checkout-modal-btn"
              onClick={() => {
                setShowCheckoutModal(false);
                setVerificationError('');
                setPaymentError('');
              }}
              className="absolute top-4 right-4 p-2 rounded-xl opacity-60 hover:opacity-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="space-y-6">
              {/* Modal Header */}
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-500 text-xs font-black uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Pro Monthly Membership</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black tracking-tight">
                  Upgrade to Revenue Intelligence Pro
                </h3>
                <p className="text-xs opacity-70 leading-relaxed font-medium">
                  Select your preferred billing currency below. Unlocks unlimited dataset uploads, predictive revenue forecasting, and executive PDF reporting.
                </p>
              </div>

              {/* Currency Selector: $49 USD or ₦30,000 NGN */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider opacity-70">
                  Select Billing Currency
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* USD Option */}
                  <div
                    onClick={() => setSelectedCurrency('USD')}
                    className={`p-4 rounded-2xl border-2 cursor-pointer transition-all relative ${
                      selectedCurrency === 'USD'
                        ? 'border-indigo-600 bg-indigo-500/10 ring-2 ring-indigo-500/30'
                        : isDarkMode
                        ? 'border-slate-800 bg-slate-950/40 hover:border-slate-700'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <span className="text-xs font-extrabold text-indigo-500 uppercase tracking-wider">USD Plan</span>
                      {selectedCurrency === 'USD' && <Check className="w-4 h-4 text-indigo-600" />}
                    </div>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-2xl font-black">$49</span>
                      <span className="text-xs opacity-60 font-semibold">/ month</span>
                    </div>
                    <p className="mt-1 text-[11px] opacity-70">Cards, Apple Pay, International</p>
                  </div>

                  {/* NGN Option */}
                  <div
                    onClick={() => setSelectedCurrency('NGN')}
                    className={`p-4 rounded-2xl border-2 cursor-pointer transition-all relative ${
                      selectedCurrency === 'NGN'
                        ? 'border-indigo-600 bg-indigo-500/10 ring-2 ring-indigo-500/30'
                        : isDarkMode
                        ? 'border-slate-800 bg-slate-950/40 hover:border-slate-700'
                        : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <span className="text-xs font-extrabold text-emerald-500 uppercase tracking-wider">NGN Plan</span>
                      {selectedCurrency === 'NGN' && <Check className="w-4 h-4 text-emerald-600" />}
                    </div>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-2xl font-black">₦30,000</span>
                      <span className="text-xs opacity-60 font-semibold">/ month</span>
                    </div>
                    <p className="mt-1 text-[11px] opacity-70">Cards, Bank Transfer, USSD</p>
                  </div>
                </div>
              </div>

              {/* Customer Billing Form */}
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold uppercase tracking-wider opacity-70">
                        Receipt Email <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[10px] text-indigo-500 font-semibold">
                        (Account Key)
                      </span>
                    </div>
                    <input
                      id="modal-billing-email"
                      type="email"
                      required
                      value={billingEmail}
                      onChange={(e) => {
                        setBillingEmail(e.target.value);
                        try {
                          localStorage.setItem('revenue_calculator_subscriber_email', e.target.value);
                        } catch {}
                      }}
                      placeholder="you@company.com"
                      className={`w-full px-3.5 py-2 rounded-xl border text-sm font-medium transition-all ${
                        isDarkMode 
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-indigo-500' 
                          : 'bg-white border-slate-300 text-slate-900 focus:border-indigo-500'
                      }`}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold uppercase tracking-wider opacity-70">
                      Subscriber Name
                    </label>
                    <input
                      id="modal-billing-name"
                      type="text"
                      value={billingName}
                      onChange={(e) => setBillingName(e.target.value)}
                      placeholder="Full Name"
                      className={`w-full px-3.5 py-2 rounded-xl border text-sm font-medium transition-all ${
                        isDarkMode 
                          ? 'bg-slate-950 border-slate-700 text-white focus:border-indigo-500' 
                          : 'bg-white border-slate-300 text-slate-900 focus:border-indigo-500'
                      }`}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] opacity-75">
                  <span>Already have an active subscription?</span>
                  <button
                    type="button"
                    onClick={() => checkFirestoreSubscription(billingEmail)}
                    disabled={isCheckingSubscription}
                    className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline disabled:opacity-50"
                  >
                    Check Subscription Status
                  </button>
                </div>
              </div>

              {/* Pro Feature Checklist */}
              <div className="space-y-2 p-3.5 rounded-2xl bg-slate-500/5 border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-bold uppercase tracking-wider opacity-60">
                  Included in Pro
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs opacity-80">
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Unlimited financial dataset audits</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>12-month statistical revenue forecasting</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Executive PDF report generation</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Gemini AI revenue advisor queries</span>
                  </li>
                </ul>
              </div>

              {/* Server-Side Verification Loader */}
              {isVerifying && (
                <div className="p-4 rounded-xl border border-indigo-500/40 bg-indigo-500/10 flex items-center gap-3 text-indigo-400">
                  <Loader2 className="w-5 h-5 animate-spin shrink-0 text-indigo-500" />
                  <div className="text-xs">
                    <p className="font-bold">Verifying transaction server-side...</p>
                    <p className="opacity-85">Validating signature with Flutterwave API using FLUTTERWAVE_SECRET_KEY.</p>
                  </div>
                </div>
              )}

              {/* Verification Success Message */}
              {verificationSuccess && (
                <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex items-center gap-3 text-emerald-500">
                  <Check className="w-5 h-5 shrink-0 text-emerald-500" />
                  <div className="text-xs">
                    <p className="font-bold">Server Verification Passed!</p>
                    <p className="opacity-85">Pro access unlocked. Welcome aboard!</p>
                  </div>
                </div>
              )}

              {/* Verification Error */}
              {verificationError && (
                <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 flex items-center gap-3 text-rose-500">
                  <AlertCircle className="w-5 h-5 shrink-0 text-rose-500" />
                  <div className="text-xs">
                    <p className="font-bold">Verification Error</p>
                    <p className="opacity-85">{verificationError}</p>
                  </div>
                </div>
              )}

              {/* General Payment Error */}
              {paymentError && (
                <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 flex items-center gap-3 text-amber-500">
                  <AlertCircle className="w-5 h-5 shrink-0 text-amber-500" />
                  <div className="text-xs">
                    <p className="font-bold">Notice</p>
                    <p className="opacity-85">{paymentError}</p>
                  </div>
                </div>
              )}

              {/* Checkout Trigger Button */}
              <div className="space-y-3">
                <button
                  type="button"
                  id="modal-flutterwave-pay-btn"
                  onClick={handleOpenFlutterwaveModal}
                  disabled={isVerifying}
                  className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-indigo-800 hover:from-indigo-500 hover:to-indigo-700 text-white font-black text-sm uppercase tracking-wider shadow-lg shadow-indigo-600/30 active:scale-98 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying with Server...</span>
                    </>
                  ) : (
                    <>
                      <CreditCard className="w-4 h-4" />
                      <span>Pay {selectedCurrency === 'NGN' ? '₦30,000 NGN' : '$49.00 USD'} with Flutterwave</span>
                    </>
                  )}
                </button>

                <p className={`text-xs text-center leading-relaxed ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
                  By paying you agree to the{' '}
                  <a
                    href="/terms"
                    onClick={(e) => {
                      e.preventDefault();
                      setShowCheckoutModal(false);
                      navigateTo('/terms');
                    }}
                    className="font-semibold underline underline-offset-2 text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                  >
                    Terms of Service
                  </a>{' '}
                  and{' '}
                  <a
                    href="/refund-policy"
                    onClick={(e) => {
                      e.preventDefault();
                      setShowCheckoutModal(false);
                      navigateTo('/refund-policy');
                    }}
                    className="font-semibold underline underline-offset-2 text-indigo-600 dark:text-indigo-400 hover:text-indigo-500"
                  >
                    Refund Policy
                  </a>
                  .
                </p>

                <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] opacity-60 font-medium text-center">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    Payments by Flutterwave
                  </span>
                  <span>•</span>
                  <span>Secure HTTPS checkout</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared Footer with Legal Links */}
      <SiteFooter currentRoute="/" onNavigate={navigateTo} isDarkMode={isDarkMode} />

    </div>
  );
}
