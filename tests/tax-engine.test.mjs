import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateCapitalGains, inferExchangeCountry } from '../js/tax-engine.js';
import { exportLotsCsv, exportLotsJson, importLotsFromText, validateLotInput } from '../js/storage.js';
import { searchLocalInstruments } from '../js/instruments.js';

const baseLots = [
  { id: 'lot-1', symbol: 'TCS.NS', quantity: 10, buyPrice: 3000, buyDate: '2024-01-10', createdAtEpochMs: 1 },
  { id: 'lot-2', symbol: 'TCS.NS', quantity: 10, buyPrice: 3500, buyDate: '2026-06-01', createdAtEpochMs: 2 }
];

test('inferExchangeCountry maps suffixes and bare US tickers', () => {
  assert.equal(inferExchangeCountry('TCS.NS'), 'IN');
  assert.equal(inferExchangeCountry('AAPL'), 'US');
  assert.equal(inferExchangeCountry('SBER.ME'), 'RU');
  assert.equal(inferExchangeCountry('EMAAR.DU'), 'AE');
});

test('India domestic LTCG under 1.25L exemption pays zero tax', () => {
  const res = estimateCapitalGains({
    countryCode: 'IN',
    symbol: 'TCS.NS',
    lots: [{ id: 'l1', symbol: 'TCS.NS', quantity: 50, buyPrice: 1000, buyDate: '2024-01-01', createdAtEpochMs: 1 }],
    sellPrice: 2000,
    sellDate: '2026-06-01',
    applyExemption: true,
    includeCess: true
  });
  assert.equal(res.longTermGain, 50000);
  assert.equal(res.longTermExemptionApplied, 50000);
  assert.equal(res.totalTax, 0);
});

test('India domestic STCG within 12 months pays 20% + 4% cess with no 1.25L exemption', () => {
  const res = estimateCapitalGains({
    countryCode: 'IN',
    symbol: 'TCS.NS',
    lots: [{ id: 'l1', symbol: 'TCS.NS', quantity: 50, buyPrice: 1000, buyDate: '2026-01-01', createdAtEpochMs: 1 }],
    sellPrice: 2000,
    sellDate: '2026-06-01',
    applyExemption: true,
    includeCess: true
  });
  assert.equal(res.shortTermGain, 50000);
  assert.equal(res.longTermExemptionApplied, 0);
  assert.equal(res.shortTermBaseTax, 10000);
  assert.equal(res.shortTermCess, 400);
  assert.equal(res.totalTax, 10400);
});

test('FIFO allocates oldest lot first across STCG and LTCG', () => {
  const res = estimateCapitalGains({
    countryCode: 'IN',
    symbol: 'TCS.NS',
    lots: baseLots,
    quantity: 15,
    sellPrice: 4000,
    sellDate: '2026-10-01',
    applyExemption: true,
    includeCess: true
  });
  assert.equal(res.longTermQuantity, 10);
  assert.equal(res.shortTermQuantity, 5);
  assert.equal(res.lotBreakdowns.length, 2);
  assert.equal(res.lotBreakdowns[0].lotId, 'lot-1');
  assert.equal(res.lotBreakdowns[1].lotId, 'lot-2');
});

test('India foreign stock uses 24-month threshold and no Sec 112A exemption', () => {
  const res = estimateCapitalGains({
    countryCode: 'IN',
    symbol: 'AAPL',
    lots: [{ id: 'us1', symbol: 'AAPL', quantity: 10, buyPrice: 100, buyDate: '2025-01-01', createdAtEpochMs: 1 }],
    sellPrice: 200,
    sellDate: '2026-06-01'
  });
  assert.equal(res.foreignAsset, true);
  assert.equal(res.ltcgThresholdMonths, 24);
  assert.equal(res.shortTermRatePct, 30);
  assert.equal(res.longTermExemptionApplied, 0);
});

test('UAE personal capital gains are 0%', () => {
  const res = estimateCapitalGains({
    countryCode: 'AE',
    symbol: 'AAPL',
    lots: [{ id: 'ae1', symbol: 'AAPL', quantity: 10, buyPrice: 100, buyDate: '2026-01-01', createdAtEpochMs: 1 }],
    sellPrice: 200,
    sellDate: '2026-06-01'
  });
  assert.equal(res.taxApplies, false);
  assert.equal(res.totalTax, 0);
});

test('Russia domestic >36 months qualifies for 0% Art 219.1 while foreign pays 13%', () => {
  const ruDomestic = estimateCapitalGains({
    countryCode: 'RU',
    symbol: 'SBER.ME',
    lots: [{ id: 'r1', symbol: 'SBER.ME', quantity: 10, buyPrice: 200, buyDate: '2022-01-01', createdAtEpochMs: 1 }],
    sellPrice: 300,
    sellDate: '2026-06-01'
  });
  assert.equal(ruDomestic.totalTax, 0);

  const ruForeign = estimateCapitalGains({
    countryCode: 'RU',
    symbol: 'AAPL',
    lots: [{ id: 'r2', symbol: 'AAPL', quantity: 10, buyPrice: 100, buyDate: '2022-01-01', createdAtEpochMs: 1 }],
    sellPrice: 200,
    sellDate: '2026-06-01'
  });
  assert.equal(ruForeign.totalTax, 130);
});

test('JSON and CSV import/export round-trip', () => {
  const lots = [validateLotInput({ symbol: 'infy.ns', quantity: 5, buyPrice: 1500, buyDate: '2025-03-01', notes: 'Core, hold' })];
  const fromJson = importLotsFromText(exportLotsJson(lots));
  assert.equal(fromJson.length, 1);
  assert.equal(fromJson[0].symbol, 'INFY.NS');

  const fromCsv = importLotsFromText(exportLotsCsv(lots));
  assert.equal(fromCsv.length, 1);
  assert.equal(fromCsv[0].notes, 'Core, hold');
});

test('searchLocalInstruments finds symbols by company name or ticker', () => {
  const dp = searchLocalInstruments('data patterns');
  assert.equal(dp[0].symbol, 'DATAPATTNS.NS');

  const apple = searchLocalInstruments('apple');
  assert.equal(apple[0].symbol, 'AAPL');

  const sber = searchLocalInstruments('sber');
  assert.equal(sber[0].symbol, 'SBER.ME');
});
