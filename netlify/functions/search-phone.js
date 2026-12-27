// Free-first Netlify phone lookup. No Gemini key is required.
// Short names are expanded only when the brand is reasonably identifiable.

const BRAND_SITES = {
  vivo: ['vivo.com/in'], iqoo: ['iqoo.com/in'], samsung: ['samsung.com/in'],
  oneplus: ['oneplus.in', 'oneplus.com/in'], oppo: ['oppo.com/in'], realme: ['realme.com/in'],
  redmi: ['mi.com/in', 'xiaomi.com/in'], xiaomi: ['mi.com/in', 'xiaomi.com/in'],
  poco: ['po.co/in', 'mi.com/in'], motorola: ['motorola.in', 'motorola.com'],
  nothing: ['nothing.tech'], cmf: ['nothing.tech'], apple: ['apple.com/in'],
  google: ['store.google.com/in', 'google.com']
};

// Conservative aliases: do not guess when a short model number is ambiguous.
const SHORT_MODEL_ALIASES = [
  [/^v\s*70$/i, 'vivo', 'Vivo V70'], [/^v\s*60$/i, 'vivo', 'Vivo V60'],
  [/^x\s*200(?:\s*(?:pro|fe))?$/i, 'vivo', 'Vivo X200'],
  [/^x\s*100(?:\s*(?:pro))?$/i, 'vivo', 'Vivo X100'],
  [/^s\s*25(?:\s*(?:ultra|plus|\+))?$/i, 'samsung', 'Samsung Galaxy S25'],
  [/^s\s*24(?:\s*(?:ultra|plus|\+))?$/i, 'samsung', 'Samsung Galaxy S24'],
  [/^z\s*fold\s*7$/i, 'samsung', 'Samsung Galaxy Z Fold7'],
  [/^z\s*flip\s*7$/i, 'samsung', 'Samsung Galaxy Z Flip7'],
  [/^phone\s*\(3\)$/i, 'nothing', 'Nothing Phone (3)']
];

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
  'Accept-Language': 'en-IN,en;q=0.9'
};
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = s => String(s || '')
  .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim();

