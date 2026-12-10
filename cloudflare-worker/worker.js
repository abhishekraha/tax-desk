/**
 * Cloudflare Worker CORS Proxy for Yahoo Finance (Tax Desk)
 * Restricts forwarding strictly to https://query1.finance.yahoo.com/
 */

const ALLOWED_ORIGIN = '*';
const YAHOO_HOST = 'https://query1.finance.yahoo.com';

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type'
        }
      });
    }

    if (request.method !== 'GET') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const reqUrl = new URL(request.url);
    // Supports either https://<worker>/https://query1.finance.yahoo.com/... or https://<worker>/v8/...
    const rawPath = reqUrl.pathname.slice(1) + reqUrl.search;
    let targetUrl;
    if (rawPath.startsWith(YAHOO_HOST)) {
      targetUrl = rawPath;
    } else if (rawPath.startsWith('v1/') || rawPath.startsWith('v8/')) {
      targetUrl = `${YAHOO_HOST}/${rawPath}`;
    } else {
      return new Response('Only query1.finance.yahoo.com v1/v8 endpoints are allowed', { status: 403 });
    }

    const upstream = await fetch(targetUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TaxDesk/1.0)' }
    });
    const body = await upstream.arrayBuffer();
    const headers = new Headers(upstream.headers);
    headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
    headers.delete('Set-Cookie');

    return new Response(body, { status: upstream.status, headers });
  }
};
