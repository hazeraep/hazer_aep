// Netlify Function: finds your newest Short and 6 newest Tutorials and returns small JSON for the page.
// 1) tries the public YouTube RSS feed, 2) if YouTube refuses that, falls back to the YouTube Data API
// (uses the same YOUTUBE_API_KEY as the subscriber counter). Cached ~15 minutes on the Netlify CDN.
//
// Set these in Netlify > Project configuration > Environment variables (recommended):
//   TUTORIALS_PLAYLIST_ID  = your Tutorials playlist ID (starts with PL)
//   YOUTUBE_API_KEY        = your API key
// Open /api/youtube?debug=1 to see why a section is empty.
const SHORTS = process.env.SHORTS_PLAYLIST_ID || 'UUSHodj5gWYLCS2axQpl1d10jw';
const TUTORIALS = process.env.TUTORIALS_PLAYLIST_ID || 'TUTORIALS_PLAYLIST_ID'; // or paste your Tutorials playlist ID here
const KEY = process.env.YOUTUBE_API_KEY;

const unescapeXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
const newestFirst = list => list.sort((a, b) => (b.published || '').localeCompare(a.published || ''));

async function viaRss(id) {
  const r = await fetch('https://www.youtube.com/feeds/videos.xml?playlist_id=' + encodeURIComponent(id), {
    signal: AbortSignal.timeout(8000),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; hazer-site)', 'accept-language': 'en-US,en;q=0.9' }
  });
  if (!r.ok) throw new Error('http ' + r.status);
  const xml = await r.text();
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const pick = re => (m[1].match(re) || [])[1];
    const id = pick(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    if (id) out.push({ id, title: unescapeXml(pick(/<title>([^<]*)<\/title>/) || ''), published: pick(/<published>([^<]+)<\/published>/) || '' });
  }
  if (!out.length) throw new Error('no entries');
  return newestFirst(out);
}

async function viaApi(id) {
  if (!KEY) throw new Error('YOUTUBE_API_KEY not set');
  const r = await fetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=15&playlistId=' +
    encodeURIComponent(id) + '&key=' + encodeURIComponent(KEY), { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('http ' + r.status);
  const items = (await r.json()).items || [];
  const out = items
    .map(i => ({ id: i.contentDetails && i.contentDetails.videoId, title: (i.snippet && i.snippet.title) || '', published: (i.contentDetails && i.contentDetails.videoPublishedAt) || (i.snippet && i.snippet.publishedAt) || '' }))
    .filter(v => v.id && v.title !== 'Private video' && v.title !== 'Deleted video');
  if (!out.length) throw new Error('no items');
  return newestFirst(out);
}

async function readFeed(id, name, errs) {
  if (!id || id === 'TUTORIALS_PLAYLIST_ID') { errs[name] = 'playlist ID not set'; return []; }
  try { return await viaRss(id); } catch (e) { errs[name] = 'rss: ' + e.message; }
  try { return await viaApi(id); } catch (e) { errs[name] += ' | api: ' + e.message; return []; }
}

exports.handler = async (event) => {
  const errs = {};
  const [shorts, tuts] = await Promise.all([readFeed(SHORTS, 'shorts', errs), readFeed(TUTORIALS, 'tutorials', errs)]);
  const result = { short: shorts[0] || null, tutorials: tuts.slice(0, 6) };
  const debug = !!(event && event.queryStringParameters && event.queryStringParameters.debug);
  if (debug) result.debug = errs;
  const ok = result.short || result.tutorials.length;
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': ok && !debug ? 'public, s-maxage=900, stale-while-revalidate=900' : 'no-store'
    },
    body: JSON.stringify(result)
  };
};