function json(statusCode, body) {
  return { statusCode, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  }, body: JSON.stringify(body) };
}
async function fetchTimeout(url, ms = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(url, { headers: HEADERS, signal: controller.signal, redirect: 'follow' }); }
  finally { clearTimeout(timer); }
}
function resolveQuery(input) {
  const q = input.replace(/\s+/g, ' ').trim();
  const lower = q.toLowerCase();
  const brands = Object.keys(BRAND_SITES);
  const brand = brands.find(b => new RegExp(`(^|\\W)${esc(b)}(\\W|$)`, 'i').test(lower));
  if (brand) return { query: q, brand, inferred: false };
  for (const [pattern, inferredBrand, expanded] of SHORT_MODEL_ALIASES) {
    if (pattern.test(q)) return { query: expanded, brand: inferredBrand, inferred: true };
  }
  // Do not silently guess bare numbers such as "15", "A5" or "Note 14".
  return { query: q, brand: null, inferred: false };
}
function findVariants(text) {
  const found = new Map();
  const patterns = [
    /\b(4|6|8|12|16|18|24)\s*GB\s*(?:RAM)?\s*(?:\+|\/|,|with)\s*(64|128|256|512|1024|1)\s*(GB|TB)\b/gi,
    /\b(4|6|8|12|16|18|24)\s*GB\s*RAM\b[^.]{0,45}?\b(64|128|256|512|1024)\s*GB\s*(?:storage|ROM)?\b/gi
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(text)) !== null) {
      const storageNum = m[2], unit = (m[3] || 'GB').toUpperCase();
      const ram = `${m[1]}GB`, storage = `${storageNum}${unit}`;
      found.set(`${ram}/${storage}`, { ram, storage });
    }
  }
  return [...found.values()];
}
function first(text, re) { const m = text.match(re); return m ? m[1].trim() : ''; }
function parseSpecs(text, title, source) {
  const t = text.replace(/\s+/g, ' ');
  const get = re => first(t, re);
  return {
    model: title || '', source,
    displaySize: get(/(\d{1,2}(?:\.\d{1,2})?\s*(?:cm|inch|inches|"))\s*(?:AMOLED|OLED|LCD|display)/i),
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
    frontCamera: get(/(\d{2,3}\s*MP[^.;]{0,15}front camera)/i),
    memType: get(/((?:LPDDR[345X]+|UFS\s*[234](?:\.\d)?)[^.;]{0,25})/i),
    simSlot: /dual SIM/i.test(t) ? 'Dual SIM' : '', expandableRam: '', bodyType: '', extras: '',
    androidVersion: get(/(Android\s*\d{1,2})/i), securityYears: '', androidUpdates: '',
    processor: get(/((?:Snapdragon|Dimensity|MediaTek|Exynos|Tensor|A\d{1,2}\s*Bionic|Apple\s*A\d{1,2})[^.;]{0,45})/i),
    antutu: '', variants: findVariants(t)
  };
}
function officialHost(host, domains) {
  const normalizedHost = String(host || '')
    .toLowerCase()
    .replace(/^www\./, '');

  return domains.some(d => {
    const domain = String(d)
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .replace(/^www\./, '');

    return domain && (
      normalizedHost === domain ||
      normalizedHost.endsWith(`.${domain}`)
    );
  });
}
async function searchWeb(query, brand) {
  const domains = brand ? BRAND_SITES[brand] : Object.values(BRAND_SITES).flat();
  const sitePart = brand ? ` ${domains.map(d => `site:${d}`).join(' OR ')}` : '';
  const queries = [
    `${query} India specifications RAM storage official${sitePart}`,
    `${query} smartphone specifications India RAM ROM${sitePart}`
  ];
  const all = new Map();
  for (const q of queries) {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`;
    const res = await fetchTimeout(url, 4500);
    if (!res.ok) continue;
    const html = await res.text();
    const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = re.exec(html)) && all.size < 15) {
      let link = m[1].replace(/&amp;/g, '&');
      try {
        const u = new URL(link); const redirected = u.searchParams.get('uddg');
        if (redirected) link = decodeURIComponent(redirected);
        const parsed = new URL(link); const host = parsed.hostname.replace(/^www\./, '');
        if (!/^https?:$/.test(parsed.protocol)) continue;
        // Prefer the detected manufacturer's official domains. If no brand is known,
        // retain only recognized manufacturer domains, never arbitrary scraped sites.
        if (officialHost(host, domains)) all.set(parsed.href, { url: parsed.href, title: clean(m[2]), host });
      } catch (_) {}
    }
    if (all.size >= 5) break;
  }
  return [...all.values()];
}
async function readPage(item) {
  try {
    const r = await fetchTimeout(item.url, 4000);
    if (!r.ok) return null;
    const html = (await r.text()).slice(0, 2500000);
    const title = clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || item.title);
    const descMatch = html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']*)["']/i);
    const desc = clean(descMatch?.[1] || '');
    const jsonLd = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map(x => clean(x[1])).join(' ');
    return { title, text: clean(`${desc} ${jsonLd} ${html}`), url: item.url, host: new URL(item.url).hostname.replace(/^www\./, '') };
  } catch (_) { return null; }
}
exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return json(200, { ok: true });
  if (event.httpMethod !== 'POST') return json(405, { error: 'Use POST.' });
  let input;
  try { input = String(JSON.parse(event.body || '{}').query || '').trim(); }
  catch (_) { return json(400, { error: 'Invalid request body.' }); }
  if (!input || input.length > 120) return json(400, { error: 'Enter a phone model name (maximum 120 characters).' });
  const resolved = resolveQuery(input);
  if (!resolved.brand) {
    return json(400, { error: `I couldn't safely identify the brand from “${input}”. Please add the brand (for example, Vivo V70 or Samsung S25). Short names that match multiple brands need a brand to avoid incorrect specifications.` });
  }
  try {
    const results = await searchWeb(resolved.query, resolved.brand);
    if (!results.length) return json(404, { error: `No matching official India page was found for “${resolved.query}”. Try the full model name or check the spelling.`, searchedModel: resolved.query, brand: resolved.brand });
    const pages = await Promise.all(results.slice(0, 4).map(readPage));
    const candidates = pages.filter(Boolean).map(p => ({ ...parseSpecs(p.text, p.title, `${p.host} (official website)`), sourceUrl: p.url }));
    const words = resolved.query.toLowerCase().split(/\s+/).filter(w => w.length > 1);
    candidates.sort((a, b) => words.filter(w => b.model.toLowerCase().includes(w)).length - words.filter(w => a.model.toLowerCase().includes(w)).length);
    const best = candidates.find(x => x.variants.length) || candidates[0];
    if (!best || !best.variants.length) return json(422, { error: `Found an official page for ${resolved.query}, but could not verify RAM/storage variants from the page. No variant has been invented.`, source: best?.source || '', sourceUrl: best?.sourceUrl || '' });
    best.model = best.model || resolved.query;
    if (resolved.inferred) best.searchMatchedAs = input;
    return json(200, best);
  } catch (err) {
    const timeout = err?.name === 'AbortError' || /timeout|aborted/i.test(err?.message || '');
    return json(timeout ? 504 : 502, { error: timeout ? 'The free public search or manufacturer site timed out. Please retry.' : `Free lookup failed: ${err.message || 'unknown error'}. Please retry.` });
  }
};
