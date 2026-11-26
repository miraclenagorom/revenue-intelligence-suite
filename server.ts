import express, { Request, Response } from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";
import { initializeApp, cert, getApps, App } from "firebase-admin/app";
import { getFirestore, Firestore } from "firebase-admin/firestore";
import {
  CUSTOMER_CONCENTRATION_THRESHOLDS,
  PRODUCT_DEPENDENCE_THRESHOLDS,
} from "./src/utils/anomalyDetection";

// ==========================================
// CENTRALIZED SUBSCRIPTION & TRIAL CONSTANTS
// ==========================================
const SUBSCRIPTION_PLANS = {
  USD: { currency: "USD", minAmount: 49, label: "$49 USD" },
  NGN: { currency: "NGN", minAmount: 30000, label: "₦30,000 NGN" },
} as const;

type PlanCurrency = keyof typeof SUBSCRIPTION_PLANS;

const SUBSCRIPTION_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const PENDING_PAYMENT_TTL_MS = 24 * 60 * 60 * 1000;
const FREE_TRIAL_LIMIT = 3;
const TRIAL_COOKIE_NAME = "rev_trial_id";


// ==========================================
// FIREBASE ADMIN & FIRESTORE INITIALIZATION
// ==========================================
let firestoreDb: Firestore | null = null;
let firebaseAdminApp: App | null = null;

function getDb(): Firestore | null {
  if (firestoreDb) return firestoreDb;
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!rawServiceAccount) {
    console.warn("FIREBASE_SERVICE_ACCOUNT environment variable is not configured.");
    return null;
  }

  try {
    let serviceAccount: any;
    if (typeof rawServiceAccount === "string") {
      const trimmed = rawServiceAccount.trim();
      if ((trimmed.startsWith("/") || trimmed.endsWith(".json")) && fs.existsSync(trimmed)) {
        serviceAccount = JSON.parse(fs.readFileSync(trimmed, "utf-8"));
      } else {
        try {
          serviceAccount = JSON.parse(trimmed);
        } catch {
          try {
            const decoded = Buffer.from(trimmed, "base64").toString("utf-8");
            serviceAccount = JSON.parse(decoded);
          } catch {
            serviceAccount = JSON.parse(trimmed.replace(/\\n/g, "\n"));
          }
        }
      }
    } else {
      serviceAccount = rawServiceAccount;
    }

    if (serviceAccount?.private_key && typeof serviceAccount.private_key === "string") {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, "\n");
    }

    if (!getApps().length) {
      firebaseAdminApp = initializeApp({
        credential: cert(serviceAccount),
      });
    } else {
      firebaseAdminApp = getApps()[0];
    }

    firestoreDb = getFirestore(firebaseAdminApp);
    console.log("Firebase Admin successfully initialized with Firestore.");
    return firestoreDb;
  } catch (err: any) {
    console.error("Failed to initialize Firebase Admin with FIREBASE_SERVICE_ACCOUNT:", err.message || err);
    return null;
  }
}

