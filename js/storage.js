/**
 * Browser localStorage persistence + JSON/CSV import & export for Tax Desk.
 */

import { parseIsoDate } from './tax-engine.js';

const LOTS_STORAGE_KEY = 'tax_desk_lots_v1';
const PREFS_STORAGE_KEY = 'tax_desk_prefs_v1';
const VALID_SYMBOL_RE = /^[A-Z0-9_.-]+$/;

export function validateLotInput(raw) {
  const symbol = String(raw?.symbol || '').trim().toUpperCase();
  if (!symbol || !VALID_SYMBOL_RE.test(symbol)) {
    throw new Error('Symbol must contain only A-Z, 0-9, ., _, or -');
  }
  const quantity = raw?.quantity === undefined || raw?.quantity === '' || raw?.quantity === null
    ? 1
    : Number(raw.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error('Quantity must be a positive number');
  }
  const buyPrice = Number(raw?.buyPrice);
  if (!Number.isFinite(buyPrice) || buyPrice <= 0) {
    throw new Error('Buy price must be a positive number');
  }
  const buyDate = String(raw?.buyDate || new Date().toISOString().slice(0, 10)).trim();
  parseIsoDate(buyDate);

  const notes = String(raw?.notes || '').trim();
  const now = Date.now();
  return {
    id: raw?.id || (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `lot-${now}-${Math.random().toString(36).slice(2, 8)}`),
    symbol,
    quantity,
    buyPrice,
    buyDate,
    notes,
    createdAtEpochMs: Number(raw?.createdAtEpochMs) || now,
    updatedAtEpochMs: now
  };
}

export function loadLots(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = [];
    for (const item of parsed) {
      try {
        valid.push(validateLotInput(item));
      } catch {
        // Skip malformed entries safely
      }
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveLots(lots, storage = globalThis.localStorage) {
  if (!storage) return;
  storage.setItem(LOTS_STORAGE_KEY, JSON.stringify(lots));
}

export function loadPrefs(storage = globalThis.localStorage) {
  const defaults = { countryCode: 'IN', displayCurrency: 'NATIVE', quoteProxyUrl: '' };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function savePrefs(prefs, storage = globalThis.localStorage) {
  if (!storage) return;
  storage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
}

export function exportLotsJson(lots) {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), lots }, null, 2);
}

export function exportLotsCsv(lots) {
  const header = 'symbol,quantity,buyPrice,buyDate,notes';
  const rows = lots.map(l => {
    const safeNotes = `"${String(l.notes || '').replace(/"/g, '""')}"`;
    return `${l.symbol},${l.quantity},${l.buyPrice},${l.buyDate},${safeNotes}`;
  });
  return [header, ...rows].join('\n');
}

export function importLotsFromText(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('Import payload is empty');

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    const list = Array.isArray(parsed) ? parsed : parsed?.lots;
    if (!Array.isArray(list)) {
      throw new Error('JSON must be an array of lots or {"lots": [...]}');
    }
    return list.map(validateLotInput);
  }

  // Parse CSV: symbol,quantity,buyPrice,buyDate,notes
  const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) throw new Error('CSV payload is empty');
  const firstLower = lines[0].toLowerCase();
  const startIdx = firstLower.startsWith('symbol,') ? 1 : 0;
  const imported = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 4) {
      throw new Error(`CSV row ${i + 1} must have at least symbol,quantity,buyPrice,buyDate`);
    }
    imported.push(validateLotInput({
      symbol: cols[0],
      quantity: cols[1],
      buyPrice: cols[2],
      buyDate: cols[3],
      notes: cols[4] || ''
    }));
  }
  return imported;
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export const SAMPLE_LOTS = [
  { symbol: 'TCS.NS', quantity: 10, buyPrice: 3650, buyDate: '2024-06-15', notes: 'Long-term core holding' },
  { symbol: 'TCS.NS', quantity: 5, buyPrice: 4020, buyDate: '2026-09-10', notes: 'Recent dip buy' },
  { symbol: 'RELIANCE.NS', quantity: 20, buyPrice: 1240, buyDate: '2025-02-01', notes: 'NSE equity' },
  { symbol: 'AAPL', quantity: 8, buyPrice: 195.5, buyDate: '2025-05-12', notes: 'Foreign / US equity' }
];
