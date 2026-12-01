// Prefer an evidenced Protrepsis OJS article landing page, not a DOI or PDF.
const HOSTS = new Set(["protrepsis.cucsh.udg.mx", "www.protrepsis.cucsh.udg.mx"]);
function articlePage(value) {
  if (typeof value !== "string") return null;
  try {
    const u = new URL(value);
    if (!["http:", "https:"].includes(u.protocol) || !HOSTS.has(u.hostname) ||
        u.username || u.password || u.port ||
        !/^\/index\.php\/prot\/article\/view\/\d+\/?$/.test(u.pathname)) return null;
    return u.href;
  } catch { return null; }
}
export function protrepsisOriginalRecordUrl(item) {
  const sources = Array.isArray(item?.sourceRecords) ? item.sourceRecords : [];
  const statuses = [item?.sourceAvailability, ...sources.map(s => s?.accessStatus)]
    .filter(s => ["original-page-unavailable", "original-page-archived-only"].includes(s?.status));
  const candidates = [item?.urls?.canonical, item?.urls?.landing, item?.urls?.reference,
    ...(Array.isArray(item?.urls?.relations) ? item.urls.relations : []),
    ...sources.flatMap(s => Array.isArray(s?.relations) ? s.relations : [])];
  for (const candidate of candidates) {
    const page = articlePage(candidate);
    if (!page || statuses.some(s => {
      const old = articlePage(s.originalUrl);
      return !s.originalUrl || (old && new URL(old).pathname.replace(/\/$/, "") === new URL(page).pathname.replace(/\/$/, ""));
    })) continue;
    return page;
  }
  return null;
}
