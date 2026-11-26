import React from 'react';
import { ArrowLeft, Calculator, FileText, Shield, RefreshCw } from 'lucide-react';
import SiteFooter, { AppRoute } from './SiteFooter';

interface LegalPagesProps {
  route: Exclude<AppRoute, '/'>;
  onNavigate: (route: AppRoute) => void;
  isDarkMode: boolean;
  onToggleDarkMode: (dark: boolean) => void;
}

const EFFECTIVE_DATE = 'November 16, 2026';
const OPERATOR_NAME = 'THE LIGHT STRATEGY FORGE LTD';
const CONTACT_EMAIL = 'thelightstrategyforge@gmail.com';
const GOVERNING_LAW = 'Nigeria';

export default function LegalPages({
  route,
  onNavigate,
  isDarkMode,
  onToggleDarkMode,
}: LegalPagesProps) {
  const handleNav = (e: React.MouseEvent<HTMLAnchorElement>, target: AppRoute) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(target);
  };

  const pageMeta = {
    '/terms': {
      title: 'Terms of Service',
      subtitle: 'Rules for using Revenue Intelligence Suite, plans, AI features, and disclaimers.',
      icon: FileText,
    },
    '/privacy': {
      title: 'Privacy Policy',
      subtitle: 'How browser CSV parsing, Firestore records, Flutterwave, and Google Gemini AI work.',
      icon: Shield,
    },
    '/refund-policy': {
      title: 'Refund Policy',
      subtitle: 'Pricing, 7-day first-payment refunds, duplicate charges, and response times.',
      icon: RefreshCw,
    },
  }[route];

  const Icon = pageMeta.icon;

  const cardClass = isDarkMode
    ? 'bg-slate-900/60 border-slate-800 text-slate-200'
    : 'bg-white border-slate-200 text-slate-800';

  const mutedClass = isDarkMode ? 'text-slate-400' : 'text-slate-600';
  const headingClass = isDarkMode ? 'text-white' : 'text-[#001F3F]';

  return (
    <div
      className={`min-h-screen flex flex-col font-sans transition-colors duration-300 ${
        isDarkMode ? 'bg-[#050B14] text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-md px-6 py-4 transition-colors ${
          isDarkMode ? 'bg-[#050B14]/80 border-slate-800' : 'bg-white/80 border-slate-200'
        }`}
      >
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between items-center gap-4">
          <a
            href="/"
            onClick={(e) => handleNav(e, '/')}
            className="flex items-center gap-3 group"
          >
            <div
              className={`p-2.5 rounded-xl transition-transform group-hover:scale-95 ${
                isDarkMode ? 'bg-white text-[#050B14]' : 'bg-[#001F3F] text-white'
              }`}
            >
              <Calculator className="w-6 h-6" />
            </div>
            <div>
              <span className={`block text-lg font-extrabold tracking-tight ${headingClass}`}>
                Revenue Intelligence Suite
              </span>
              <span className="block text-[11px] font-semibold uppercase tracking-widest opacity-60">
                Automated Financial Audit &amp; Analytics
              </span>
            </div>
          </a>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/"
              onClick={(e) => handleNav(e, '/')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs font-bold transition-all ${
                isDarkMode
                  ? 'border-slate-700 bg-slate-900 text-white hover:border-indigo-500'
                  : 'border-slate-200 bg-white text-[#001F3F] hover:border-indigo-500'
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to App</span>
            </a>

            <div className="flex items-center gap-1.5 p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50">
              <button
                type="button"
                onClick={() => onToggleDarkMode(false)}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                  !isDarkMode ? 'bg-white text-[#001F3F] shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                Light
              </button>
              <button
                type="button"
                onClick={() => onToggleDarkMode(true)}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-all ${
                  isDarkMode ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-500 hover:text-[#001F3F]'
                }`}
              >
                Dark
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-6 py-10 space-y-8">
        {/* Legal Page Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {([
            { path: '/terms', label: 'Terms of Service' },
            { path: '/privacy', label: 'Privacy Policy' },
            { path: '/refund-policy', label: 'Refund Policy' },
          ] as const).map((tab) => {
            const active = route === tab.path;
            return (
              <a
                key={tab.path}
                href={tab.path}
                onClick={(e) => handleNav(e, tab.path)}
                className={`px-4 py-2 rounded-xl text-xs font-bold border transition-all ${
                  active
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                    : isDarkMode
                    ? 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                {tab.label}
              </a>
            );
          })}
        </div>

        {/* Title Header */}
        <div className={`p-8 rounded-3xl border ${cardClass}`}>
          <div className="flex items-start gap-4">
            <div className="p-3 rounded-2xl bg-indigo-600/10 border border-indigo-500/20 text-indigo-500 shrink-0">
              <Icon className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h1 className={`text-2xl sm:text-3xl font-black tracking-tight ${headingClass}`}>
                {pageMeta.title}
              </h1>
              <p className={`text-sm ${mutedClass}`}>{pageMeta.subtitle}</p>
              <div className={`pt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs font-medium ${mutedClass}`}>
                <span>
                  <strong className={headingClass}>Operator:</strong> {OPERATOR_NAME}
                </span>
                <span>
                  <strong className={headingClass}>Effective Date:</strong> {EFFECTIVE_DATE}
                </span>
                <span>
                  <strong className={headingClass}>Governing Law:</strong> {GOVERNING_LAW}
                </span>
                <span>
                  <strong className={headingClass}>Contact:</strong>{' '}
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="underline underline-offset-2 text-indigo-500 hover:text-indigo-400"
                  >
                    {CONTACT_EMAIL}
                  </a>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Document Body */}
        <article className={`p-8 rounded-3xl border space-y-7 text-sm leading-relaxed ${cardClass}`}>
          {route === '/terms' && (
            <>
              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>1. Who Operates This Service</h2>
                <p className={mutedClass}>
                  Revenue Intelligence Suite is operated by <strong>{OPERATOR_NAME}</strong>. By accessing
                  or paying for Pro access to Revenue Intelligence Suite, you agree to these Terms of Service
                  and our{' '}
                  <a
                    href="/refund-policy"
                    onClick={(e) => handleNav(e, '/refund-policy')}
                    className="underline text-indigo-500"
                  >
                    Refund Policy
                  </a>
                  . If you have questions, email{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-indigo-500">
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>2. How Your CSV Data Is Handled</h2>
                <p className={mutedClass}>
                  Uploaded CSV files are parsed in your browser and are not uploaded to or stored on our
                  servers. You can explore built-in sample datasets without consuming a trial use or paying.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>3. AI Advisor &amp; Third-Party Processing</h2>
                <p className={mutedClass}>
                  When you ask the AI Advisor a question, the app sends computed summaries (metrics, date
                  range, monthly, category, payment method, and status breakdowns, ticket-size distribution,
                  statistical anomalies, and forecast summaries), customer names or IDs from the top-customer
                  and top-refund lists, and the first 15 transaction rows to Google&apos;s Gemini API, which
                  processes them to generate the answer. (If the Gemini API is unavailable, a local server
                  summary is generated from that payload instead.)
                </p>
                <p className="font-semibold text-amber-600 dark:text-amber-400">
                  Do not upload CSV files or other data that you are not allowed to share with a third-party
                  AI provider.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>4. Free Trial, Pro Plans &amp; Billing</h2>
                <ul className={`list-disc pl-5 space-y-1.5 ${mutedClass}`}>
                  <li>
                    <strong>Free Trial:</strong> Visitors receive 3 server-tracked free trial actions across
                    CSV analysis uploads, executive PDF report exports, and AI Advisor questions. Built-in
                    sample datasets remain free to inspect.
                  </li>
                  <li>
                    <strong>Pro Plans:</strong> Pro access costs <strong>$49 USD</strong> or{' '}
                    <strong>₦30,000 NGN</strong> and gives <strong>30 days</strong> of Pro access per
                    payment for the subscriber email entered at checkout.
                  </li>
                  <li>
                    <strong>No Automatic Renewal:</strong> Subscriptions <strong>do not renew automatically</strong>.
                    Each payment is a one-time charge for 30 days of access. When your 30-day period ends, Pro
                    access expires unless you make another payment.
                  </li>
                  <li>
                    <strong>Payment Processing:</strong> Payments are processed by Flutterwave. We never see
                    or store your card details.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>5. Disclaimer (Not Financial, Tax, or Audit Advice)</h2>
                <p className={mutedClass}>
                  Revenue Intelligence Suite provides analytics, anomaly detection, AI summaries, and
                  statistical forecasts for <strong>information only</strong>. It is{' '}
                  <strong>not financial, tax, accounting, legal, or audit advice</strong>. Forecasts depend on
                  historical patterns in your data (requiring at least 6 months of history; 6 to 11 months
                  are labeled low confidence), and <strong>forecasts and generated insights can be wrong</strong>.
                  You should independently verify all numbers before making business, tax, or financial
                  decisions.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>6. Acceptable Use &amp; Service Availability</h2>
                <p className={mutedClass}>
                  You agree not to abuse rate limits, attempt to replay or forge payment references, or
                  interfere with normal operation of the service. We may update or discontinue features over
                  time and provide the service on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>7. Record Deletion &amp; Governing Law</h2>
                <p className={mutedClass}>
                  You may request deletion of your subscription record stored in our database by emailing{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-indigo-500">
                    {CONTACT_EMAIL}
                  </a>
                  . These Terms are governed by the laws of <strong>{GOVERNING_LAW}</strong>.
                </p>
              </section>
            </>
          )}

          {route === '/privacy' && (
            <>
              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>1. Overview</h2>
                <p className={mutedClass}>
                  This Privacy Policy explains in plain terms what data Revenue Intelligence Suite (operated
                  by <strong>{OPERATOR_NAME}</strong>) processes in your browser, stores in Firestore, and
                  sends to third-party providers. Questions can be sent to{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-indigo-500">
                    {CONTACT_EMAIL}
                  </a>
                  .
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>2. CSV Files Are Parsed in Your Browser</h2>
                <p className={mutedClass}>
                  Uploaded CSV files are parsed directly in your browser and are <strong>not uploaded to or
                  stored on our servers</strong>. Executive PDF reports are also generated locally inside your
                  browser.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>3. Data Stored in Firestore</h2>
                <p className={mutedClass}>We store the following operational records in Google Cloud Firestore:</p>
                <ul className={`list-disc pl-5 space-y-1.5 ${mutedClass}`}>
                  <li>
                    <strong>Subscriber records:</strong> your subscriber email address, name (if entered), plan
                    currency (<code>USD</code> or <code>NGN</code>), amount paid, payment reference,
                    Flutterwave transaction ID, and subscription start and expiry dates.
                  </li>
                  <li>
                    <strong>Checkout &amp; replay-prevention records:</strong> temporary pending payment
                    references tied to your checkout email and currency, and used transaction IDs so the same
                    payment cannot be reused across accounts.
                  </li>
                  <li>
                    <strong>Server-side trial-use record:</strong> a trial usage counter linked to a random{' '}
                    <code>HttpOnly</code> browser cookie and a one-way SHA-256 hash of your IP address (used
                    solely to enforce the 3-use free trial limit).
                  </li>
                </ul>
                <p className={mutedClass}>
                  In your browser&apos;s <code>localStorage</code>, we only save your entered billing email
                  for convenience and a local UI cache flag indicating subscription status (which is verified
                  against our server).
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>4. Payments via Flutterwave</h2>
                <p className={mutedClass}>
                  Payments are processed by <strong>Flutterwave</strong>. We never see, collect, or store your
                  card details or bank credentials. Flutterwave provides our server with transaction
                  confirmation details (payment status, amount, currency, transaction ID, payment reference,
                  and customer email/name) to verify and activate your 30-day Pro access.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>5. AI Financial Advisor &amp; Google Gemini API</h2>
                <p className={mutedClass}>
                  When you ask the AI Advisor a question, the app sends your question along with computed
                  summaries, customer names/IDs from the top-customer and top-refund lists, and the first 15
                  transaction rows to <strong>Google&apos;s Gemini API</strong>, which processes them to
                  generate the answer.
                </p>
                <p className="font-semibold text-amber-600 dark:text-amber-400">
                  Do not upload CSV files containing sensitive or restricted information that you are not
                  allowed to share with a third-party AI provider.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>6. Your Rights &amp; Data Deletion</h2>
                <p className={mutedClass}>
                  You may request deletion of your subscription record stored in Firestore at any time by
                  emailing{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-indigo-500">
                    {CONTACT_EMAIL}
                  </a>
                  . This Privacy Policy is governed by the laws of <strong>{GOVERNING_LAW}</strong>.
                </p>
              </section>
            </>
          )}

          {route === '/refund-policy' && (
            <>
              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>1. Plans &amp; Billing</h2>
                <p className={mutedClass}>
                  Pro access to Revenue Intelligence Suite (operated by <strong>{OPERATOR_NAME}</strong>)
                  costs <strong>$49 USD</strong> or <strong>₦30,000 NGN</strong> and gives{' '}
                  <strong>30 days</strong> of Pro access per payment.
                </p>
                <p className={mutedClass}>
                  <strong>Subscriptions do not renew automatically.</strong> Every payment grants 30 days of
                  Pro access on a one-time basis and expires automatically at the end of that 30-day period
                  unless you choose to make another payment.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>2. 7-Day Full Refund on Your First Payment</h2>
                <p className={mutedClass}>
                  We offer a <strong>full refund within 7 days of your first payment</strong> if you email{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-indigo-500">
                    {CONTACT_EMAIL}
                  </a>{' '}
                  with the email address used at checkout and your Flutterwave payment reference.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>3. After 7 Days</h2>
                <p className={mutedClass}>
                  After 7 days from payment, payments are <strong>non-refundable</strong> for the current
                  30-day period, and you keep Pro access until that 30-day period ends. Because
                  subscriptions do not renew automatically, you will not be charged again unless you initiate
                  a new checkout.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>4. Duplicate Charges &amp; Failed Activations</h2>
                <p className={mutedClass}>
                  <strong>Duplicate charges</strong>, and{' '}
                  <strong>payments where Pro access did not activate</strong>, are refunded or fixed on
                  request regardless of whether 7 days have passed. Email{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline text-indigo-500">
                    {CONTACT_EMAIL}
                  </a>{' '}
                  with your subscriber email and transaction reference or receipt.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className={`text-base font-extrabold ${headingClass}`}>5. Response Time &amp; Governing Law</h2>
                <p className={mutedClass}>
                  We respond to refund requests within <strong>3 working days</strong>. Approved refunds are
                  processed back through Flutterwave. This Refund Policy is governed by the laws of{' '}
                  <strong>{GOVERNING_LAW}</strong>.
                </p>
              </section>
            </>
          )}
        </article>
      </main>

      <SiteFooter currentRoute={route} onNavigate={onNavigate} isDarkMode={isDarkMode} />
    </div>
  );
}
