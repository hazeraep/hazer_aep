// Netlify Function: reads the YouTube RSS feeds on the server (no CORS problem)
// and returns small JSON for the page. Responses are cached ~15 minutes on the Netlify CDN.
//
// Playlist IDs can be changed without editing code: set SHORTS_PLAYLIST_ID and
// TUTORIALS_PLAYLIST_ID in Netlify > Project configuration > Environment variables.
const SHORTS = process.env.SHORTS_PLAYLIST_ID || 'UUSHodj5gWYLCS2axQpl1d10jw';
const TUTORIALS = process.env.TUTORIALS_PLAYLIST_ID || 'TUTORIALS_PLAYLIST_ID'; // <- put your Tutorials playlist ID here (starts with PL)

const unescapeXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

async function readFeed(playlistId) {
  if (!playlistId || playlistId === 'TUTORIALS_PLAYLIST_ID') return [];
  const r = await fetch('https://www.youtube.com/feeds/videos.xml?playlist_id=' + encodeURIComponent(playlistId), {
    signal: AbortSignal.timeout(8000),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; hazer-site)' }
  });
  if (!r.ok) throw new Error('feed ' + r.status);
  const xml = await r.text();
  const out = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const pick = re => (m[1].match(re) || [])[1];
    const id = pick(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    if (id) out.push({
      id,
      title: unescapeXml(pick(/<title>([^<]*)<\/title>/) || ''),
      published: pick(/<published>([^<]+)<\/published>/) || ''
    });
  }
  return out.sort((a, b) => b.published.localeCompare(a.published)); // newest first
}

exports.handler = async () => {
  const [s, t] = await Promise.allSettled([readFeed(SHORTS), readFeed(TUTORIALS)]);
  const short = (s.status === 'fulfilled' && s.value[0]) || null;
  const tutorials = t.status === 'fulfilled' ? t.value.slice(0, 6) : [];
  const ok = short || tutorials.length;
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': ok ? 'public, s-maxage=900, stale-while-revalidate=900' : 'no-store'
    },
    body: JSON.stringify({ short, tutorials })
  };
};
