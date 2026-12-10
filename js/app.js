import {
  TAX_COUNTRIES,
  estimateCapitalGains,
  inferExchangeCountry,
  inferNativeCurrency
} from './tax-engine.js';
import {
  SAMPLE_LOTS,
  exportLotsCsv,
  exportLotsJson,
  importLotsFromText,
  loadLots,
  loadPrefs,
  saveLots,
  savePrefs,
  validateLotInput
} from './storage.js';
import { convertCurrency, fetchLiveFxRates, fetchLiveQuote, getFxRates, searchYahooSymbols } from './quotes.js';
import { searchLocalInstruments } from './instruments.js';

const CURRENCY_SYMBOLS = {
  USD: '$', INR: '₹', EUR: '€', GBP: '£', AED: 'د.إ ', RUB: '₽',
  CAD: 'C$', AUD: 'A$', JPY: '¥', HKD: 'HK$', CHF: 'CHF ', CNY: '¥', BRL: 'R$', KRW: '₩'
};

let lots = loadLots();
let prefs = loadPrefs();
let selectedSymbol = '';
let savedSellDateBeforeWait = null;

const el = id => document.getElementById(id);

function formatMoney(val, curr = 'USD') {
  if (!Number.isFinite(val)) return '--';
  const sym = CURRENCY_SYMBOLS[curr] || `${curr} `;
  const abs = Math.abs(val).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return val < 0 ? `-${sym}${abs}` : `${sym}${abs}`;
}

function showToast(msg) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.add('hidden'), 2800);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function uniqueSymbols() {
  return [...new Set(lots.map(l => l.symbol))].sort();
}

function renderHoldings() {
  const syms = uniqueSymbols();
  el('sumSymbols').textContent = String(syms.length);
  el('sumLots').textContent = String(lots.length);

  const countryCode = el('taxCountrySelect').value;
  const targetCurrency = TAX_COUNTRIES[countryCode]?.currency || 'USD';
  const fx = getFxRates();
  const totalInvested = lots.reduce(
    (acc, l) => acc + convertCurrency(l.quantity * l.buyPrice, inferNativeCurrency(l.symbol), targetCurrency, fx),
    0
  );
  el('sumInvestedLbl').textContent = `Total Invested (${targetCurrency} Eq.)`;
  el('sumInvestedUsd').textContent = formatMoney(totalInvested, targetCurrency);

  const container = el('holdingsContainer');
  if (lots.length === 0) {
    container.innerHTML = `
      <div class="holdings-empty">
        <p style="margin: 0 0 0.75rem;">No holding lots saved in this browser yet.</p>
        <button type="button" class="btn btn-primary btn-sm" id="btnEmptyAdd">+ Add Holding Lot</button>
        <button type="button" class="btn btn-sm" id="btnEmptySample">Load Sample Portfolio</button>
      </div>`;
    el('btnEmptyAdd')?.addEventListener('click', () => openLotModal());
    el('btnEmptySample')?.addEventListener('click', loadSamplePortfolio);
    syncSymbolSelectors(syms);
    runEstimate();
    return;
  }

  if (!selectedSymbol || !syms.includes(selectedSymbol)) {
    selectedSymbol = syms[0];
  }

  container.innerHTML = syms.map(sym => {
    const symLots = lots.filter(l => l.symbol === sym).sort((a, b) => a.buyDate.localeCompare(b.buyDate));
    const curr = inferNativeCurrency(sym);
    const exch = inferExchangeCountry(sym);
    const isForeign = exch !== countryCode;
    const totalQty = symLots.reduce((a, l) => a + l.quantity, 0);
    const totalCost = symLots.reduce((a, l) => a + l.quantity * l.buyPrice, 0);
    const avgBuy = totalCost / totalQty;

    return `
      <div class="symbol-group ${sym === selectedSymbol ? 'active' : ''}" data-symbol="${escapeHtml(sym)}">
        <div class="symbol-group-head">
          <div class="symbol-badge-row">
            <span class="symbol-ticker mono-num">${escapeHtml(sym)}</span>
            <span class="pill">${escapeHtml(curr)}</span>
            ${isForeign ? `<span class="pill pill-foreign">Foreign (${escapeHtml(exch)})</span>` : ''}
          </div>
          <div style="display:flex; align-items:center; gap:0.5rem;">
            <span class="mono-num" style="font-size:0.75rem; color:var(--text-muted);">
              ${totalQty} @ avg ${escapeHtml(formatMoney(avgBuy, curr))}
            </span>
            <button type="button" class="btn btn-primary btn-sm" data-action="visualize" data-symbol="${escapeHtml(sym)}">Visualize Sell</button>
          </div>
        </div>
        <div>
          ${symLots.map(l => `
            <div class="lot-row">
              <div><strong class="mono-num">${l.quantity}</strong> <span style="color:var(--text-dim);">@ ${escapeHtml(formatMoney(l.buyPrice, curr))}</span></div>
              <div class="mono-num" style="color:var(--text-muted);">${escapeHtml(l.buyDate)}</div>
              <div style="color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(l.notes || '')}</div>
              <div class="lot-actions">
                <button type="button" class="btn btn-sm" data-action="edit" data-id="${escapeHtml(l.id)}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${escapeHtml(l.id)}">Del</button>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }).join('');

  syncSymbolSelectors(syms);
  runEstimate();
}

