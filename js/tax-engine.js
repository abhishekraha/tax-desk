/**
 * Modular Capital Gains Tax Engine (ES Module)
 * Supports India (IN), United States (US), UAE / Dubai (AE), and Russia (RU)
 * with FIFO lot allocation, domestic vs. foreign asset detection, loss offsets,
 * annual LTCG exemptions, cess, and holding-period relief projections.
 */

const EPSILON = 1e-9;

const SUFFIX_TO_COUNTRY = Object.freeze({
  '.NS': 'IN',
  '.BO': 'IN',
  '.IN': 'IN',
  '.L': 'GB',
  '.LON': 'GB',
  '.TO': 'CA',
  '.V': 'CA',
  '.T': 'JP',
  '.SS': 'CN',
  '.SZ': 'CN',
  '.SA': 'BR',
  '.DE': 'DE',
  '.F': 'DE',
  '.PA': 'FR',
  '.HK': 'HK',
  '.AX': 'AU',
  '.SW': 'CH',
  '.KS': 'KR',
  '.KQ': 'KR',
  '.ME': 'RU',
  '.DU': 'AE',
  '.AD': 'AE',
  '.AE': 'AE',
  '.US': 'US',
  '.A': 'US',
  '.B': 'US'
});

const SUFFIX_TO_CURRENCY = Object.freeze({
  '.NS': 'INR',
  '.BO': 'INR',
  '.IN': 'INR',
  '.L': 'GBP',
  '.LON': 'GBP',
  '.TO': 'CAD',
  '.V': 'CAD',
  '.T': 'JPY',
  '.SS': 'CNY',
  '.SZ': 'CNY',
  '.SA': 'BRL',
  '.DE': 'EUR',
  '.F': 'EUR',
  '.PA': 'EUR',
  '.HK': 'HKD',
  '.AX': 'AUD',
  '.SW': 'CHF',
  '.KS': 'KRW',
  '.KQ': 'KRW',
  '.ME': 'RUB',
  '.DU': 'AED',
  '.AD': 'AED',
  '.AE': 'AED'
});

export function inferExchangeCountry(symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  if (!s) return 'US';
  const dotIdx = s.lastIndexOf('.');
  if (dotIdx >= 0) {
    const suffix = s.slice(dotIdx);
    return SUFFIX_TO_COUNTRY[suffix] || 'FOREIGN';
  }
  if (s.includes('-')) return 'FOREIGN';
  return 'US';
}

export function inferNativeCurrency(symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  const dotIdx = s.lastIndexOf('.');
  if (dotIdx >= 0) {
    const suffix = s.slice(dotIdx);
    return SUFFIX_TO_CURRENCY[suffix] || 'USD';
  }
  return 'USD';
}

