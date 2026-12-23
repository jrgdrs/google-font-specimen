// Parser for the Google Fonts popularity export (analytics/index.txt).
// The file is a flattened table: family, designer(s), total views, 7 day
// views, change. A record ends with the change line, so parsing is sequential.

const NUM = /^[\d,]+$/;
const CHANGE = /^[+-]?\d+%$/;
const HEADER = new Set(['Font family', 'Designer', 'Total Views', '7 day views', '7 day change']);

export function parseAnalytics(text) {
  const records = [];
  let buffer = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || HEADER.has(line)) continue;
    buffer.push(line);
    if (!CHANGE.test(line)) continue;
    const [family, ...rest] = buffer;
    const [totalViews, weekViews] = rest.slice(-3, -1);
    if (rest.length >= 3 && NUM.test(totalViews) && NUM.test(weekViews)) {
      records.push({
        family,
        designers: rest.slice(0, -3),
        totalViews: Number(totalViews.replace(/,/g, '')),
        weekViews: Number(weekViews.replace(/,/g, '')),
        change: line,
      });
    }
    buffer = [];
  }
  return records;
}

/** Run an async worker over items with a bounded number of parallel jobs. */
export async function pool(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}
