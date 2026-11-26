# Automatic Revenue Calculator

An interactive revenue intelligence suite that parses uploaded financial CSV datasets, extracts KPIs, models statistical forecasts, runs Gemini-powered grounded analysis, and exports executive PDF reports.

## Getting Started

```bash
npm install
npm run dev
```

For production:

```bash
npm run build
npm start
```

## Environment Variables

Configure the following environment variables before running the application:

| Variable | Scope | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server | Google Gemini API key for `/api/gemini/advisor` analysis. |
| `APP_URL` | Server | Base URL where the application is hosted. |
| `VITE_FLUTTERWAVE_PUB` | Client | Flutterwave public key used to launch the checkout modal. |
| `FLUTTERWAVE_SECRET_KEY` | Server | Flutterwave secret key used for server-side transaction verification (`/api/flutterwave/verify` and `/api/flutterwave/webhook`). |
| `FLUTTERWAVE_WEBHOOK_HASH` | Server | Secret webhook hash configured in your Flutterwave dashboard and verified against the incoming `verif-hash` header on `POST /api/flutterwave/webhook`. |
| `FIREBASE_SERVICE_ACCOUNT` | Server | Firebase Admin service account JSON (or path/base64) used for Firestore persistence (`pending_payments`, `used_transactions`, `subscribers`, and `trial_usage`). |
