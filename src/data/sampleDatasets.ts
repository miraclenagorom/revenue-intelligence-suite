import { SampleDataset } from '../types';

// Deterministic Pseudo-Random Number Generator (Linear Congruential Generator)
function createLCG(seed: number) {
  let s = seed;
  return function() {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function formatUTCDate(year: number, monthIndex: number, day: number): string {
  const d = new Date(Date.UTC(year, monthIndex, day));
  return d.toISOString().split('T')[0];
}

// Generate realistic, 100% stable deterministic CSV strings with zero duplicate rows
const generateSaaSDataset = (): string => {
  const rng = createLCG(42);
  const headers = "Date,Amount,Category,Customer,Status,PaymentMethod\n";
  const rows: string[] = [];
  const paymentMethods = ["Stripe", "PayPal", "Bank Transfer", "Credit Card"];
  
  // Create 12 months of subscriptions (fixed 20 per month = 240 records)
  for (let monthOffset = 11; monthOffset >= 0; monthOffset--) {
    const monthIndex = 6 - monthOffset;
    
    // Maturity progress from 0 (month 1) to 1.0 (month 12)
    const prog = (11 - monthOffset) / 11;
    const count = 20; // Fixed deterministic count (240 total records)
    const usedCustomersInMonth = new Set<number>();
    
    for (let i = 0; i < count; i++) {
      const day = Math.floor(rng() * 28) + 1;
      const dateStr = formatUTCDate(2026, monthIndex, day);

      const r = rng();
      let plan = "Basic Plan";
      let amount = 29;
      
      // Organic SaaS tier expansion over time
      if (r < 0.25 + prog * 0.25) {
        plan = "Enterprise Plan";
        amount = 499;
      } else if (r < 0.70 + prog * 0.15) {
        plan = "Pro Plan";
        amount = 99;
      }
      
      // Use each customer at most once within each month
      let customerNum = Math.floor(rng() * 120) + 1;
      while (usedCustomersInMonth.has(customerNum)) {
        customerNum = (customerNum % 120) + 1;
      }
      usedCustomersInMonth.add(customerNum);
      const customer = `Client_${customerNum}`;

      // Healthy 93% success rate with occasional refunds/cancellations
      const statusRoll = rng();
      let status = "Completed";
      if (statusRoll < 0.04) status = "Refunded";
      else if (statusRoll < 0.07) status = "Cancelled";
      
      const method = paymentMethods[Math.floor(rng() * paymentMethods.length)];
      rows.push(`${dateStr},${amount},${plan},${customer},${status},${method}`);
    }
  }
  return headers + rows.join("\n");
};

const generateEcomDataset = (): string => {
  const rng = createLCG(1337);
  const headers = "Transaction Date,Sales Amount,Product Type,Customer ID,Payment Status,Source\n";
  const rows: string[] = [];
  const productCategories = ["Electronics", "Apparel", "Home Office", "Sports Gear"];
  const sources = ["Shopify", "Amazon", "Instagram Shop", "Direct Checkout"];
  const statuses = ["Completed", "Completed", "Refunded", "Completed"];
  const seenKeys = new Set<string>();
  
  for (let monthOffset = 11; monthOffset >= 0; monthOffset--) {
    const monthIndex = 6 - monthOffset;
    
    const count = 30; // Fixed deterministic count (360 total records)
    for (let i = 0; i < count; i++) {
      const day = Math.floor(rng() * 28) + 1;
      const dateStr = formatUTCDate(2026, monthIndex, day);
      const cat = productCategories[Math.floor(rng() * productCategories.length)];
      const amount = Math.floor(rng() * 250) + 15;
      let customerNum = Math.floor(rng() * 250) + 100;
      const status = rng() > 0.06 ? "Completed" : statuses[Math.floor(rng() * statuses.length)];
      const source = sources[Math.floor(rng() * sources.length)];

      // Ensure zero duplicate (date + amount + customer + category) rows
      while (seenKeys.has(`${dateStr}||${amount}||Buyer_${customerNum}||${cat}`)) {
        customerNum = 100 + ((customerNum - 100 + 1) % 250);
      }
      const customer = `Buyer_${customerNum}`;
      seenKeys.add(`${dateStr}||${amount}||${customer}||${cat}`);
      
      rows.push(`${dateStr},${amount},${cat},${customer},${status},${source}`);
    }
  }
  return headers + rows.join("\n");
};

const generateServicesDataset = (): string => {
  const rng = createLCG(999);
  const headers = "Invoice Issued,Billing Total,Service Segment,Client,Payment Status,Platform\n";
  const rows: string[] = [];
  const segments = ["Growth Consulting", "Custom Data Pipeline", "Funnels Optimization", "UX Product Review"];
  const platforms = ["Direct ACH", "Wire", "Stripe Invoice", "Credit Card"];
  const statuses = ["Completed", "Completed", "Pending", "Completed", "Cancelled"];
  const seenKeys = new Set<string>();
  
  for (let monthOffset = 11; monthOffset >= 0; monthOffset--) {
    const monthIndex = 6 - monthOffset;
    
    const count = 6; // Fixed deterministic count (72 total records)
    for (let i = 0; i < count; i++) {
      const day = Math.floor(rng() * 28) + 1;
      const dateStr = formatUTCDate(2026, monthIndex, day);
      const segment = segments[Math.floor(rng() * segments.length)];
      const amount = [1500, 3000, 5000, 12000][Math.floor(rng() * 4)];
      let customerNum = Math.floor(rng() * 25) + 1;
      const status = rng() > 0.12 ? "Completed" : statuses[Math.floor(rng() * statuses.length)];
      const platform = platforms[Math.floor(rng() * platforms.length)];

      // Spread invoice dates and avoid a client repeating the same segment and amount on one date
      while (seenKeys.has(`${dateStr}||${amount}||Enterprise_${customerNum}||${segment}`)) {
        customerNum = (customerNum % 25) + 1;
      }
      const customer = `Enterprise_${customerNum}`;
      seenKeys.add(`${dateStr}||${amount}||${customer}||${segment}`);
      
      rows.push(`${dateStr},${amount},${segment},${customer},${status},${platform}`);
    }
  }
  return headers + rows.join("\n");
};

// Static pre-generated instances ensuring constant row counts
const saasData = generateSaaSDataset();
const ecomData = generateEcomDataset();
const servicesData = generateServicesDataset();

export const sampleDatasets: SampleDataset[] = [
  {
    name: "SaaS Subscription Model",
    description: "Multi-tiered SaaS recurring revenue with plans, trial conversions, refunds, and standard payment channels.",
    icon: "Layers",
    data: saasData
  },
  {
    name: "E-Commerce Retail Sales",
    description: "High-volume consumer orders across categories with multi-channel payment sources and refund rates.",
    icon: "ShoppingBag",
    data: ecomData
  },
  {
    name: "Consulting & Professional Services",
    description: "High-value corporate invoices with multiple service tiers, payment statuses, and long sales cycles.",
    icon: "Briefcase",
    data: servicesData
  }
];
