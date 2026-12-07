// Netlify Function: returns the live YouTube subscriber count as {"count": 412}.
// The API key stays on the server: set YOUTUBE_API_KEY in Netlify > Project configuration > Environment variables.
const CHANNEL = 'UCodj5gWYLCS2axQpl1d10jw';

exports.handler = async () => {
  let count = null;
  try {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) throw new Error('missing key');
    const r = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=statistics&id=' + CHANNEL + '&key=' + encodeURIComponent(key),
      { signal: AbortSignal.timeout(8000) }
    );
    if (!r.ok) throw new Error('api ' + r.status);
    const item = ((await r.json()).items || [])[0];
    const st = item && item.statistics;
    const n = st && !st.hiddenSubscriberCount ? parseInt(st.subscriberCount, 10) : NaN;
    if (Number.isFinite(n)) count = n;
  } catch (e) { /* the page falls back to "400+" */ }
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': count !== null ? 'public, s-maxage=300, stale-while-revalidate=300' : 'no-store'
    },
    body: JSON.stringify({ count })
  };
};

