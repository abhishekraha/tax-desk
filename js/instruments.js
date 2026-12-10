/**
 * Built-in offline instrument catalog for fast symbol & company-name lookup
 * when browser CORS prevents direct Yahoo Finance search requests.
 */

export const INSTRUMENT_CATALOG = Object.freeze([
  // India (NSE)
  { symbol: 'RELIANCE.NS', name: 'Reliance Industries Ltd', exchange: 'NSE' },
  { symbol: 'TCS.NS', name: 'Tata Consultancy Services Ltd', exchange: 'NSE' },
  { symbol: 'INFY.NS', name: 'Infosys Ltd', exchange: 'NSE' },
  { symbol: 'HDFCBANK.NS', name: 'HDFC Bank Ltd', exchange: 'NSE' },
  { symbol: 'ICICIBANK.NS', name: 'ICICI Bank Ltd', exchange: 'NSE' },
  { symbol: 'SBIN.NS', name: 'State Bank of India', exchange: 'NSE' },
  { symbol: 'BHARTIARTL.NS', name: 'Bharti Airtel Ltd', exchange: 'NSE' },
  { symbol: 'ITC.NS', name: 'ITC Ltd', exchange: 'NSE' },
  { symbol: 'LT.NS', name: 'Larsen & Toubro Ltd', exchange: 'NSE' },
  { symbol: 'TATAMOTORS.NS', name: 'Tata Motors Ltd', exchange: 'NSE' },
  { symbol: 'DATAPATTNS.NS', name: 'Data Patterns (India) Ltd', exchange: 'NSE' },
  { symbol: 'HAL.NS', name: 'Hindustan Aeronautics Ltd', exchange: 'NSE' },
  { symbol: 'BEL.NS', name: 'Bharat Electronics Ltd', exchange: 'NSE' },
  { symbol: 'BAJFINANCE.NS', name: 'Bajaj Finance Ltd', exchange: 'NSE' },
  { symbol: 'WIPRO.NS', name: 'Wipro Ltd', exchange: 'NSE' },
  { symbol: 'SUNPHARMA.NS', name: 'Sun Pharmaceutical Industries Ltd', exchange: 'NSE' },
  { symbol: 'MARUTI.NS', name: 'Maruti Suzuki India Ltd', exchange: 'NSE' },
  { symbol: 'TITAN.NS', name: 'Titan Company Ltd', exchange: 'NSE' },
  { symbol: 'ASIANPAINT.NS', name: 'Asian Paints Ltd', exchange: 'NSE' },
  { symbol: 'KOTAKBANK.NS', name: 'Kotak Mahindra Bank Ltd', exchange: 'NSE' },
  { symbol: 'AXISBANK.NS', name: 'Axis Bank Ltd', exchange: 'NSE' },
  { symbol: 'TRENT.NS', name: 'Trent Ltd', exchange: 'NSE' },
  { symbol: 'ZOMATO.NS', name: 'Eternal (Zomato) Ltd', exchange: 'NSE' },
  // United States
  { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' },
  { symbol: 'MSFT', name: 'Microsoft Corporation', exchange: 'NASDAQ' },
  { symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ' },
  { symbol: 'GOOGL', name: 'Alphabet Inc.', exchange: 'NASDAQ' },
  { symbol: 'AMZN', name: 'Amazon.com Inc.', exchange: 'NASDAQ' },
  { symbol: 'META', name: 'Meta Platforms Inc.', exchange: 'NASDAQ' },
  { symbol: 'TSLA', name: 'Tesla Inc.', exchange: 'NASDAQ' },
  { symbol: 'BRK-B', name: 'Berkshire Hathaway Inc.', exchange: 'NYSE' },
  { symbol: 'SPY', name: 'SPDR S&P 500 ETF Trust', exchange: 'NYSE' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust', exchange: 'NASDAQ' },
  // UAE
  { symbol: 'EMAAR.DU', name: 'Emaar Properties PJSC', exchange: 'DFM' },
  { symbol: 'ALDAR.AD', name: 'Aldar Properties PJSC', exchange: 'ADX' },
  { symbol: 'ADNOCDIST.AD', name: 'ADNOC Distribution PJSC', exchange: 'ADX' },
  // Russia
  { symbol: 'SBER.ME', name: 'Sberbank of Russia', exchange: 'MOEX' },
  { symbol: 'GAZP.ME', name: 'Gazprom PJSC', exchange: 'MOEX' },
  { symbol: 'LKOH.ME', name: 'LUKOIL PJSC', exchange: 'MOEX' },
  { symbol: 'YDEX.ME', name: 'Yandex N.V. / MKPAO', exchange: 'MOEX' }
]);

export function searchLocalInstruments(query, limit = 8) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [];
  const scored = [];
  for (const item of INSTRUMENT_CATALOG) {
    const symLower = item.symbol.toLowerCase();
    const nameLower = item.name.toLowerCase();
    if (symLower === q) {
      scored.push({ ...item, score: 0 });
    } else if (symLower.startsWith(q)) {
      scored.push({ ...item, score: 1 });
    } else if (nameLower.startsWith(q)) {
      scored.push({ ...item, score: 2 });
    } else if (symLower.includes(q) || nameLower.includes(q)) {
      scored.push({ ...item, score: 3 });
    }
  }
  scored.sort((a, b) => a.score - b.score || a.symbol.localeCompare(b.symbol));
  return scored.slice(0, limit).map(({ score, ...rest }) => rest);
}
