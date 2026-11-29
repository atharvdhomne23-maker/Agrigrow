# AGRIGROW

**Transparent Markets. Fair Income. Stronger Farmers.**

AGRIGROW is a farmer-focused mandi price discovery and collective transport prototype. The site keeps the original green-and-cream visual direction.

## Stack

- Static HTML, CSS and JavaScript frontend
- Vercel serverless Node.js API routes
- Firebase Authentication (Email/Password)
- Cloud Firestore via Firebase Admin SDK
- Government of India Open Government Data / AGMARKNET mandi-price dataset

## Deploy on Vercel

1. Import `atharvdhomne23-maker/Agrigrow` from GitHub.
2. Framework Preset: **Other**.
3. Root Directory: repository root (`./`).
4. Leave Build Command and Output Directory empty for the static HTML frontend.
5. Deploy. Vercel installs the `firebase-admin` dependency for the API routes.

## Firebase setup required

1. Create a Firebase project and register a Web App.
2. In Authentication → Sign-in method, enable **Email/Password**.
3. Create a Cloud Firestore database.
4. Open Project settings → Your apps → SDK setup and configuration. Copy the Web App values into `firebase-config.js` (apiKey, authDomain, projectId, appId). These are public client configuration values, not Admin credentials.
5. In Firebase Console → Firestore → Rules, publish the contents of `firestore.rules`.
6. Create a Firebase service account for server-side use. Store the entire service-account JSON as the Vercel environment variable `FIREBASE_SERVICE_ACCOUNT_JSON`. Never commit the private key or put it in browser JavaScript.
7. Redeploy after setting environment variables.

## Government mandi prices

The official data source is the Government of India OGD / AGMARKNET daily mandi-price dataset:
- Resource ID: `9ef84268-d588-465a-a308-a864a43d0070`
- Source fields include state, district, market, commodity, variety, arrival date, minimum, maximum and modal prices.
- Add your own `DATA_GOV_IN_API_KEY` as a Vercel environment variable. Check the dataset's API page on data.gov.in and request API access if the resource page says API access is not enabled for your account.
- API route: `GET /api/market-prices?state=Maharashtra&commodity=Onion&limit=30`

Official dataset: https://data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi  
API details: https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070

The website displays official returned modal prices in a separate panel. The existing net-profit simulator remains clearly labelled as a demo because the government price feed does not supply route distances or truck quotes. Do not treat demo transport estimates as verified live costs.

## API routes

- `GET /api/health` — deployment and environment configuration status (does not expose secrets).
- `GET /api/market-prices` — official daily market-price proxy.
- `GET /api/farmers/me` — current farmer profile (Firebase ID token required).
- `PUT /api/farmers/me` — create/update current farmer profile.
- `GET /api/pools` — list open truck pools (sign-in required).
- `POST /api/pools` — create a pool.
- `GET /api/pools/:poolId` — view a pool.
- `POST /api/pools/:poolId` — join a pool (maximum four members).
- `GET /api/pools/:poolId/messages` — read pool messages (members only).
- `POST /api/pools/:poolId/messages` — send a message (members only).

Pool messages are refreshed by the browser every five seconds; this is polling, not a persistent WebSocket connection.

## Vercel environment variables

| Name | Purpose |
|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Private Firebase Admin service-account JSON |
| `DATA_GOV_IN_API_KEY` | Government data API key |

Set variables for Preview and Production as appropriate, then redeploy.

## Security notes

- The Firebase Admin private key belongs only in Vercel environment variables.
- Firebase client config in `firebase-config.js` contains public app identifiers only.
- API routes verify Firebase ID tokens before farmer, pool and message operations.
- Firestore client writes are denied; writes go through authenticated API routes.
- Never commit `.env`, private keys, or service-account JSON.

## Current implementation status

Backend API routes, Firebase client sign-in UI, pool creation/joining and pool messaging UI are scaffolded. They become operational only after Firebase and Vercel environment configuration is completed and tested. Live market data requires an enabled data.gov.in API key. The existing market-profit calculator still uses prototype sample prices/distances and must not be presented as live verified profit data.

## Local development

```bash
npm install
npx vercel dev
```

Use a local `.env.local` for secrets; it is ignored by Git.