export function parseIsoDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) throw new Error(`Invalid ISO date (expected YYYY-MM-DD): ${iso}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw new Error(`Invalid calendar date: ${iso}`);
  }
  return dt;
}

export function formatIsoDate(date) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addMonthsUtc(date, months) {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const d = date.getUTCDate();
  const firstOfTarget = new Date(Date.UTC(y, m, 1));
  const lastDay = new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(firstOfTarget.getUTCFullYear(), firstOfTarget.getUTCMonth(), Math.min(d, lastDay)));
}

export function addDaysUtc(date, days) {
  return new Date(date.getTime() + days * 86_400_000);
}

export function daysBetweenUtc(start, end) {
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

export const TAX_COUNTRIES = Object.freeze({
  IN: {
    countryCode: 'IN',
    countryName: 'India',
    supported: true,
    currency: 'INR',
    annualLtcgExemption: 125000,
    shortTermRatePct: 20,
    longTermRatePct: 12.5,
    cessRatePct: 4,
    summary: 'Domestic listed equity: <=12m STCG @ 20%, >12m LTCG @ 12.5% (₹1.25L exempt). Foreign stocks: <=24m STCG @ 30% slab est., >24m LTCG @ 12.5% (no ₹1.25L exemption). +4% cess.',
    domestic: {
      ltcgThresholdMonths: 12,
      shortTermRate: 0.20,
      longTermRate: 0.125,
      longTermRateWithoutExemption: 0.125,
      annualLtcgExemption: 125000,
      cessRate: 0.04,
      shortTermLossOffsetsLongTerm: true,
      longTermLossOffsetsShortTerm: false,
      splitByHoldingPeriod: true,
      longTermReliefAvailable: true,
      taxApplies: true,
      taxRegimeLabel: 'India Resident — Listed Equity (Dual-Term)',
      primaryTaxLabel: 'Short-Term Capital Gains (STCG)',
      longTermTaxLabel: 'Long-Term Capital Gains (LTCG)',
      projectionLabel: 'If Held Until Long-Term (LTCG)',
      ruleSummary: 'Domestic Indian Listed Equity: <=12 mo STCG @ 20% (Sec 111A); >12 mo LTCG @ 12.5% above ₹1,25,000 exemption (Sec 112A); STCL offsets LTCG; +4% cess.',
      foreignWarning: ''
    },
    foreign: {
      ltcgThresholdMonths: 24,
      shortTermRate: 0.30,
      longTermRate: 0.125,
      longTermRateWithoutExemption: 0.125,
      annualLtcgExemption: 0,
      cessRate: 0.04,
      shortTermLossOffsetsLongTerm: true,
      longTermLossOffsetsShortTerm: false,
      splitByHoldingPeriod: true,
      longTermReliefAvailable: true,
      taxApplies: true,
      taxRegimeLabel: 'India Resident — Foreign Equity (Dual-Term)',
      primaryTaxLabel: 'Foreign Asset — Short-Term (STCG)',
      longTermTaxLabel: 'Foreign Asset — Long-Term (LTCG)',
      projectionLabel: 'If Held Until Foreign-Asset LTCG (24 Months)',
      ruleSummary: 'Foreign Asset (India Resident): <=24 mo STCG @ 30% income slab estimate; >24 mo LTCG @ 12.5% (no ₹1,25,000 Sec 112A exemption); STCL offsets LTCG; +4% cess.',
      foreignWarning: 'Treated as unlisted/foreign equity in India: 24-month LTCG threshold, 30% slab-rate STCG estimate, and no ₹1,25,000 Sec 112A exemption (verify DTAA/FX basis).'
    }
  },
  US: {
    countryCode: 'US',
    countryName: 'United States',
    supported: true,
    currency: 'USD',
    annualLtcgExemption: 0,
    shortTermRatePct: 24,
    longTermRatePct: 15,
    cessRatePct: 0,
    summary: 'Worldwide equity: <=12m STCG @ 24% ordinary estimate; >12m LTCG @ 15% federal bracket estimate. Bidirectional loss offset.',
    domestic: {
      ltcgThresholdMonths: 12,
      shortTermRate: 0.24,
      longTermRate: 0.15,
      longTermRateWithoutExemption: 0.15,
      annualLtcgExemption: 0,
      cessRate: 0,
      shortTermLossOffsetsLongTerm: true,
      longTermLossOffsetsShortTerm: true,
      splitByHoldingPeriod: true,
      longTermReliefAvailable: true,
      taxApplies: true,
      taxRegimeLabel: 'US Federal — Capital Gains (Dual-Term)',
      primaryTaxLabel: 'Short-Term (Ordinary Estimate)',
      longTermTaxLabel: 'Long-Term Capital Gains (LTCG)',
      projectionLabel: 'If Held Until Long-Term (12+ Months)',
      ruleSummary: 'US Equity (Federal Estimate): <=12 mo STCG @ 24% ordinary estimate; >12 mo LTCG @ 15%; bidirectional loss offset. Excludes state/NIIT.',
      foreignWarning: ''
    },
    foreign: {
      ltcgThresholdMonths: 12,
      shortTermRate: 0.24,
      longTermRate: 0.15,
      longTermRateWithoutExemption: 0.15,
      annualLtcgExemption: 0,
      cessRate: 0,
      shortTermLossOffsetsLongTerm: true,
      longTermLossOffsetsShortTerm: true,
      splitByHoldingPeriod: true,
      longTermReliefAvailable: true,
      taxApplies: true,
      taxRegimeLabel: 'US Federal — Foreign Equity (Dual-Term)',
      primaryTaxLabel: 'Short-Term (Ordinary Estimate)',
      longTermTaxLabel: 'Long-Term Capital Gains (LTCG)',
      projectionLabel: 'If Held Until Long-Term (12+ Months)',
      ruleSummary: 'US Worldwide Capital Gains Estimate: <=12 mo @ 24%, >12 mo @ 15%. Verify foreign withholding/FTC.',
      foreignWarning: 'US residents are taxed on worldwide gains; verify foreign tax credit (Form 1116) and PFIC rules if applicable.'
    }
  },
  AE: {
    countryCode: 'AE',
    countryName: 'UAE / Dubai',
    supported: true,
    currency: 'AED',
    annualLtcgExemption: 0,
    shortTermRatePct: 0,
    longTermRatePct: 0,
    cessRatePct: 0,
    summary: 'Personal equity capital gains: 0% personal income/capital gains tax in UAE.',
    domestic: {
      ltcgThresholdMonths: 12,
      shortTermRate: 0,
      longTermRate: 0,
      longTermRateWithoutExemption: 0,
      annualLtcgExemption: 0,
      cessRate: 0,
      shortTermLossOffsetsLongTerm: false,
      longTermLossOffsetsShortTerm: false,
      splitByHoldingPeriod: false,
      longTermReliefAvailable: false,
      taxApplies: false,
      taxRegimeLabel: 'UAE Personal — 0% Capital Gains',
      primaryTaxLabel: 'Capital Gains Tax (0%)',
      longTermTaxLabel: 'Capital Gains Tax (0%)',
      projectionLabel: '',
      ruleSummary: 'UAE Individual Investor: 0% personal capital gains tax on listed equity.',
      foreignWarning: ''
    },
    foreign: {
      ltcgThresholdMonths: 12,
      shortTermRate: 0,
      longTermRate: 0,
      longTermRateWithoutExemption: 0,
      annualLtcgExemption: 0,
      cessRate: 0,
      shortTermLossOffsetsLongTerm: false,
      longTermLossOffsetsShortTerm: false,
      splitByHoldingPeriod: false,
      longTermReliefAvailable: false,
      taxApplies: false,
      taxRegimeLabel: 'UAE Personal — 0% Capital Gains (Worldwide)',
      primaryTaxLabel: 'Capital Gains Tax (0%)',
      longTermTaxLabel: 'Capital Gains Tax (0%)',
      projectionLabel: '',
      ruleSummary: 'UAE Individual Investor: 0% personal capital gains tax. Check source-country withholding if any.',
      foreignWarning: 'UAE imposes 0% personal capital gains tax; check whether the source exchange country levies non-resident withholding.'
    }
  },
  RU: {
    countryCode: 'RU',
    countryName: 'Russia',
    supported: true,
    currency: 'RUB',
    annualLtcgExemption: 0,
    shortTermRatePct: 13,
    longTermRatePct: 0,
    cessRatePct: 0,
    summary: 'Domestic/EAEU (.ME): 13% NDFL <=36m, 0% >36m (Art. 219.1 LTI). Foreign shares: flat 13% NDFL (no 3-year exemption).',
    domestic: {
      ltcgThresholdMonths: 36,
      shortTermRate: 0.13,
      longTermRate: 0,
      longTermRateWithoutExemption: 0,
      annualLtcgExemption: 0,
      cessRate: 0,
      shortTermLossOffsetsLongTerm: true,
      longTermLossOffsetsShortTerm: true,
      splitByHoldingPeriod: true,
      longTermReliefAvailable: true,
      taxApplies: true,
      taxRegimeLabel: 'Russia NDFL — Domestic / EAEU Equity',
      primaryTaxLabel: 'NDFL Standard (13%)',
      longTermTaxLabel: '3-Year LTI Exemption (Art. 219.1 — 0%)',
      projectionLabel: 'If Held 36+ Months (Art. 219.1 0% Relief)',
      ruleSummary: 'Russia Domestic/EAEU (.ME): 13% NDFL up to 36 months; 0% after 36 months (Art. 219.1 LTI).',
      foreignWarning: ''
    },
    foreign: {
      ltcgThresholdMonths: 36,
      shortTermRate: 0.13,
      longTermRate: 0.13,
      longTermRateWithoutExemption: 0.13,
      annualLtcgExemption: 0,
      cessRate: 0,
      shortTermLossOffsetsLongTerm: true,
      longTermLossOffsetsShortTerm: true,
      splitByHoldingPeriod: false,
      longTermReliefAvailable: false,
      taxApplies: true,
      taxRegimeLabel: 'Russia NDFL — Foreign Equity (Flat 13%)',
      primaryTaxLabel: 'NDFL Foreign Equity (13%)',
      longTermTaxLabel: 'NDFL Foreign Equity (13%)',
      projectionLabel: '',
      ruleSummary: 'Russia Foreign Equity: Flat 13% NDFL (Art. 219.1 3-year exemption does not apply to non-EAEU foreign shares).',
      foreignWarning: 'Foreign non-EAEU shares do not qualify for Russia Art. 219.1 3-year 0% holding exemption; flat 13% NDFL estimate applies.'
    }
  }
});

/**
 * Computes FIFO capital gains tax estimate for a simulated sell.
 */
export function estimateCapitalGains({
  countryCode = 'IN',
  symbol,
  lots = [],
  lotId = null,
  sellPrice,
  sellDate,
  quantity = null,
  applyExemption = true,
  includeCess = true
}) {
  const country = TAX_COUNTRIES[String(countryCode || 'IN').toUpperCase()];
  if (!country) {
    throw new Error(`Unsupported tax domicile: ${countryCode}`);
  }
  const cleanSymbol = String(symbol || '').trim().toUpperCase();
  if (!cleanSymbol) throw new Error('Symbol is required');
  if (!Number.isFinite(sellPrice) || sellPrice <= 0) throw new Error('Sell price must be positive');

  const sellDt = parseIsoDate(sellDate);

  let matchingLots = lots.filter(l => l.symbol === cleanSymbol);
  if (lotId) {
    matchingLots = matchingLots.filter(l => l.id === lotId);
    if (matchingLots.length === 0) {
      throw new Error(`Holding lot not found: ${lotId}`);
    }
  }
  if (matchingLots.length === 0) {
    throw new Error(`No holding lots found for symbol: ${cleanSymbol}`);
  }

  matchingLots.sort((a, b) => {
    const byDate = (a.buyDate || '').localeCompare(b.buyDate || '');
    if (byDate !== 0) return byDate;
    const byCreated = (a.createdAtEpochMs || 0) - (b.createdAtEpochMs || 0);
    if (byCreated !== 0) return byCreated;
    return String(a.id).localeCompare(String(b.id));
  });

  const totalAvailable = matchingLots.reduce((acc, l) => acc + l.quantity, 0);
  const targetQty = quantity == null ? totalAvailable : Number(quantity);
  if (!Number.isFinite(targetQty) || targetQty <= 0) {
    throw new Error('Sell quantity must be positive');
  }
  if (targetQty > totalAvailable + 1e-6) {
    throw new Error(`Sell quantity (${targetQty}) exceeds available holdings (${totalAvailable})`);
  }

  const exchangeCountry = inferExchangeCountry(cleanSymbol);
  const isForeign = exchangeCountry !== country.countryCode;
  const cfg = isForeign ? country.foreign : country.domestic;

  let remaining = targetQty;
  let stQty = 0, stAmount = 0, stCost = 0, stPositiveGainSum = 0;
  let ltQty = 0, ltAmount = 0, ltCost = 0, ltPositiveGainSum = 0;
  let maxLtcgEligibleDate = sellDt;
  const allocated = [];

  for (const lot of matchingLots) {
    if (remaining <= EPSILON) break;
    const buyDt = parseIsoDate(lot.buyDate);
    if (sellDt.getTime() < buyDt.getTime()) {
      throw new Error(`Sell date (${sellDate}) cannot be earlier than lot buy date (${lot.buyDate})`);
    }
    const allocQty = Math.min(lot.quantity, remaining);
    remaining -= allocQty;

    const thresholdDate = addMonthsUtc(buyDt, cfg.ltcgThresholdMonths);
    const isLongTerm = sellDt.getTime() > thresholdDate.getTime();
    const lotLtcgDate = addDaysUtc(thresholdDate, 1);
    const holdingDays = Math.max(0, daysBetweenUtc(buyDt, sellDt));
    const lotDaysUntilLtcg = isLongTerm ? 0 : Math.max(0, daysBetweenUtc(sellDt, lotLtcgDate));

    if (!isLongTerm && lotLtcgDate.getTime() > maxLtcgEligibleDate.getTime()) {
      maxLtcgEligibleDate = lotLtcgDate;
    }

    const sellAmt = allocQty * sellPrice;
    const cost = allocQty * lot.buyPrice;
    const gain = sellAmt - cost;

    if (isLongTerm) {
      ltQty += allocQty;
      ltAmount += sellAmt;
      ltCost += cost;
      if (gain > 0) ltPositiveGainSum += gain;
    } else {
      stQty += allocQty;
      stAmount += sellAmt;
      stCost += cost;
      if (gain > 0) stPositiveGainSum += gain;
    }

    allocated.push({
      lotId: lot.id,
      buyDate: lot.buyDate,
      quantity: allocQty,
      buyPrice: lot.buyPrice,
      sellPrice,
      sellAmount: sellAmt,
      costBasis: cost,
      gain,
      holdingDays,
      term: isLongTerm ? 'LONG_TERM' : 'SHORT_TERM',
      isLongTerm,
      daysUntilLtcg: lotDaysUntilLtcg,
      ltcgEligibleDate: formatIsoDate(lotLtcgDate)
    });
  }

  const stGain = stAmount - stCost;
  const ltGain = ltAmount - ltCost;

  let stTaxableGain = stGain;
  if (cfg.longTermLossOffsetsShortTerm && stTaxableGain > 0 && ltGain < 0) {
    stTaxableGain = Math.max(0, stTaxableGain + ltGain);
  }
  const stBaseTax = stTaxableGain > 0 ? stTaxableGain * cfg.shortTermRate : 0;
  const stCess = includeCess ? stBaseTax * cfg.cessRate : 0;
  const stTotalTax = stBaseTax + stCess;

  const ltGainAfterOffset = (cfg.shortTermLossOffsetsLongTerm && ltGain > 0 && stGain < 0)
    ? Math.max(0, ltGain + stGain)
    : ltGain;

  const effectiveLtRate = applyExemption ? cfg.longTermRate : cfg.longTermRateWithoutExemption;
  const ltExemptionApplied = (ltGainAfterOffset > 0 && applyExemption && cfg.annualLtcgExemption > 0)
    ? Math.min(ltGainAfterOffset, cfg.annualLtcgExemption)
    : 0;
  const ltTaxableGain = ltGainAfterOffset > 0
    ? Math.max(0, ltGainAfterOffset - ltExemptionApplied)
    : 0;
  const ltBaseTax = ltTaxableGain * effectiveLtRate;
  const ltCess = includeCess ? ltBaseTax * cfg.cessRate : 0;
  const ltTotalTax = ltBaseTax + ltCess;

  const lotBreakdowns = allocated.map(item => {
    let estimatedTax = 0;
    if (item.gain > 0) {
      if (item.isLongTerm && ltTotalTax > 0 && ltPositiveGainSum > 0) {
        estimatedTax = ltTotalTax * (item.gain / ltPositiveGainSum);
      } else if (!item.isLongTerm && stTotalTax > 0 && stPositiveGainSum > 0) {
        estimatedTax = stTotalTax * (item.gain / stPositiveGainSum);
      }
    }
    return { ...item, estimatedTax };
  });

  const totalSellAmount = stAmount + ltAmount;
  const totalCost = stCost + ltCost;
  const totalGain = totalSellAmount - totalCost;
  const totalTax = stTotalTax + ltTotalTax;
  const netProceedsAfterTax = totalSellAmount - totalTax;
  const shortTermNetPayout = stAmount - stTotalTax;
  const longTermNetPayout = ltAmount - ltTotalTax;
  const shortTermNetProfit = shortTermNetPayout - stCost;
  const longTermNetProfit = longTermNetPayout - ltCost;
  const netProfitAfterTax = netProceedsAfterTax - totalCost;

  let projectedLtcgEligibleDate = sellDate;
  let projectedLtcgDaysRemaining = 0;
  if (stQty > EPSILON) {
    projectedLtcgEligibleDate = formatIsoDate(maxLtcgEligibleDate);
    projectedLtcgDaysRemaining = Math.max(0, daysBetweenUtc(sellDt, maxLtcgEligibleDate));
  }

  const projExemption = (totalGain > 0 && applyExemption && cfg.annualLtcgExemption > 0)
    ? Math.min(totalGain, cfg.annualLtcgExemption)
    : 0;
  const projTaxableGain = totalGain > 0 ? Math.max(0, totalGain - projExemption) : 0;
  const projBaseTax = projTaxableGain * effectiveLtRate;
  const projCess = includeCess ? projBaseTax * cfg.cessRate : 0;
  let projectedLtcgTotalTax = projBaseTax + projCess;
  let projectedLtcgNetPayout = totalSellAmount - projectedLtcgTotalTax;
  let projectedLtcgTaxSavings = totalTax - projectedLtcgTotalTax;

  if (!cfg.longTermReliefAvailable) {
    projectedLtcgEligibleDate = sellDate;
    projectedLtcgDaysRemaining = 0;
    projectedLtcgTotalTax = totalTax;
    projectedLtcgNetPayout = netProceedsAfterTax;
    projectedLtcgTaxSavings = 0;
  }
  const projectedLtcgNetProfit = projectedLtcgNetPayout - totalCost;

  let domicileWarning = '';
  if (isForeign && cfg.foreignWarning) {
    domicileWarning = `${cleanSymbol} (inferred exchange: ${exchangeCountry}) is treated as a foreign asset for ${country.countryName} tax purposes. ${cfg.foreignWarning}`;
  }

  return {
    countryCode: country.countryCode,
    countryName: country.countryName,
    currency: inferNativeCurrency(cleanSymbol),
    symbol: cleanSymbol,
    exchangeCountry,
    foreignAsset: isForeign,
    splitByHoldingPeriod: cfg.splitByHoldingPeriod,
    longTermReliefAvailable: cfg.longTermReliefAvailable,
    taxApplies: cfg.taxApplies,
    taxRegimeLabel: cfg.taxRegimeLabel,
    primaryTaxLabel: cfg.primaryTaxLabel,
    longTermTaxLabel: cfg.longTermTaxLabel,
    projectionLabel: cfg.projectionLabel,
    domicileWarning,
    ltcgThresholdMonths: cfg.ltcgThresholdMonths,
    totalQuantity: targetQty,
    totalSellAmount,
    totalCostBasis: totalCost,
    totalGain,
    shortTermQuantity: stQty,
    shortTermGain: stGain,
    shortTermTaxableGain: Math.max(0, stTaxableGain),
    shortTermRatePct: cfg.shortTermRate * 100,
    shortTermBaseTax: stBaseTax,
    shortTermCess: stCess,
    shortTermTotalTax: stTotalTax,
    shortTermNetPayout,
    shortTermNetProfit,
    longTermQuantity: ltQty,
    longTermGain: ltGain,
    longTermExemptionApplied: ltExemptionApplied,
    longTermTaxableGain: ltTaxableGain,
    longTermRatePct: effectiveLtRate * 100,
    longTermBaseTax: ltBaseTax,
    longTermCess: ltCess,
    longTermTotalTax: ltTotalTax,
    longTermNetPayout,
    longTermNetProfit,
    totalTax,
    netProceedsAfterTax,
    netProfitAfterTax,
    effectiveTaxRatePct: totalGain > 0 ? (totalTax / totalGain) * 100 : 0,
    projectedLtcgEligibleDate,
    projectedLtcgDaysRemaining,
    projectedLtcgTotalTax,
    projectedLtcgNetPayout,
    projectedLtcgTaxSavings,
    projectedLtcgNetProfit,
    ruleSummary: cfg.ruleSummary,
    lotBreakdowns
  };
}
