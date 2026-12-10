# Tax Desk

A standalone, zero-backend **Capital Gains & FIFO Portfolio Tax Estimator** designed to run directly on **GitHub Pages** (or any static file server).

All holding lots and preferences are persisted locally in your browser via `localStorage`, with JSON and CSV import/export.

---

## Features

- **Multi-Lot FIFO Portfolio:** Add, edit, delete, and group open holding lots by ticker symbol.
- **Visualize Sell Simulator:** Simulate partial or full sells with per-lot FIFO breakdown, STCG/LTCG split, net proceeds after tax, and net profit after tax.
- **Multi-Domicile Rules (`IN`, `US`, `AE`, `RU`):**
  - **India (`IN`):** Domestic listed equity (`.NS`, `.BO`, `.IN`) — ≤12m STCG @ 20%, >12m LTCG @ 12.5% with ₹1,25,000 Sec 112A exemption, STCL → LTCG offset, +4% cess. Foreign shares — ≤24m STCG @ 30% slab estimate, >24m LTCG @ 12.5% (no ₹1.25L exemption), +4% cess.
  - **United States (`US`):** ≤12m STCG @ 24% ordinary estimate, >12m LTCG @ 15% federal estimate, bidirectional loss offset.
  - **UAE / Dubai (`AE`):** 0% personal capital gains tax.
  - **Russia (`RU`):** Domestic/EAEU (`.ME`) — 13% NDFL ≤36m, 0% >36m (Art. 219.1 LTI). Foreign shares — flat 13% NDFL.
- **LTCG Wait Projection:** Calculates the exact future eligibility date, days remaining, and tax savings if you wait for long-term relief.
- **Import / Export:** JSON and CSV import/export (`symbol,quantity,buyPrice,buyDate,notes`).
- **Live FX & Optional Quote/Search Lookup:** Live USD FX rates via `open.er-api.com` (with built-in fallback), built-in offline instrument autocomplete (`js/instruments.js`), and optional CORS-proxy live quote + Yahoo symbol search alongside manual sell price entry.

### Enabling Live Quotes & Yahoo Symbol Search (Optional Cloudflare Worker)
Because GitHub Pages serves static files, browser requests to `query1.finance.yahoo.com` are blocked by Yahoo's CORS policy. To enable live quotes and full Yahoo symbol search:
1. Create a free [Cloudflare Worker](https://workers.cloudflare.com/) and paste [`cloudflare-worker/worker.js`](cloudflare-worker/worker.js).
2. Deploy the Worker and copy its `*.workers.dev` URL.
3. Open the **Settings & Rules** (`☰`) drawer in Tax Desk, paste the Worker URL into **Optional CORS Proxy URL for Live Quotes**, and click **Save Settings**.

> **Note:** Tax rates, holding-period thresholds, and exemptions use static built-in rules and may be out of date. Always verify current facts for your jurisdiction and raise an issue if any rule appears outdated.

---

## Local Development & Tests

Run the unit test suite (Node.js 20+):

```bash
node --test tests/tax-engine.test.mjs
```

Serve locally (since ES modules require HTTP rather than `file://`):

```bash
python -m http.server 8090
# or: npx serve .
```

Then open `http://localhost:8090`.

---

## Deploying to GitHub Pages

1. Push this repository to GitHub with `master` as your default branch.
2. In **Settings → Pages**, set **Source** to **GitHub Actions**.
3. The included [`.github/workflows/pages.yml`](.github/workflows/pages.yml) workflow deploys the static site automatically on every push to `master`.
