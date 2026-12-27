// Free-first phone lookup for Netlify.
// No Gemini key, paid AI plan, or client-side secret is required.
// Searches the public web, prioritizes official India brand pages, then extracts
// only facts actually present on those pages. If a fact cannot be verified it stays blank.

const BRAND_SITES = [
  ['vivo', ['vivo.com/in']], ['iqoo', ['iqoo.com/in']],
  ['samsung', ['samsung.com/in']], ['oneplus', ['oneplus.in', 'oneplus.com/in']],
  ['oppo', ['oppo.com/in']], ['realme', ['realme.com/in']],
  ['redmi', ['mi.com/in', 'xiaomi.com/in']], ['xiaomi', ['mi.com/in', 'xiaomi.com/in']],
  ['poco', ['mi.com/in', 'po.co/in']], ['motorola', ['motorola.in', 'motorola.com']],
  ['nothing', ['nothing.tech']], ['cmf', ['nothing.tech']], ['apple', ['apple.com/in']],
  ['google', ['store.google.com/in', 'google.com']], ['pixel', ['store.google.com/in', 'google.com']]
];

const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; PhoneSpecLookup/1.0; +https://www.netlify.com/)', 'Accept-Language': 'en-IN,en;q=0.9' };
// Keep the whole request comfortably below Netlify's short synchronous-function limit.
async function fetchWithTimeout(url, options = {}, timeoutMs = 3500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...options, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}
const clean = s => String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function response(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }, body: JSON.stringify(body) };
}
function domainsFor(query) {
  const q = query.toLowerCase();
  const brand = BRAND_SITES.find(([name]) => new RegExp(`(^|\\W)${esc(name)}(\\W|$)`, 'i').test(q));
  return brand ? brand[1] : BRAND_SITES.flatMap(x => x[1]);
}
function findVariants(text) {
  const found = new Map();
  const re = /\b(4|6|8|12|16|18|24)\s*GB\s*(?:RAM)?\s*(?:\+|\/|,|with)\s*(64|128|256|512|1024|1)\s*(GB|TB)\b/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const ram = `${m[1]}GB`, storage = `${m[2] === '1' && m[3].toUpperCase() === 'TB' ? '1' : m[2]}${m[3].toUpperCase()}`;
    found.set(`${ram}/${storage}`, { ram, storage });
  }
  // Common prose format: 8GB RAM + 128GB storage, 12 GB + 256 GB.
  return [...found.values()];
}
function first(text, regex, group = 1) { const m = text.match(regex); return m ? String(m[group]).trim() : ''; }
function parseSpecs(pageText, title, source) {
  const t = pageText.replace(/\s+/g, ' ');
  const variants = findVariants(t);
  const get = (re) => first(t, re);
  const data = {
    model: title || '', source,
    displaySize: get(/(\d{1,2}(?:\.\d{1,2})?\s*(?:cm|inch|inches|\"))\s*(?:AMOLED|OLED|LCD|display)/i),
    displayType: get(/((?:AMOLED|OLED|P-OLED|pOLED|LCD|IPS LCD)[^.;]{0,45})/i),
    displayRes: get(/(\d{3,4}\s*[×x]\s*\d{3,4}(?:\s*pixels?)?)/i),
    refreshRate: get(/(\d{2,3}\s*Hz)/i), brightness: get(/(\d{3,5}\s*nits?)/i),
    battery: get(/(\d{3,5}\s*mAh)/i), charging: get(/(\d{2,3}\s*W\s*(?:FlashCharge|Flash Charge|SUPERVOOC|fast charging|charging)?)/i),
    thickness: get(/(\d(?:\.\d{1,2})?\s*mm)\s*(?:thick|thickness)/i), weight: get(/(\d{2,3}\s*g)\s*(?:weight|weighs)/i),
    earphoneJack: /3\.5\s*mm\s*(?:headphone|audio)?\s*jack/i.test(t) ? '3.5mm Jack' : '',
    fingerprint: /side[- ]mounted fingerprint|fingerprint sensor on the side/i.test(t) ? 'Side' : /in[- ]display fingerprint|under[- ]display fingerprint/i.test(t) ? 'Display' : '',
    ipRating: get(/(IP\s*\d{2}[A-Z]?(?:\s*\/\s*IP\s*\d{2}[A-Z]?)?)/i),
    speaker: /stereo speakers?/i.test(t) ? 'Stereo Speakers' : '',
    rearCamera: get(/((?:\d{2,3}\s*MP\s*){1,4}(?:rear|main|ultra[- ]wide|telephoto|camera)?)/i),
    cameraLens: get(/((?:ZEISS|Hasselblad|Leica|Sony)[^.;]{0,35})/i), videoRec: get(/(4K\s*@?\s*\d{1,2}\s*fps)/i),
    frontCamera: get(/(\d{2,3}\s*MP[^.;]{0,15}front camera)/i), memType: get(/((?:LPDDR[345X]+|UFS\s*[234](?:\.\d)?)[^.;]{0,25})/i),
    simSlot: /dual SIM/i.test(t) ? 'Dual SIM' : '', expandableRam: '', bodyType: '', extras: '', androidVersion: get(/(Android\s*\d{1,2})/i),
    securityYears: '', androidUpdates: '', processor: get(/((?:Snapdragon|Dimensity|MediaTek|Exynos|Tensor|A\d{1,2}\s*Bionic|Apple\s*A\d{1,2})[^.;]{0,45})/i),
    antutu: '', variants
  };
  return data;
}
async function searchWeb(query) {
  const domains = domainsFor(query);
  const brand = BRAND_SITES.find(([name]) => new RegExp(`(^|\\W)${esc(name)}(\\W|$)`, 'i').test(query.toLowerCase()));
  const siteFilter = brand ? ` ${domains.map(d => `site:${d}`).join(' OR ')}` : '';
  const q = `${query} India official specifications RAM storage${siteFilter}`;
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
  const res = await fetchWithTimeout(url, { headers: HEADERS }, 4500);
  if (!res.ok) throw new Error(`Web search service returned ${res.status}.`);
  const html = await res.text();
  const items = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) && items.length < 12) {
    let link = m[1].replace(/&amp;/g, '&');
    try {
      const u = new URL(link);
      const redirected = u.searchParams.get('uddg');
      if (redirected) link = decodeURIComponent(redirected);
      const parsed = new URL(link);
      const host = parsed.hostname.replace(/^www\./, '');
      const official = domains.some(d => host === d || host.endsWith(`.${d}`));
      if (official && /^https?:$/.test(parsed.protocol) && !items.some(x => x.url === parsed.href)) items.push({ url: parsed.href, title: clean(m[2]), host });
    } catch (_) {}
  }
  return items;
}
async function readPage(item) {
  const r = await fetchWithTimeout(item.url, { headers: HEADERS, redirect: 'follow' }, 3000);
  if (!r.ok) return null;
  const html = (await r.text()).slice(0, 2_500_000);
  const title = clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || item.title);
  const description = clean((html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']*)["']/i) || [])[1] || '');
  const jsonLd = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map(x => clean(x[1])).join(' ');
  const text = clean(`${description} ${jsonLd} ${html}`);
  return { title, text, url: item.url, host: new URL(item.url).hostname.replace(/^www\./, '') };
}
exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(200, { ok: true });
  if (event.httpMethod !== 'POST') return response(405, { error: 'Use POST.' });
  let query;
  try { query = String(JSON.parse(event.body || '{}').query || '').trim(); } catch (_) { return response(400, { error: 'Invalid request body.' }); }
  if (!query || query.length > 120) return response(400, { error: 'Enter a phone model name (maximum 120 characters).' });
  try {
    const results = await searchWeb(query);
    if (!results.length) return response(404, { error: `No official India product page was found for “${query}”. Try the complete model name (brand + model).` });
    // Limit parallel manufacturer requests: many official sites are slow or block bots.
    const pages = await Promise.all(results.slice(0, 3).map(readPage));
    const candidates = pages.filter(Boolean).map(p => ({ ...parseSpecs(p.text, p.title, `${p.host} (official website)`), pageUrl: p.url, pageText: p.text }));
    const qWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 1);
    candidates.sort((a, b) => qWords.filter(w => a.model.toLowerCase().includes(w)).length - qWords.filter(w => b.model.toLowerCase().includes(w)).length).reverse();
    const best = candidates.find(x => x.variants.length) || candidates[0];
    if (!best || !best.variants.length) return response(422, { error: `Found an official page, but could not verify RAM/storage variants for “${query}”. Open the official source and check the exact India variant.`, source: best?.source || '' });
    delete best.pageText;
    best.sourceUrl = best.pageUrl;
    delete best.pageUrl;
    return response(200, best);
  } catch (err) {
    const timedOut = err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
    return response(timedOut ? 504 : 502, { error: timedOut ? 'The free search service or official phone website took too long to respond. Please try again.' : `Free web lookup is temporarily unavailable: ${err.message || 'unknown error'}. Please retry in a moment.` });
  }
};