// Helper: Extract exact plain email address with no transaction reference or prefix attached
function extractPlainEmail(
  rawEmail: string,
  txRef?: string,
  flwRef?: string,
  txId?: string | number
): string {
  if (!rawEmail || typeof rawEmail !== "string") return "";
  let str = rawEmail.trim().toLowerCase();

  // Strip known transaction references or IDs if prepended or concatenated
  const refsToStrip = [txRef, flwRef, txId ? String(txId) : ""].filter(Boolean);
  for (const r of refsToStrip) {
    const rLower = String(r).toLowerCase().trim();
    if (rLower && str.includes(rLower)) {
      str = str.split(rLower).join("");
    }
  }

  // Remove common separators or delimiters at boundaries
  str = str.replace(/^[-_:/|#\s]+|[-_:/|#\s]+$/g, "");

  // Match standard plain RFC-compliant email string
  const emailMatch = str.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (emailMatch) {
    return emailMatch[0].toLowerCase().trim();
  }

  return str.toLowerCase().trim();
}

// Helper: Query subscriber record by email in Firestore
async function getSubscriptionRecord(emailStr: string) {
  const email = extractPlainEmail(emailStr);
  if (!email) {
    return { isSubscribed: false, error: "Email is required to verify subscription." };
  }

  const db = getDb();
  if (!db) {
    return {
      isSubscribed: false,
      error: "Database service not configured (FIREBASE_SERVICE_ACCOUNT not set or invalid).",
      email,
    };
  }

  try {
    const doc = await db.collection("subscribers").doc(email).get();
    if (!doc.exists) {
      return {
        isSubscribed: false,
        reason: "No subscriber record found for this email.",
        email,
      };
    }

    const data = doc.data() || {};
    const now = Date.now();
    const expiryTime = data.expiryDateMs || (data.expiryDate ? new Date(data.expiryDate).getTime() : 0);
    const isFuture = expiryTime > now;

    if (isFuture) {
      const daysRemaining = Math.max(0, Math.ceil((expiryTime - now) / (1000 * 60 * 60 * 24)));
      return {
        isSubscribed: true,
        email,
        subscription: {
          email: data.email || email,
          planCurrency: data.planCurrency,
          amountPaid: data.amountPaid,
          paymentReference: data.paymentReference,
          transactionId: data.transactionId,
          subscriptionStartDate: data.subscriptionStartDate,
          expiryDate: data.expiryDate,
          daysRemaining,
          customerName: data.customerName,
        },
      };
    } else {
      return {
        isSubscribed: false,
        expired: true,
        reason: "Subscription has expired.",
        expiryDate: data.expiryDate,
        email,
      };
    }
  } catch (err: any) {
    console.error(`Error querying Firestore subscriber for ${email}:`, err);
    return {
      isSubscribed: false,
      error: err.message || "Failed to query Firestore subscriber.",
      email,
    };
  }
}

// Helper: Save confirmed subscription record payload builder
function buildConfirmedSubscriptionRecord(
  email: string,
  tx: any,
  currency: string,
  amount: number,
  ref: string,
  customerName?: string
) {
  const startDate = new Date(tx?.created_at ? new Date(tx.created_at) : Date.now());
  const expiryDate = new Date(startDate.getTime() + SUBSCRIPTION_DURATION_MS);

  return {
    email, // exact plain email address only
    planCurrency: String(currency || tx?.currency || "").toUpperCase(),
    amountPaid: Number(amount || tx?.amount || 0),
    paymentReference: String(tx?.tx_ref || tx?.flw_ref || ref),
    transactionId: String(tx?.id || ref),
    subscriptionStartDate: startDate.toISOString(),
    expiryDate: expiryDate.toISOString(),
    expiryDateMs: expiryDate.getTime(),
    daysRemaining: 30,
    customerName: customerName || tx?.customer?.name || "",
    status: "active",
    updatedAt: new Date().toISOString(),
  };
}

// Helper: Fetch authoritative Flutterwave transaction details (with timeout)
async function fetchFlutterwaveTransaction(
  refOrId: string | number,
  secretKey: string,
  forceById = false,
  timeoutMs = 8000
): Promise<{ ok: boolean; data: any }> {
  const refStr = String(refOrId);
  const useById = forceById || /^\d+$/.test(refStr);
  const verifyUrl = useById
    ? `https://api.flutterwave.com/v3/transactions/${encodeURIComponent(refStr)}/verify`
    : `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(refStr)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const flwResponse = await globalThis.fetch(verifyUrl, {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      signal: controller.signal,
    });
    const data = await flwResponse.json() as any;
    return { ok: flwResponse.ok, data };
  } finally {
    clearTimeout(timer);
  }
}

function maskEmail(email: string): string {
  const trimmed = (email || "").trim();
  const atIdx = trimmed.indexOf("@");
  if (atIdx === -1) return trimmed ? `${trimmed.slice(0, 2)}***` : "(none)";
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  return `${local.slice(0, 2)}***@${domain}`;
}

const INVALID_SIG_LOG_WINDOW_MS = 60 * 60 * 1000;
const INVALID_SIG_LOG_MAX_PER_HOUR = 20;
let invalidSignatureLogWindowStart = Date.now();
let invalidSignatureLogCount = 0;

function canLogInvalidSignature(): boolean {
  const now = Date.now();
  if (now - invalidSignatureLogWindowStart >= INVALID_SIG_LOG_WINDOW_MS) {
    invalidSignatureLogWindowStart = now;
    invalidSignatureLogCount = 0;
  }
  if (invalidSignatureLogCount >= INVALID_SIG_LOG_MAX_PER_HOUR) {
    return false;
  }
  invalidSignatureLogCount++;
  return true;
}

function truncateDiagnosticString(val: unknown, maxLen = 200): string {
  if (val === undefined || val === null) return "";
  const str = String(val);
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

// Helper: Validate Flutterwave transaction against plan thresholds, pending tx_ref, and idempotently activate subscription
async function activateSubscriptionFromTransaction(
  db: Firestore,
  tx: any,
  source: "browser" | "webhook",
  customerNameOverride?: string
) {
  const txStatus = String(tx?.status || "");
  const txAmount = Number(tx?.amount);
  const txCurrency = String(tx?.currency || "").toUpperCase();
  const verifiedTxId = String(tx?.id || "").trim();
  const verifiedTxRef = String(tx?.tx_ref || "").trim();

  if (txStatus !== "successful") {
    return {
      ok: false as const,
      code: 400,
      status: txStatus,
      error: `Payment is not completed. Current status: ${txStatus}`,
    };
  }

  if (!verifiedTxId || !verifiedTxRef) {
    return {
      ok: false as const,
      code: 400,
      error: "Verified Flutterwave transaction is missing an ID or tx_ref.",
    };
  }

  const plan = txCurrency in SUBSCRIPTION_PLANS ? SUBSCRIPTION_PLANS[txCurrency as PlanCurrency] : null;
  if (!plan || txAmount < plan.minAmount) {
    const planLabels = Object.values(SUBSCRIPTION_PLANS).map((p) => p.label).join(" or ");
    return {
      ok: false as const,
      code: 400,
      status: txStatus,
      amount: txAmount,
      currency: txCurrency,
      error: `Payment amount (${txAmount} ${txCurrency}) does not meet the plan threshold (${planLabels})`,
    };
  }

  const txEmail = extractPlainEmail(String(tx.customer?.email || ""), tx?.tx_ref, tx?.flw_ref, tx?.id);
  const pendingRef = db.collection("pending_payments").doc(verifiedTxRef);
  const usedTxRef = db.collection("used_transactions").doc(verifiedTxId);

  const outcome = await db.runTransaction(async (transaction) => {
    const [pendingSnap, usedTxSnap] = await Promise.all([
      transaction.get(pendingRef),
      transaction.get(usedTxRef),
    ]);

    if (usedTxSnap.exists) {
      return {
        ok: false as const,
        alreadyUsed: true,
        code: 409,
        error: "This transaction ID has already been used to activate a subscription.",
      };
    }

    if (!pendingSnap.exists) {
      return {
        ok: false as const,
        code: 400,
        error: "Transaction tx_ref does not match any pending payment record.",
      };
    }

    const pendingData = pendingSnap.data() || {};
    if (pendingData.status !== "pending") {
      return {
        ok: false as const,
        alreadyUsed: true,
        code: 409,
        error: "This payment reference has already been used.",
      };
    }

    if (pendingData.expiresAtMs && Date.now() > Number(pendingData.expiresAtMs)) {
      return {
        ok: false as const,
        code: 400,
        error: "Pending checkout session expired. Please initiate a new checkout.",
      };
    }

    const pendingEmail = extractPlainEmail(String(pendingData.email || ""));
    if (!pendingEmail) {
      return {
        ok: false as const,
        code: 400,
        error: "Pending payment record is missing a valid subscriber email.",
      };
    }

    if (pendingData.currency && String(pendingData.currency).toUpperCase() !== txCurrency) {
      return {
        ok: false as const,
        code: 400,
        error: `Transaction currency (${txCurrency}) does not match initialized plan currency (${pendingData.currency}).`,
      };
    }

    const nowIso = new Date().toISOString();
    const subscriberName = String(customerNameOverride || pendingData.customerName || tx.customer?.name || "");
    const subscriptionRecord = {
      ...buildConfirmedSubscriptionRecord(
        pendingEmail,
        tx,
        txCurrency,
        txAmount,
        verifiedTxRef,
        subscriberName
      ),
      activatedVia: source,
      activatedAt: nowIso,
    };

    transaction.update(pendingRef, {
      status: "used",
      transactionId: verifiedTxId,
      usedAt: nowIso,
    });

    transaction.set(usedTxRef, {
      transactionId: verifiedTxId,
      tx_ref: verifiedTxRef,
      email: pendingEmail,
      currency: txCurrency,
      amount: txAmount,
      usedAt: nowIso,
      activatedVia: source,
      activatedAt: nowIso,
    });

    transaction.set(db.collection("subscribers").doc(pendingEmail), subscriptionRecord, { merge: true });

    return {
      ok: true as const,
      subscriptionRecord,
      pendingEmail,
      subscriberName,
      verifiedTxId,
      verifiedTxRef,
      txAmount,
      txCurrency,
      emailDiffers: txEmail !== pendingEmail,
    };
  });

  if (outcome.ok && outcome.emailDiffers) {
    console.warn(
      `Flutterwave customer email (${maskEmail(txEmail)}) differs from pending checkout email (${maskEmail(outcome.pendingEmail)}); activating pending record email.`
    );
  }

  return outcome;
}

// ==========================================
// SERVER-SIDE TRIAL TRACKING HELPERS
// ==========================================
const inMemoryTrialUsage = new Map<string, number>();

function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function getTrialIdentifiers(req: Request, res: Response): { keys: string[]; cookieId: string } {
  const cookies = parseCookies(req.headers.cookie);
  let cookieId = cookies[TRIAL_COOKIE_NAME];
  if (!cookieId || !/^[a-f0-9-]{16,64}$/i.test(cookieId)) {
    cookieId = crypto.randomUUID();
    res.cookie(TRIAL_COOKIE_NAME, cookieId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 365 * 24 * 60 * 60 * 1000,
      path: "/",
    });
  }

  const rawIp = req.ip || req.socket?.remoteAddress || "unknown";
  const ipHash = crypto.createHash("sha256").update(String(rawIp)).digest("hex").slice(0, 32);

  return {
    cookieId,
    keys: [`ip_${ipHash}`, `cid_${cookieId}`],
  };
}

async function getServerTrialUsage(req: Request, res: Response): Promise<{ trialUses: number; trialLimit: number; remaining: number; exhausted: boolean }> {
  const { keys } = getTrialIdentifiers(req, res);
  const db = getDb();

  let maxUses = 0;
  if (db) {
    try {
      const refs = keys.map((k) => db.collection("trial_usage").doc(k));
      const snaps = await db.getAll(...refs);
      for (const snap of snaps) {
        if (snap.exists) {
          const count = Number(snap.data()?.count || 0);
          if (count > maxUses) maxUses = count;
        }
      }
      return {
        trialUses: maxUses,
        trialLimit: FREE_TRIAL_LIMIT,
        remaining: Math.max(0, FREE_TRIAL_LIMIT - maxUses),
        exhausted: maxUses >= FREE_TRIAL_LIMIT,
      };
    } catch (err) {
      console.error("Error reading server trial usage from Firestore:", err);
    }
  }

  for (const k of keys) {
    const count = inMemoryTrialUsage.get(k) || 0;
    if (count > maxUses) maxUses = count;
  }

  return {
    trialUses: maxUses,
    trialLimit: FREE_TRIAL_LIMIT,
    remaining: Math.max(0, FREE_TRIAL_LIMIT - maxUses),
    exhausted: maxUses >= FREE_TRIAL_LIMIT,
  };
}

async function consumeServerTrialUse(req: Request, res: Response): Promise<{ allowed: boolean; trialUses: number; trialLimit: number; remaining: number; exhausted: boolean }> {
  const { keys } = getTrialIdentifiers(req, res);
  const db = getDb();

  if (db) {
    try {
      const result = await db.runTransaction(async (transaction) => {
        const refs = keys.map((k) => db.collection("trial_usage").doc(k));
        const snaps = await Promise.all(refs.map((ref) => transaction.get(ref)));
        let currentMax = 0;
        for (const snap of snaps) {
          if (snap.exists) {
            const count = Number(snap.data()?.count || 0);
            if (count > currentMax) currentMax = count;
          }
        }

        if (currentMax >= FREE_TRIAL_LIMIT) {
          return {
            allowed: false,
            trialUses: currentMax,
            trialLimit: FREE_TRIAL_LIMIT,
            remaining: 0,
            exhausted: true,
          };
        }

        const nextCount = currentMax + 1;
        const nowIso = new Date().toISOString();
        for (const ref of refs) {
          transaction.set(ref, { count: nextCount, updatedAt: nowIso }, { merge: true });
        }

        return {
          allowed: true,
          trialUses: nextCount,
          trialLimit: FREE_TRIAL_LIMIT,
          remaining: Math.max(0, FREE_TRIAL_LIMIT - nextCount),
          exhausted: nextCount >= FREE_TRIAL_LIMIT,
        };
      });
      return result;
    } catch (err) {
      console.error("Error consuming server trial usage in Firestore:", err);
    }
  }

  let currentMax = 0;
  for (const k of keys) {
    const count = inMemoryTrialUsage.get(k) || 0;
    if (count > currentMax) currentMax = count;
  }

  if (currentMax >= FREE_TRIAL_LIMIT) {
    return {
      allowed: false,
      trialUses: currentMax,
      trialLimit: FREE_TRIAL_LIMIT,
      remaining: 0,
      exhausted: true,
    };
  }

  const nextCount = currentMax + 1;
  for (const k of keys) {
    inMemoryTrialUsage.set(k, nextCount);
  }

  return {
    allowed: true,
    trialUses: nextCount,
    trialLimit: FREE_TRIAL_LIMIT,
    remaining: Math.max(0, FREE_TRIAL_LIMIT - nextCount),
    exhausted: nextCount >= FREE_TRIAL_LIMIT,
  };
}


function generateDeterministicGroundedResponse(question: string = "", context: any = {}): string {
  const q = question.toLowerCase();
  const m = context?.metrics || {};
  const currSym = context?.currency?.symbol || '$';
  const totalRev = Number(m.totalRevenue || 0).toLocaleString();
  const refundTotal = Number(m.totalRefunds || 0).toLocaleString();
  const refundRate = m.refundRate || 0;
  const mrr = Number(m.mrrEstimate || 0).toLocaleString();
  const aov = Number(m.averageOrderValue || 0).toLocaleString();
  const dateRangeStr = `${context?.dateRange?.start || 'N/A'} to ${context?.dateRange?.end || 'N/A'}`;
  const totalRecs = context?.dateRange?.count || m.totalTransactions || 0;

  // 1. Payment Method / Gateway / Channel inquiry
  if (
    q.includes('payment') ||
    q.includes('method') ||
    q.includes('gateway') ||
    q.includes('stripe') ||
    q.includes('paypal') ||
    q.includes('bank') ||
    q.includes('card') ||
    q.includes('ach') ||
    q.includes('wire') ||
    q.includes('channel') ||
    q.includes('source') ||
    q.includes('checkout')
  ) {
    const methods = context?.paymentMethods || [];
    if (methods.length > 0) {
      const topMethod = methods[0];
      const methodList = methods
        .slice(0, 5)
        .map((pm: any) => `- **${pm.method}:** **${currSym}${Number(pm.revenue).toLocaleString()}** (**${pm.sharePct}%** of revenue, ${pm.completedCount || pm.totalTransactions} completed transactions)`)
        .join('\n');

      return `**${topMethod.method}** is your top payment channel, generating **${currSym}${Number(topMethod.revenue).toLocaleString()}** (**${topMethod.sharePct}%** of revenue).

${methodList}`;
    }
  }

  // 2. Transaction Status / Failure / Pending breakdown inquiry
  if (
    q.includes('status') ||
    q.includes('pending') ||
    q.includes('completed') ||
    q.includes('success rate') ||
    q.includes('rate of completion')
  ) {
    const statuses = context?.statusBreakdown || [];
    if (statuses.length > 0) {
      const statusList = statuses
        .map((st: any) => `- **${st.status}:** **${st.count}** transactions (**${st.percentage}%**, **${currSym}${Number(st.totalAmount).toLocaleString()}**)`)
        .join('\n');

      return `**${m.successfulTransactions || m.transactionCount || 0}** of **${totalRecs}** transactions completed (**${currSym}${totalRev}** net revenue), with a **${refundRate}%** refund leakage rate.

${statusList}`;
    }
  }

  // 3. Peak month / chronological / seasonal inquiry
  if (q.includes('peak') || q.includes('best month') || q.includes('highest month') || q.includes('highest revenue') || q.includes('top month') || q.includes('season')) {
    const monthly = context?.monthlyBreakdown || [];
    if (monthly.length > 0) {
      const peak = [...monthly].sort((a: any, b: any) => b.revenue - a.revenue)[0];
      const lowest = [...monthly].sort((a: any, b: any) => a.revenue - b.revenue)[0];
      return `**${peak.name}** was your highest-revenue month at **${currSym}${Number(peak.revenue).toLocaleString()}** across **${peak.transactions}** completed transactions.

- **Peak month:** **${peak.name}** (**${currSym}${Number(peak.revenue).toLocaleString()}**, ${peak.transactions} transactions)
- **Lowest month:** **${lowest.name}** (**${currSym}${Number(lowest.revenue).toLocaleString()}**, ${lowest.transactions} transactions)`;
    }
  }

  // 4. Specific customer search or customer portfolio concentration
  if (q.includes('concentration') || q.includes('client') || q.includes('customer') || q.includes('account') || q.includes('buyer') || q.includes('who')) {
    const topCusts = context?.topCustomers || [];

    const specificClientMatch = topCusts.find((c: any) => q.includes(c.name.toLowerCase()));
    if (specificClientMatch) {
      return `**${specificClientMatch.name}** contributed **${currSym}${Number(specificClientMatch.total).toLocaleString()}**, or **${specificClientMatch.sharePct}%** of completed revenue, across **${specificClientMatch.count}** transactions.

- **Revenue share:** **${specificClientMatch.sharePct}%** of **${currSym}${totalRev}** total completed revenue
- **Transactions:** **${specificClientMatch.count}** completed`;
    }

    if (topCusts.length > 0) {
      const top5 = topCusts.slice(0, 5);
      const concSummary = context?.customerConcentrationSummary;
      const top1Share = Number(concSummary?.top1SharePct ?? topCusts[0]?.sharePct ?? 0);
      const top5Share = Number(
        concSummary?.top5SharePct ??
          top5.reduce((sum: number, c: any) => sum + Number(c.sharePct || 0), 0).toFixed(1)
      );
      const top10Share = Number(
        concSummary?.top10SharePct ??
          topCusts.slice(0, 10).reduce((sum: number, c: any) => sum + Number(c.sharePct || 0), 0).toFixed(1)
      );
      const totalAccountsCount = Number(concSummary?.totalCustomers ?? topCusts.length);
      const topCustName = topCusts[0]?.name || 'Primary client';

      const isHighRisk =
        top1Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_HIGH_PCT ||
        top5Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_5_HIGH_PCT ||
        top10Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_10_HIGH_PCT;
      const isModerateRisk =
        top1Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_1_MODERATE_PCT ||
        top5Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_5_MODERATE_PCT ||
        top10Share > CUSTOMER_CONCENTRATION_THRESHOLDS.TOP_10_MODERATE_PCT;

      const listStr = top5
        .map((c: any) => `- **${c.name}:** **${currSym}${Number(c.total).toLocaleString()}** (**${c.sharePct}%** of revenue, ${c.count} transactions)`)
        .join('\n');

      let leadSentence = `Revenue is well diversified across **${totalAccountsCount}** client accounts: your top 5 clients make up **${top5Share}%** of revenue and top client **${topCustName}** accounts for **${top1Share}%**.`;
      if (isHighRisk) {
        leadSentence = `Your portfolio carries **High Concentration Risk**: top client **${topCustName}** accounts for **${top1Share}%** of revenue and the top 5 clients account for **${top5Share}%**.`;
      } else if (isModerateRisk) {
        leadSentence = `Your portfolio carries **Moderate Concentration Risk**: top client **${topCustName}** accounts for **${top1Share}%** of revenue, top 5 equal **${top5Share}%**, and top 10 equal **${top10Share}%**.`;
      }

      return `${leadSentence}

${listStr}`;
    }
  }

  // 5. Leakage, refund, and cancellation analysis inquiry
  if (q.includes('leakage') || q.includes('refund') || q.includes('churn') || q.includes('cancel') || q.includes('lost')) {
    const topRefundAccs = context?.refundAnalysis?.topRefundAccounts?.join(', ') || 'None recorded';
    const topRefundCat = context?.refundAnalysis?.topRefundCategory || 'None recorded';
    return `Total revenue leakage is **${currSym}${refundTotal}** (**${refundRate}%** leakage rate across **${m.refundedTransactions || 0}** refunded or cancelled transactions).

- **Top refunded accounts:** **${topRefundAccs}**
- **Most affected stream:** **${topRefundCat}**`;
  }

  // 6. Ticket size, Average Order Value (AOV), and Amount Distribution
  if (q.includes('aov') || q.includes('average order') || q.includes('ticket') || q.includes('largest') || q.includes('smallest') || q.includes('distribution') || q.includes('range')) {
    const dist = context?.amountDistribution || {};
    return `Your average order value (AOV) is **${currSym}${aov}**, with completed orders spanning **${currSym}${Number(dist.min || 0).toLocaleString()}** to **${currSym}${Number(dist.max || 0).toLocaleString()}** (median **${currSym}${Number(dist.median || 0).toLocaleString()}**).

- **Under ${currSym}50:** **${dist.under50 || 0}** transactions
- **${currSym}50 to ${currSym}200:** **${dist.between50and200 || 0}** transactions
- **Over ${currSym}200:** **${dist.over200 || 0}** transactions`;
  }

  // 7. Category, plan, product tier inquiry
  if (q.includes('category') || q.includes('plan') || q.includes('product') || q.includes('tier') || q.includes('segment') || q.includes('stream')) {
    const cats = context?.categories || [];
    const specificCat = cats.find((c: any) => q.includes(c.category.toLowerCase()));
    if (specificCat) {
      let dependenceLabel = 'a balanced share of revenue';
      if (specificCat.percentage > PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT) {
        dependenceLabel = `High dependence (over ${PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT}% of revenue)`;
      } else if (specificCat.percentage >= PRODUCT_DEPENDENCE_THRESHOLDS.MODERATE_SHARE_PCT) {
        dependenceLabel = `Moderate dependence (${PRODUCT_DEPENDENCE_THRESHOLDS.MODERATE_SHARE_PCT}%–${PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT}% of revenue)`;
      }
      return `**${specificCat.category}** generated **${currSym}${Number(specificCat.revenue).toLocaleString()}** (**${specificCat.percentage}%** of revenue across **${specificCat.count || specificCat.transactions || 0}** orders), representing ${dependenceLabel}.`;
    }

    if (cats.length > 0) {
      const topCat = cats[0];
      const catList = cats
        .slice(0, 5)
        .map((c: any) => `- **${c.category}:** **${currSym}${Number(c.revenue).toLocaleString()}** (**${c.percentage}%** of revenue, ${c.count || 0} orders)`)
        .join('\n');
      const dependenceNote =
        topCat.percentage > PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT
          ? ` (High dependence: over ${PRODUCT_DEPENDENCE_THRESHOLDS.HIGH_SHARE_PCT}% of revenue)`
          : topCat.percentage >= PRODUCT_DEPENDENCE_THRESHOLDS.MODERATE_SHARE_PCT
          ? ` (Moderate dependence)`
          : '';
      return `**${topCat.category}** is your largest revenue stream at **${currSym}${Number(topCat.revenue).toLocaleString()}** (**${topCat.percentage}%** of revenue${dependenceNote}).

${catList}`;
    }
  }

  // 8. Forecast, MRR, run-rate prediction inquiry
  if (q.includes('mrr') || q.includes('predict') || q.includes('forecast') || q.includes('run-rate') || q.includes('future') || q.includes('growth')) {
    const fc = context?.forecastSummary || {};
    if (fc.isAvailable === false) {
      return `Current smoothed MRR is **${currSym}${mrr}**, and forward projections are unavailable because forecasts need at least 6 months of history.`;
    }
    const projected = Number(fc.horizonFinalProjected || 0).toLocaleString();
    const lower = Number(fc.horizonFinalLower || 0).toLocaleString();
    const upper = Number(fc.horizonFinalUpper || 0).toLocaleString();
    const delta = fc.monthlyGrowthDelta || 0;
    return `Current smoothed MRR is **${currSym}${mrr}**, with a projected **${fc.horizonMonths || 12}-month** run-rate of **${currSym}${projected}**${fc.isLowConfidence ? ' (low confidence: limited history)' : ''}.

- **Confidence bounds:** **${currSym}${lower}** to **${currSym}${upper}**
- **Monthly trend:** **${delta >= 0 ? '+' : '-'}${currSym}${Math.abs(Number(delta)).toLocaleString()}/month**`;
  }

  // 9. Statistical Anomalies & Outliers
  if (q.includes('anomaly') || q.includes('outlier') || q.includes('deviation') || q.includes('risk') || q.includes('unusual') || q.includes('spike')) {
    const anoms = context?.statisticalAnomalies || [];
    if (anoms.length > 0) {
      const anomList = anoms.slice(0, 4).map((a: any) => `- **${a.title}:** ${a.desc}`).join('\n');
      return `There are **${anoms.length}** key insights detected, led by **${anoms[0].title}**.

${anomList}`;
    }
  }

  // General grounded executive summary
  const topCat = context?.categories?.[0];
  const topMethod = context?.paymentMethods?.[0];
  return `Net realized revenue is **${currSym}${totalRev}** across **${m.successfulTransactions || m.transactionCount || 0}** completed transactions (${dateRangeStr}), with an estimated MRR of **${currSym}${mrr}**.

- **Top stream:** **${topCat?.category || 'Standard'}** (**${currSym}${Number(topCat?.revenue || 0).toLocaleString()}**, **${topCat?.percentage || 0}%** of revenue)
- **Top payment channel:** **${topMethod?.method || 'Standard'}** (**${currSym}${Number(topMethod?.revenue || 0).toLocaleString()}**, **${topMethod?.sharePct || 0}%** of revenue)
- **Refund leakage:** **${currSym}${refundTotal}** (**${refundRate}%** leakage rate)`;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Respect proxy X-Forwarded-For header for accurate IP rate limiting
  app.set("trust proxy", 1);

  // Add JSON parsing middleware
  app.use(express.json());

  // Rate limiters (per IP)
  const advisorLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many AI advisor requests from this IP. Please try again in an hour." },
  });

  const verifyLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, verified: false, error: "Too many payment verification attempts from this IP. Please try again later." },
  });

  const subscriptionInitLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: "Too many checkout initialization requests from this IP. Please try again later." },
  });

  const subscriptionStatusLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { isSubscribed: false, error: "Too many subscription status checks from this IP. Please try again later." },
  });

  const trialLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many trial status requests from this IP. Please try again later." },
  });

  const webhookLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Too many webhook requests from this IP. Please try again later." },
  });

  // API Health Check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Server-tracked free trial status & consumption endpoints
  app.get("/api/trial/status", trialLimiter, async (req, res) => {
    try {
      const status = await getServerTrialUsage(req, res);
      return res.json(status);
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to read trial status" });
    }
  });

  app.post("/api/trial/consume", trialLimiter, async (req, res) => {
    try {
      const email = String(req.body?.email || "").trim();
      if (email) {
        const subStatus = await getSubscriptionRecord(email);
        if (subStatus.isSubscribed) {
          return res.json({
            allowed: true,
            isSubscribed: true,
            subscription: subStatus.subscription,
          });
        }
      }

      const usage = await consumeServerTrialUse(req, res);
      if (!usage.allowed) {
        return res.status(403).json({
          allowed: false,
          trialExceeded: true,
          exhausted: true,
          trialUses: usage.trialUses,
          trialLimit: usage.trialLimit,
          remaining: 0,
          error: "Free trial limit reached (3 of 3 uses used). Upgrade to Pro to continue.",
        });
      }

      return res.json({
        allowed: true,
        isSubscribed: false,
        ...usage,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Failed to consume trial use" });
    }
  });

  // AI Financial Advisor Endpoint (Protected by Firestore Subscription OR Server-Tracked Free Trial + Rate Limit)
  app.post("/api/gemini/advisor", advisorLimiter, async (req, res) => {
    const { question, context, email } = req.body || {};
    if (!question) {
      return res.status(400).json({ error: "Question is required" });
    }

    // Server-side access check: active Firestore subscription OR server-tracked free trial use
    let hasActiveSubscription = false;
    let trialStatus: { trialUses: number; trialLimit: number; remaining: number; exhausted: boolean } | null = null;

    if (email && String(email).trim()) {
      const subRecord = await getSubscriptionRecord(String(email));
      if (subRecord.isSubscribed) {
        hasActiveSubscription = true;
      }
    }

    if (!hasActiveSubscription) {
      const usage = await consumeServerTrialUse(req, res);
      trialStatus = {
        trialUses: usage.trialUses,
        trialLimit: usage.trialLimit,
        remaining: usage.remaining,
        exhausted: usage.exhausted,
      };
      if (!usage.allowed) {
        return res.status(403).json({
          error: "Free trial limit reached (3 of 3 uses used). An active Pro subscription is required.",
          trialExceeded: true,
          ...trialStatus,
        });
      }
    }

    const fallbackResponse = () => {
      const fallbackText = generateDeterministicGroundedResponse(question, context);
      return {
        answer: fallbackText,
        trialStatus,
        groundedMetadata: {
          recordCount: context?.dateRange?.count || 0,
          dateRange: `${context?.dateRange?.start || 'N/A'} – ${context?.dateRange?.end || 'N/A'}`,
          model: 'Deterministic Local Engine',
          isFallback: true,
          sourceLabel: 'Deterministic Local Fallback (Live AI Offline)',
        }
      };
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.json(fallbackResponse());
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          }
        }
      });

      const currSym = context?.currency?.symbol || '$';
      const currCode = context?.currency?.code || 'USD';

      const systemInstruction = `You are a concise, data-grounded Financial Advisor and Senior Revenue Auditor.

RESPONSE RULES:
1. Start EVERY answer with a direct one-sentence answer to the question, followed by at most a short supporting breakdown (bullet points).
2. Keep answers under about 150 words unless the user explicitly asks for detail.
3. Avoid hedging openers such as "it depends on whether", "that depends on", or long preambles. Give the direct answer immediately.
4. Only mention a distinction (such as order count versus revenue, or completed versus refunded volume) when it changes the answer.
5. Never state, estimate, or extrapolate figures that are not in the provided DATASET CONTEXT. If needed details are missing from the context, state what is missing in one short sentence.
6. Field-aware grounding: answer from the specific breakdown asked about (payment methods for channel questions, status breakdown for status questions, customer portfolio for client/concentration questions, categories for product questions).
7. Format monetary values in ${currCode} using ${currSym} (e.g., ${currSym}1,250) and highlight key figures in **bold** using standard Markdown only (never output raw HTML).`;

      const forecastSection =
        context?.forecastSummary?.isAvailable === false
          ? `FORECAST PROJECTION:
- Status: Unavailable (Forecasts need at least 6 months of history.)`
          : `FORECAST PROJECTION (${context?.forecastSummary?.horizonMonths || 12}-Month Horizon):
- Model: ${context?.forecastSummary?.modelType || 'Statistical Forecast'}${context?.forecastSummary?.isLowConfidence ? ' (Low confidence: limited history)' : ''}
- Horizon Run-Rate: ${currSym}${context?.forecastSummary?.horizonFinalProjected !== undefined ? Number(context.forecastSummary.horizonFinalProjected).toLocaleString() : 'N/A'} (Confidence Bounds: ${currSym}${context?.forecastSummary?.horizonFinalLower !== undefined ? Number(context.forecastSummary.horizonFinalLower).toLocaleString() : 'N/A'} – ${currSym}${context?.forecastSummary?.horizonFinalUpper !== undefined ? Number(context.forecastSummary.horizonFinalUpper).toLocaleString() : 'N/A'})
- Monthly Trajectory: ${context?.forecastSummary?.monthlyGrowthDelta >= 0 ? '+' : '-'}${currSym}${context?.forecastSummary?.monthlyGrowthDelta ? Math.abs(Number(context.forecastSummary.monthlyGrowthDelta)).toLocaleString() : '0'}/mo`;

      const promptContext = `USER QUESTION: "${question}"

DATASET CONTEXT (Display Currency: ${currCode} [${currSym}], calculated from ${context?.dateRange?.count || 0} verified transactions spanning ${context?.dateRange?.start || 'N/A'} to ${context?.dateRange?.end || 'N/A'}):
- Total Net Revenue: ${currSym}${context?.metrics?.totalRevenue ? Number(context.metrics.totalRevenue).toLocaleString() : '0'}
- Total Transactions: ${context?.metrics?.totalTransactions || 0} (${context?.metrics?.successfulTransactions || 0} completed, ${context?.metrics?.refundedTransactions || 0} refunds/cancellations)
- Average Order Value (AOV): ${currSym}${context?.metrics?.averageOrderValue ? Number(context.metrics.averageOrderValue).toLocaleString() : '0'}
- Estimated MRR: ${currSym}${context?.metrics?.mrrEstimate ? Number(context.metrics.mrrEstimate).toLocaleString() : '0'}
- Revenue Leakage: ${currSym}${context?.metrics?.totalRefunds ? Number(context.metrics.totalRefunds).toLocaleString() : '0'} (${context?.metrics?.refundRate || 0}% leakage rate)

PAYMENT METHODS & CHANNELS BREAKDOWN:
${context?.paymentMethods?.map((pm: any) => `- ${pm.method}: ${currSym}${Number(pm.revenue).toLocaleString()} (${pm.sharePct}% share, ${pm.completedCount || pm.totalTransactions} txs${pm.refundAmount > 0 ? `, ${currSym}${Number(pm.refundAmount).toLocaleString()} refunds` : ''})`).join('\n') || 'None recorded'}

TRANSACTION STATUS & LIFECYCLE BREAKDOWN:
${context?.statusBreakdown?.map((st: any) => `- ${st.status}: ${st.count} transactions (${st.percentage}%, totaling ${currSym}${Number(st.totalAmount).toLocaleString()})`).join('\n') || 'None recorded'}

PRODUCT & CATEGORY BREAKDOWN:
${context?.categories?.map((c: any) => `- ${c.category}: ${currSym}${Number(c.revenue).toLocaleString()} (${c.percentage}%, ${c.count || 0} orders)`).join('\n') || 'None available'}

MONTHLY TIME SERIES:
${context?.monthlyBreakdown?.map((m: any) => `- ${m.name}: ${currSym}${Number(m.revenue).toLocaleString()} (${m.transactions} txs)`).join('\n') || 'None available'}

TOP CLIENT ACCOUNTS (${context?.customerConcentrationSummary ? `Total accounts: ${context.customerConcentrationSummary.totalCustomers}, Top 1: ${context.customerConcentrationSummary.top1SharePct}%, Top 5: ${context.customerConcentrationSummary.top5SharePct}%, Top 10: ${context.customerConcentrationSummary.top10SharePct}%` : 'Top accounts'}):
${context?.topCustomers?.map((c: any) => `- ${c.name}: ${currSym}${Number(c.total).toLocaleString()} (${c.sharePct}% share across ${c.count} txs)`).join('\n') || 'None available'}

TICKET SIZE & AMOUNT DISTRIBUTION:
- Range: Min ${currSym}${Number(context?.amountDistribution?.min || 0).toLocaleString()}, Max ${currSym}${Number(context?.amountDistribution?.max || 0).toLocaleString()} (Median: ${currSym}${Number(context?.amountDistribution?.median || 0).toLocaleString()})
- Under ${currSym}50: ${context?.amountDistribution?.under50 || 0} txs | ${currSym}50-${currSym}200: ${context?.amountDistribution?.between50and200 || 0} txs | Over ${currSym}200: ${context?.amountDistribution?.over200 || 0} txs

REFUND LEAKAGE DRIVERS:
- Primary Refunded Accounts: ${context?.refundAnalysis?.topRefundAccounts?.join(', ') || 'None'}
- Top Refund Product Stream: ${context?.refundAnalysis?.topRefundCategory || 'None'}

STATISTICAL ANOMALIES & DEVIATIONS DETECTED:
${context?.statisticalAnomalies?.map((a: any) => `- [${a.title}]${a.severity ? ` (Severity: ${a.severity})` : ''}${a.zScore !== undefined ? ` (z-score ${a.zScore})` : ''}: ${a.desc}. Key drivers: ${a.drivers?.items?.join('; ')}`).join('\n') || 'None'}

${forecastSection}

SAMPLE KEY TRANSACTIONS:
${context?.sampleTransactions?.slice(0, 15).map((t: any) => `- Date: ${t.date} | Customer: ${t.customer} | Method: ${t.paymentMethod || 'N/A'} | Plan: ${t.category} | Amount: ${currSym}${Number(t.amount).toLocaleString()} | Status: ${t.status}`).join('\n') || 'None'}

Deliver a direct, concise, field-grounded answer under 150 words starting with one summary sentence.`;

      // Resilient model selection: Use official supported Gemini models from @google/genai guidelines
      const candidateModels = ["gemini-3.7-flash", "gemini-3.1-flash-lite", "gemini-3.1-pro-preview", "gemini-flash-latest"];
      let answerText: string | null = null;
      let usedModel: string = "gemini-3.7-flash";

      for (const modelName of candidateModels) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: promptContext,
            config: {
              systemInstruction,
            },
          });
          if (response.text) {
            answerText = response.text;
            usedModel = modelName;
            break;
          }
        } catch (_modelErr: any) {
          // Model temporarily unavailable (e.g. 503 spike); smoothly cascade to next candidate
          continue;
        }
      }

      if (answerText) {
        return res.json({
          answer: answerText,
          trialStatus,
          groundedMetadata: {
            recordCount: context?.dateRange?.count || 0,
            dateRange: `${context?.dateRange?.start || 'N/A'} – ${context?.dateRange?.end || 'N/A'}`,
            model: usedModel,
            isFallback: false,
            sourceLabel: `Live AI Analysis (${usedModel})`,
          }
        });
      }

      // If all candidate models were unavailable (e.g. 503 high demand spike), return deterministic synthesis
      return res.json(fallbackResponse());
    } catch (error: any) {
      console.error("Gemini Advisor Controller caught error:", error.message || error);
      return res.json(fallbackResponse());
    }
  });

  // Subscription Status Check Endpoint (reads directly from Firestore via Firebase Admin SDK)
  app.get("/api/subscription/status", subscriptionStatusLimiter, async (req, res) => {
    try {
      const email = String(req.query.email || "").trim();
      const result = await getSubscriptionRecord(email);
      return res.json(result);
    } catch (err: any) {
      console.error("Subscription status route error:", err);
      return res.status(500).json({ isSubscribed: false, error: err.message || "Failed to check subscription status" });
    }
  });

  app.post("/api/subscription/status", subscriptionStatusLimiter, async (req, res) => {
    try {
      const email = String(req.body?.email || req.query?.email || "").trim();
      const result = await getSubscriptionRecord(email);
      return res.json(result);
    } catch (err: any) {
      console.error("Subscription status route error:", err);
      return res.status(500).json({ isSubscribed: false, error: err.message || "Failed to check subscription status" });
    }
  });

  // Subscription Checkout Initialization Endpoint
  // Generates a unique server-side tx_ref and binds it in Firestore as "pending" to the subscriber's email & currency
  app.post("/api/subscription/init", subscriptionInitLimiter, async (req, res) => {
    try {
      const rawEmail = String(req.body?.email || "").trim();
      const rawCurrency = String(req.body?.currency || req.body?.planCurrency || "").trim().toUpperCase();
      const customerName = String(req.body?.customer_name || "").trim();

      const email = extractPlainEmail(rawEmail);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({
          success: false,
          error: "A valid subscriber email address is required to initialize checkout.",
        });
      }

      if (!(rawCurrency in SUBSCRIPTION_PLANS)) {
        return res.status(400).json({
          success: false,
          error: `Unsupported plan currency "${rawCurrency}". Supported currencies: ${Object.keys(SUBSCRIPTION_PLANS).join(", ")}.`,
        });
      }

      const plan = SUBSCRIPTION_PLANS[rawCurrency as PlanCurrency];
      const db = getDb();
      if (!db) {
        return res.status(503).json({
          success: false,
          error: "Database service not configured (FIREBASE_SERVICE_ACCOUNT not set or invalid).",
        });
      }

      const txRef = `rev-intel-${Date.now()}-${crypto.randomUUID()}`;
      const nowMs = Date.now();
      const pendingRecord = {
        tx_ref: txRef,
        email,
        currency: plan.currency,
        expectedAmount: plan.minAmount,
        customerName,
        status: "pending",
        createdAt: new Date(nowMs).toISOString(),
        expiresAtMs: nowMs + PENDING_PAYMENT_TTL_MS,
      };

      await db.collection("pending_payments").doc(txRef).set(pendingRecord);

      return res.json({
        success: true,
        tx_ref: txRef,
        email,
        currency: plan.currency,
        amount: plan.minAmount,
      });
    } catch (err: any) {
      console.error("Subscription init error:", err);
      return res.status(500).json({
        success: false,
        error: err.message || "Failed to initialize subscription checkout.",
      });
    }
  });

  // Flutterwave: Server-Side Transaction Verification Endpoint (POST-only)
  // Strictly verifies transaction status, pending tx_ref binding, customer email match, plan amount/currency, and prevents transaction replay
  app.post("/api/flutterwave/verify", verifyLimiter, async (req, res) => {
    try {
      const { transaction_id, tx_ref, customer_name } = req.body || {};
      const ref = transaction_id || tx_ref;

      if (!ref) {
        return res.status(400).json({ success: false, verified: false, error: "Transaction ID or reference is required" });
      }

      const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
      if (!secretKey) {
        return res.status(500).json({ success: false, verified: false, error: "FLUTTERWAVE_SECRET_KEY environment variable is not configured" });
      }

      const db = getDb();
      if (!db) {
        return res.status(503).json({
          success: false,
          verified: false,
          error: "Database service not configured (FIREBASE_SERVICE_ACCOUNT not set or invalid).",
        });
      }

      // If client provided tx_ref, verify there is an active pending record before calling Flutterwave
      const requestedTxRef = typeof tx_ref === "string" ? tx_ref.trim() : "";
      if (requestedTxRef) {
        const preCheckSnap = await db.collection("pending_payments").doc(requestedTxRef).get();
        if (!preCheckSnap.exists) {
          return res.status(400).json({
            success: false,
            verified: false,
            error: "Unknown payment reference. Please initiate checkout again.",
          });
        }
        const preData = preCheckSnap.data() || {};
        if (preData.status !== "pending") {
          return res.status(409).json({
            success: false,
            verified: false,
            error: "This payment reference has already been used.",
          });
        }
      }

      // Query Flutterwave API for authoritative transaction details
      const flwResult = await fetchFlutterwaveTransaction(String(ref), secretKey, false, 8000);
      const data = flwResult.data;

      if (!flwResult.ok || data?.status !== "success" || !data?.data) {
        return res.status(400).json({
          success: false,
          verified: false,
          status: data?.data?.status || "failed",
          error: data?.message || "Transaction not found or could not be verified by Flutterwave",
        });
      }

      const tx = data.data;
      const verifiedTxRef = String(tx.tx_ref || "").trim();

      if (requestedTxRef && verifiedTxRef !== requestedTxRef) {
        return res.status(400).json({
          success: false,
          verified: false,
          error: "Transaction reference mismatch.",
        });
      }

      const txOutcome = await activateSubscriptionFromTransaction(db, tx, "browser", customer_name);

      if (!txOutcome.ok) {
        return res.status(txOutcome.code).json({
          success: false,
          verified: false,
          status: "status" in txOutcome ? txOutcome.status : undefined,
          amount: "amount" in txOutcome ? txOutcome.amount : undefined,
          currency: "currency" in txOutcome ? txOutcome.currency : undefined,
          error: txOutcome.error,
        });
      }

      return res.json({
        success: true,
        verified: true,
        status: "successful",
        firestoreSaved: true,
        subscription: txOutcome.subscriptionRecord,
        transaction: {
          id: tx.id,
          tx_ref: txOutcome.verifiedTxRef,
          flw_ref: tx.flw_ref,
          amount: txOutcome.txAmount,
          currency: txOutcome.txCurrency,
          customer_email: txOutcome.pendingEmail,
          customer_name: txOutcome.subscriberName,
          payment_type: tx.payment_type,
          created_at: tx.created_at,
        },
      });
    } catch (error: any) {
      console.error("Error during Flutterwave verification:", error);
      return res.status(500).json({ success: false, verified: false, error: error.message || "Internal server error during verification" });
    }
  });

  // Flutterwave: Webhook Endpoint
  // Verifies verif-hash, re-verifies charge.completed/successful transactions by ID, matches pending tx_ref,
  // activates subscription idempotently, returns 200 for valid/ignored events, and 500 on transient/config errors.
  app.post("/api/flutterwave/webhook", webhookLimiter, async (req, res) => {
    const receivedAt = new Date().toISOString();
    const incomingHash = req.header("verif-hash");
    const expectedHash = process.env.FLUTTERWAVE_WEBHOOK_HASH;

    const expectedConfigured = typeof expectedHash === "string" && expectedHash.length > 0;
    const expectedLength = typeof expectedHash === "string" ? expectedHash.length : 0;
    const incomingPresent = typeof incomingHash === "string" && incomingHash.length > 0;
    const incomingLength = typeof incomingHash === "string" ? incomingHash.length : 0;

    const isValidHash =
      expectedConfigured &&
      typeof incomingHash === "string" &&
      incomingHash.length === expectedHash!.length &&
      crypto.timingSafeEqual(Buffer.from(incomingHash), Buffer.from(expectedHash!));

    const payload = req.body && typeof req.body === "object" ? req.body : {};
    const event = truncateDiagnosticString(payload.event || "", 200);
    const eventData = payload.data && typeof payload.data === "object" ? payload.data : {};
    const eventStatus = truncateDiagnosticString(eventData.status || "", 200).toLowerCase();
    const txId = truncateDiagnosticString(String(eventData.id || "").trim(), 200);

    const logWebhookDiagnostic = (
      webhookOutcome:
        | "invalid_signature"
        | "ignored_event"
        | "already_used"
        | "reverification_failed"
        | "activation_skipped"
        | "activated"
        | "error",
      details?: { message?: string; reason?: string }
    ) => {
      try {
        if (webhookOutcome === "invalid_signature" && !canLogInvalidSignature()) {
          return;
        }
        const diagDb = getDb();
        if (!diagDb) return;

        const docData: Record<string, any> = {
          receivedAt,
          expectedConfigured,
          expectedLength,
          incomingPresent,
          incomingLength,
          hashValid: isValidHash,
          event,
          eventStatus,
          outcome: webhookOutcome,
        };
        if (txId) {
          docData.transactionId = txId;
        }
        if (details?.message) {
          docData.message = truncateDiagnosticString(details.message, 200);
        }
        if (details?.reason) {
          docData.reason = truncateDiagnosticString(details.reason, 200);
        }

        void diagDb
          .collection("webhook_events")
          .add(docData)
          .catch((logErr: any) => {
            console.error(
              "Best-effort webhook_events log failed:",
              truncateDiagnosticString(logErr?.message || logErr, 200)
            );
          });
      } catch {
        // Best-effort diagnostics must never block or alter the HTTP response
      }
    };

    if (!isValidHash) {
      logWebhookDiagnostic("invalid_signature");
      return res.status(401).json({ error: "Invalid webhook signature" });
    }

    try {
      if (event !== "charge.completed" || eventStatus !== "successful") {
        logWebhookDiagnostic("ignored_event");
        console.log(`[Flutterwave Webhook] event=${event || "unknown"} txId=${txId || "unknown"} outcome=ignored`);
        return res.status(200).json({ received: true, ignored: true });
      }

      if (!txId) {
        logWebhookDiagnostic("ignored_event");
        console.log(`[Flutterwave Webhook] event=${event} txId=unknown outcome=ignored`);
        return res.status(200).json({ received: true, ignored: true });
      }

      const db = getDb();
      const secretKey = process.env.FLUTTERWAVE_SECRET_KEY;
      if (!db || !secretKey) {
        const errMsg = "Payment verification service is unavailable (Firestore or FLUTTERWAVE_SECRET_KEY not configured).";
        logWebhookDiagnostic("error", { message: errMsg });
        console.error("Flutterwave webhook error: Firestore or FLUTTERWAVE_SECRET_KEY is unavailable.");
        return res.status(500).json({
          received: false,
          error: errMsg,
        });
      }

      // Fast idempotency check: ignore if transaction ID is already marked used
      const existingUsedSnap = await db.collection("used_transactions").doc(txId).get();
      if (existingUsedSnap.exists) {
        logWebhookDiagnostic("already_used");
        console.log(`[Flutterwave Webhook] event=${event} txId=${txId} outcome=already used`);
        return res.status(200).json({ received: true, ignored: true, reason: "already_used" });
      }

      // Re-verify transaction directly with Flutterwave API by ID
      const flwResult = await fetchFlutterwaveTransaction(txId, secretKey, true, 5000);
      const data = flwResult.data;

      if (!flwResult.ok || data?.status !== "success" || !data?.data) {
        const flwMsg = data?.message || "Flutterwave transaction re-verification failed.";
        logWebhookDiagnostic("reverification_failed", { message: flwMsg });
        console.error(`Flutterwave webhook re-verification failed for tx ${txId}`);
        return res.status(500).json({
          received: false,
          verified: false,
          error: flwMsg,
        });
      }

      const tx = data.data;
      if (String(tx.id || "").trim() !== txId) {
        logWebhookDiagnostic("activation_skipped", {
          reason: "Re-verified transaction ID does not match webhook event transaction ID.",
        });
        console.log(`[Flutterwave Webhook] event=${event} txId=${txId} outcome=ignored`);
        return res.status(200).json({ received: true, activated: false, ignored: true });
      }

      const outcome = await activateSubscriptionFromTransaction(db, tx, "webhook");
      if (!outcome.ok) {
        const isAlreadyUsed = "alreadyUsed" in outcome && outcome.alreadyUsed;
        const outcomeLabel = isAlreadyUsed ? "already used" : "ignored";
        if (isAlreadyUsed) {
          logWebhookDiagnostic("already_used");
        } else {
          logWebhookDiagnostic("activation_skipped", { reason: outcome.error });
        }
        console.log(`[Flutterwave Webhook] event=${event} txId=${txId} outcome=${outcomeLabel}`);
        return res.status(200).json({ received: true, activated: false, ignored: true });
      }

      logWebhookDiagnostic("activated");
      console.log(`[Flutterwave Webhook] event=${event} txId=${txId} outcome=activated`);
      return res.status(200).json({ received: true, activated: true });
    } catch (error: any) {
      const errMsg = error?.message || "Internal server error processing webhook.";
      logWebhookDiagnostic("error", { message: errMsg });
      console.error("Flutterwave webhook error:", error?.message || error);
      return res.status(500).json({
        received: false,
        error: errMsg,
      });
    }
  });

  // Return JSON 404 for any unmatched /api/* route (prevents SPA HTML fallback)
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found" });
  });

  // Vite middleware for development (started concurrently so port 3000 binds immediately)
  if (process.env.NODE_ENV !== "production") {
    const vitePromise = import("vite")
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: "spa",
        })
      )
      .catch((err) => {
        console.error("Failed to initialize Vite dev server:", err);
        throw err;
      });

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        return vite.middlewares(req, res, next);
      } catch (err) {
        return next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