function syncSymbolSelectors(syms) {
  const symSelect = el('taxSymbolSelect');
  symSelect.innerHTML = syms.length === 0
    ? '<option value="">-- No symbols --</option>'
    : syms.map(s => `<option value="${escapeHtml(s)}" ${s === selectedSymbol ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('');

  const lotSelect = el('taxLotScopeSelect');
  const currentLotId = lotSelect.value;
  const symLots = lots.filter(l => l.symbol === selectedSymbol).sort((a, b) => a.buyDate.localeCompare(b.buyDate));
  lotSelect.innerHTML = '<option value="">All Lots (FIFO)</option>' + symLots.map(l =>
    `<option value="${escapeHtml(l.id)}" ${l.id === currentLotId ? 'selected' : ''}>${escapeHtml(l.buyDate)} — ${l.quantity} @ ${l.buyPrice}</option>`
  ).join('');

  const priceInput = el('taxSellPriceInput');
  if (priceInput.dataset.symbol !== selectedSymbol) {
    priceInput.value = '';
    priceInput.dataset.symbol = selectedSymbol;
  }
}

function updateCountryUi() {
  const code = el('taxCountrySelect').value;
  const info = TAX_COUNTRIES[code];
  el('wrapExemptionChk').classList.toggle('hidden', !info || info.annualLtcgExemption <= 0);
  el('wrapCessChk').classList.toggle('hidden', !info || info.cessRatePct <= 0);
}

function runEstimate() {
  const errEl = el('taxErrorBanner');
  const resultsWrap = el('taxResultsWrap');
  const ruleSummaryEl = el('taxRuleSummary');
  const warnEl = el('taxForeignWarning');

  errEl.classList.add('hidden');
  warnEl.classList.add('hidden');

  if (!selectedSymbol || lots.filter(l => l.symbol === selectedSymbol).length === 0) {
    el('taxTargetTitle').textContent = 'Select a holding or add a lot';
    el('taxRegimeBadge').textContent = '--';
    ruleSummaryEl.classList.add('hidden');
    resultsWrap.classList.add('hidden');
    return;
  }

  const countryCode = el('taxCountrySelect').value;
  const sellPriceRaw = el('taxSellPriceInput').value.trim();
  const sellPrice = Number(sellPriceRaw);
  const sellDate = el('taxSellDateInput').value || new Date().toISOString().slice(0, 10);
  const qtyRaw = el('taxQtyInput').value.trim();
  const quantity = qtyRaw === '' ? null : Number(qtyRaw);
  const lotId = el('taxLotScopeSelect').value || null;

  el('taxTargetTitle').textContent = `${selectedSymbol} (${inferNativeCurrency(selectedSymbol)})`;

  if (sellPriceRaw === '') {
    el('taxRegimeBadge').textContent = TAX_COUNTRIES[countryCode]?.countryName || '--';
    ruleSummaryEl.textContent = 'Please enter a simulated sell price above to calculate capital gains tax.';
    ruleSummaryEl.classList.remove('hidden');
    resultsWrap.classList.add('hidden');
    return;
  }

  try {
    const res = estimateCapitalGains({
      countryCode,
      symbol: selectedSymbol,
      lots,
      lotId,
      sellPrice,
      sellDate,
      quantity,
      applyExemption: el('taxExemptionChk').checked,
      includeCess: el('taxCessChk').checked
    });

    const curr = res.currency;
    el('taxRegimeBadge').textContent = res.taxRegimeLabel;
    ruleSummaryEl.textContent = res.ruleSummary;
    ruleSummaryEl.classList.remove('hidden');

    if (res.domicileWarning) {
      warnEl.textContent = res.domicileWarning;
      warnEl.classList.remove('hidden');
    }

    el('resTotalTax').textContent = formatMoney(res.totalTax, curr);
    el('resNetProceeds').textContent = formatMoney(res.netProceedsAfterTax, curr);
    el('resPreTaxGain').textContent = formatMoney(res.totalGain, curr);
    el('resPreTaxGain').className = `summary-val mono-num ${res.totalGain >= 0 ? 'text-green' : 'text-red'}`;
    el('resNetProfit').textContent = formatMoney(res.netProfitAfterTax, curr);
    el('resNetProfit').className = `summary-val mono-num ${res.netProfitAfterTax >= 0 ? 'text-green' : 'text-red'}`;

    el('bucketPrimaryTitle').textContent = res.primaryTaxLabel;
    el('stQty').textContent = String(res.shortTermQuantity);
    el('stGain').textContent = formatMoney(res.shortTermGain, curr);
    el('stTaxable').textContent = formatMoney(res.shortTermTaxableGain, curr);
    el('stTax').textContent = formatMoney(res.shortTermTotalTax, curr);
    el('stPayout').textContent = formatMoney(res.shortTermNetPayout, curr);

    el('bucketLongTerm').classList.toggle('hidden', !res.splitByHoldingPeriod);
    el('bucketLongTermTitle').textContent = res.longTermTaxLabel;
    el('ltQty').textContent = String(res.longTermQuantity);
    el('ltGain').textContent = formatMoney(res.longTermGain, curr);
    el('ltExemption').textContent = formatMoney(res.longTermExemptionApplied, curr);
    el('ltTax').textContent = formatMoney(res.longTermTotalTax, curr);
    el('ltPayout').textContent = formatMoney(res.longTermNetPayout, curr);

    const showProj = res.longTermReliefAvailable && res.projectedLtcgDaysRemaining > 0;
    el('projectionBox').classList.toggle('hidden', !showProj);
    el('wrapWaitLtcgChk').classList.toggle('hidden', !res.longTermReliefAvailable);
    if (showProj) {
      el('projectionTitle').textContent = res.projectionLabel || 'If Held Until Long-Term';
      el('projDate').textContent = res.projectedLtcgEligibleDate;
      el('projDays').textContent = `${res.projectedLtcgDaysRemaining} days`;
      el('projTax').textContent = formatMoney(res.projectedLtcgTotalTax, curr);
      el('projSavings').textContent = formatMoney(res.projectedLtcgTaxSavings, curr);
      el('projPayout').textContent = formatMoney(res.projectedLtcgNetPayout, curr);
    }

    el('lotBreakdownList').innerHTML = res.lotBreakdowns.map(b => `
      <div class="lot-breakdown-item">
        <div style="display:flex; justify-content:space-between; margin-bottom:0.2rem;">
          <strong class="mono-num">${escapeHtml(b.buyDate)} (${b.holdingDays}d &bull; ${b.isLongTerm ? 'LTCG' : 'STCG'})</strong>
          <span class="mono-num text-amber">Tax: ${escapeHtml(formatMoney(b.estimatedTax, curr))}</span>
        </div>
        <div style="display:flex; justify-content:space-between; color:var(--text-muted);">
          <span>Qty ${b.quantity} @ ${escapeHtml(formatMoney(b.buyPrice, curr))} &rarr; ${escapeHtml(formatMoney(b.sellPrice, curr))}</span>
          <span class="${b.gain >= 0 ? 'text-green' : 'text-red'}">Gain: ${escapeHtml(formatMoney(b.gain, curr))}</span>
        </div>
      </div>
    `).join('');

    resultsWrap.classList.remove('hidden');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
    resultsWrap.classList.add('hidden');
  }
}

function openLotModal(lot = null) {
  el('lotModalErr').classList.add('hidden');
  el('symbolSearchResults').classList.add('hidden');
  el('lotModalTitle').textContent = lot ? 'Edit Holding Lot' : 'Add Holding Lot';
  el('lotIdInput').value = lot ? lot.id : '';
  el('lotSymbolInput').value = lot ? lot.symbol : (selectedSymbol || '');
  el('lotQtyInput').value = lot ? String(lot.quantity) : '1';
  el('lotBuyPriceInput').value = lot ? String(lot.buyPrice) : '';
  el('lotBuyDateInput').value = lot ? lot.buyDate : new Date().toISOString().slice(0, 10);
  el('lotNotesInput').value = lot ? lot.notes : '';
  el('lotModal').showModal();
}

let symbolSearchTimer = null;

function renderSymbolSearchResults(items) {
  const box = el('symbolSearchResults');
  if (!items || items.length === 0) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.innerHTML = items.map(item => `
    <button type="button" class="symbol-ac-item" data-pick-symbol="${escapeHtml(item.symbol)}">
      <span>
        <strong class="mono-num text-cyan">${escapeHtml(item.symbol)}</strong>
        <span style="color:var(--text-muted); margin-left:0.35rem;">${escapeHtml(item.name || '')}</span>
      </span>
      <span class="pill">${escapeHtml(item.exchange || '')}</span>
    </button>
  `).join('');
  box.classList.remove('hidden');
}

el('lotSymbolInput').addEventListener('input', () => {
  const q = el('lotSymbolInput').value.trim();
  if (!q) {
    renderSymbolSearchResults([]);
    return;
  }
  const local = searchLocalInstruments(q, 8);
  renderSymbolSearchResults(local);

  clearTimeout(symbolSearchTimer);
  if (prefs.quoteProxyUrl && q.length >= 2) {
    symbolSearchTimer = setTimeout(async () => {
      try {
        const remote = await searchYahooSymbols(q, prefs.quoteProxyUrl);
        if (remote.length > 0 && el('lotSymbolInput').value.trim() === q) {
          const seen = new Set(remote.map(r => r.symbol));
          const merged = [...remote, ...local.filter(l => !seen.has(l.symbol))].slice(0, 8);
          renderSymbolSearchResults(merged);
        }
      } catch {
        // Keep local results silently
      }
    }, 250);
  }
});

el('symbolSearchResults').addEventListener('click', e => {
  const btn = e.target.closest('button[data-pick-symbol]');
  if (!btn) return;
  el('lotSymbolInput').value = btn.dataset.pickSymbol;
  renderSymbolSearchResults([]);
  el('lotQtyInput').focus();
});

function loadSamplePortfolio() {
  lots = SAMPLE_LOTS.map(validateLotInput);
  saveLots(lots);
  selectedSymbol = lots[0]?.symbol || '';
  renderHoldings();
  showToast('Loaded sample portfolio lots');
}

function toggleDrawer(open) {
  el('menuDrawer').classList.toggle('open', open);
  el('drawerBackdrop').classList.toggle('open', open);
  el('btnMenu').setAttribute('aria-expanded', open ? 'true' : 'false');
}

function renderRulesReference() {
  el('rulesReferenceList').innerHTML = Object.values(TAX_COUNTRIES).map(c => `
    <div style="padding:0.55rem 0.65rem; border-radius:8px; background:var(--bg-card); border:1px solid var(--border-subtle); font-size:0.74rem;">
      <strong style="color:var(--accent-cyan);">${escapeHtml(c.countryName)} (${escapeHtml(c.countryCode)})</strong>
      <div style="color:var(--text-muted); margin-top:0.2rem;">${escapeHtml(c.summary)}</div>
    </div>
  `).join('');
}

// Event bindings
el('taxSellDateInput').value = new Date().toISOString().slice(0, 10);
el('taxCountrySelect').value = prefs.countryCode || 'IN';
el('quoteProxyInput').value = prefs.quoteProxyUrl || '';
updateCountryUi();
renderRulesReference();

el('btnAddLot').addEventListener('click', () => openLotModal());
el('btnCloseLotModal').addEventListener('click', () => el('lotModal').close());
el('btnCancelLotModal').addEventListener('click', () => el('lotModal').close());

el('lotForm').addEventListener('submit', e => {
  e.preventDefault();
  try {
    const id = el('lotIdInput').value || undefined;
    const existing = id ? lots.find(l => l.id === id) : null;
    const lot = validateLotInput({
      id,
      symbol: el('lotSymbolInput').value,
      quantity: el('lotQtyInput').value,
      buyPrice: el('lotBuyPriceInput').value,
      buyDate: el('lotBuyDateInput').value,
      notes: el('lotNotesInput').value,
      createdAtEpochMs: existing?.createdAtEpochMs
    });
    if (existing) {
      lots = lots.map(l => (l.id === lot.id ? lot : l));
    } else {
      lots = [...lots, lot];
    }
    saveLots(lots);
    selectedSymbol = lot.symbol;
    el('lotModal').close();
    renderHoldings();
    showToast(`Saved ${lot.symbol} lot`);
  } catch (err) {
    el('lotModalErr').textContent = err.message;
    el('lotModalErr').classList.remove('hidden');
  }
});

el('holdingsContainer').addEventListener('click', e => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'visualize') {
    selectedSymbol = btn.dataset.symbol;
    el('taxLotScopeSelect').value = '';
    el('taxWaitLtcgChk').checked = false;
    savedSellDateBeforeWait = null;
    renderHoldings();
  } else if (action === 'edit') {
    const lot = lots.find(l => l.id === btn.dataset.id);
    if (lot) openLotModal(lot);
  } else if (action === 'delete') {
    lots = lots.filter(l => l.id !== btn.dataset.id);
    saveLots(lots);
    renderHoldings();
    showToast('Deleted holding lot');
  }
});

el('taxCountrySelect').addEventListener('change', () => {
  prefs.countryCode = el('taxCountrySelect').value;
  savePrefs(prefs);
  updateCountryUi();
  renderHoldings();
});

el('taxSymbolSelect').addEventListener('change', () => {
  selectedSymbol = el('taxSymbolSelect').value;
  el('taxLotScopeSelect').value = '';
  el('taxWaitLtcgChk').checked = false;
  savedSellDateBeforeWait = null;
  renderHoldings();
});

['taxQtyInput', 'taxSellPriceInput', 'taxLotScopeSelect', 'taxExemptionChk', 'taxCessChk'].forEach(id => {
  el(id).addEventListener('input', runEstimate);
  el(id).addEventListener('change', runEstimate);
});

el('taxSellDateInput').addEventListener('change', () => {
  el('taxWaitLtcgChk').checked = false;
  savedSellDateBeforeWait = null;
  runEstimate();
});

el('taxWaitLtcgChk').addEventListener('change', () => {
  if (!selectedSymbol) return;
  if (el('taxWaitLtcgChk').checked) {
    const sellPrice = Number(el('taxSellPriceInput').value);
    if (!Number.isFinite(sellPrice) || sellPrice <= 0) {
      el('taxWaitLtcgChk').checked = false;
      el('taxSellPriceInput').focus();
      showToast('Please enter a sell price first');
      return;
    }
    savedSellDateBeforeWait = el('taxSellDateInput').value;
    const est = estimateCapitalGains({
      countryCode: el('taxCountrySelect').value,
      symbol: selectedSymbol,
      lots,
      lotId: el('taxLotScopeSelect').value || null,
      sellPrice,
      sellDate: savedSellDateBeforeWait,
      quantity: el('taxQtyInput').value ? Number(el('taxQtyInput').value) : null
    });
    if (est.projectedLtcgDaysRemaining > 0) {
      el('taxSellDateInput').value = est.projectedLtcgEligibleDate;
    }
  } else if (savedSellDateBeforeWait) {
    el('taxSellDateInput').value = savedSellDateBeforeWait;
    savedSellDateBeforeWait = null;
  }
  runEstimate();
});

el('btnFetchQuote').addEventListener('click', async () => {
  if (!selectedSymbol) return;
  try {
    const q = await fetchLiveQuote(selectedSymbol, prefs.quoteProxyUrl);
    el('taxSellPriceInput').value = String(q.price);
    el('taxSellPriceInput').dataset.symbol = selectedSymbol;
    runEstimate();
    showToast(`Fetched ${q.symbol}: ${q.price} (${q.source})`);
  } catch (err) {
    const msg = `Live quote unavailable for ${selectedSymbol} (${err.message}). Please enter the sell price manually.`;
    el('taxErrorBanner').textContent = msg;
    el('taxErrorBanner').classList.remove('hidden');
    el('taxSellPriceInput').focus();
    showToast('Please enter sell price manually');
  }
});

el('btnLoadSample').addEventListener('click', loadSamplePortfolio);

// Import / Export
el('btnImportExport').addEventListener('click', () => {
  el('ioErr').classList.add('hidden');
  el('ioTextArea').value = exportLotsJson(lots);
  el('ioModal').showModal();
});
el('btnCloseIoModal').addEventListener('click', () => el('ioModal').close());

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

el('btnDownloadJson').addEventListener('click', () => downloadFile('tax-desk-lots.json', exportLotsJson(lots), 'application/json'));
el('btnDownloadCsv').addEventListener('click', () => downloadFile('tax-desk-lots.csv', exportLotsCsv(lots), 'text/csv'));
el('btnClearAllLots').addEventListener('click', () => {
  lots = [];
  saveLots(lots);
  el('ioModal').close();
  renderHoldings();
  showToast('Cleared all holding lots');
});

function handleImport(mode) {
  try {
    const imported = importLotsFromText(el('ioTextArea').value);
    if (mode === 'replace') {
      lots = imported;
    } else {
      const byId = new Map(lots.map(l => [l.id, l]));
      for (const item of imported) byId.set(item.id, item);
      lots = [...byId.values()];
    }
    saveLots(lots);
    el('ioModal').close();
    renderHoldings();
    showToast(`Imported ${imported.length} lot(s)`);
  } catch (err) {
    el('ioErr').textContent = err.message;
    el('ioErr').classList.remove('hidden');
  }
}

el('btnImportMerge').addEventListener('click', () => handleImport('merge'));
el('btnImportReplace').addEventListener('click', () => handleImport('replace'));

// Drawer
el('btnMenu').addEventListener('click', () => toggleDrawer(true));
el('btnCloseDrawer').addEventListener('click', () => toggleDrawer(false));
el('drawerBackdrop').addEventListener('click', () => toggleDrawer(false));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') toggleDrawer(false);
});
el('btnSavePrefs').addEventListener('click', () => {
  prefs.quoteProxyUrl = el('quoteProxyInput').value.trim();
  savePrefs(prefs);
  toggleDrawer(false);
  showToast('Settings saved');
});

// Boot
renderHoldings();
fetchLiveFxRates().then(({ live }) => {
  el('fxStatusPill').textContent = live ? 'FX: Live' : 'FX: Defaults';
  renderHoldings();
});
