// holyarrs.com/add-ons/languages/: the page itself belongs to the website (HolyArrs-Site). This Worker puts the
// languages from the "published" branch into its list, so a language shows up once its pack is published. If anything
// goes wrong, people get the website's page as it is.

const PAGE = "/add-ons/languages/";
const PUBLISHED = "https://raw.githubusercontent.com/HolyArrs/HolyArrs-Languages/published";
const STATS = "https://api.holyarrs.com/addons/languages/stats.json";

export default {
  async fetch(request, env) {
    return request.method === "GET" && new URL(request.url).pathname === PAGE ? page(request, env) : fetch(request);
  },
};

const cached = (url) =>
  fetch(url, { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 300, "300-599": -1 } }, signal: AbortSignal.timeout(3000) });

async function page(request, env) {
  // The website's own tag says nothing about our list, so a browser must never get "not changed" from it.
  const plain = new Request(request);
  plain.headers.delete("if-none-match");
  plain.headers.delete("if-modified-since");
  const [site, found] = await Promise.all([fetch(plain), list(env).catch(() => null)]);
  if (!found || site.status !== 200 || !(site.headers.get("content-type") || "").includes("text/html")) return site;
  const res = new Response(site.body, site);
  res.headers.delete("etag");
  res.headers.delete("last-modified");
  const count = (text) => text.replace(/\b\d+ languages\b/, `${found.count} languages`);
  const words = () => {
    let text = "";
    return {
      text(t) {
        text += t.text;
        if (t.lastInTextNode) { t.replace(count(text), { html: true }); text = ""; } else t.remove();
      },
    };
  };
  return new HTMLRewriter()
    .on('meta[name="description"], meta[property="og:description"]', { element(el) { el.setAttribute("content", count(el.getAttribute("content") || "")); } })
    .on(".tv-stage__copy .tv-lede", words())
    .on("#languages .ix-count", words())
    .on("#languages ul.ix-list", { element(el) { el.append(found.rows, { html: true }); if (found.downloads) el.setAttribute("class", "ix-list has-dl"); } })
    .on("#languages ul.ix-list > li.ix-row:not(.ix-head)", { element(el) { el.remove(); } })
    .transform(res);
}

async function list(env) {
  const [languages, stats] = await Promise.all([
    cached(`${env.PUBLISHED || PUBLISHED}/site.json`).then((r) => (r.ok ? r.json() : null)),
    // The page swaps in the live numbers itself; these are for the first look.
    (env.STATS ? env.STATS.fetch(STATS, { signal: AbortSignal.timeout(3000) }) : cached(STATS)).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  if (!languages?.length) return null;
  const got = languages.map((l) => { const n = stats[`language-${l.code}`]?.downloads; return { ...l, downloads: Number.isFinite(n) ? n : null }; });
  return { count: got.length, downloads: got.some((l) => l.downloads !== null), rows: got.map(row).join("") };
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// A flag is plain shapes and nothing else; anything different is left out.
const SHAPES = /^(?:<(?:rect|circle|polygon|path)(?: (?:x|y|width|height|cx|cy|r|points|d|fill|stroke|stroke-width|transform|opacity)="[\w#.,() -]*")*\/>)*$/;
const flag = (svg) => (SHAPES.test(String(svg ?? "")) ? svg ?? "" : "");

// The same markup as the website's own rows, so its styles, search and sorting fit.
function row(l) {
  const words = `${l.native} ${l.english} ${l.code} ${l.country}`.toLowerCase();
  return `<li class="ix-row" data-code="${esc(l.code)}" data-name="${esc(l.english)}" data-text="${esc(words)}" data-region="${esc(l.region)}" data-country="${esc(l.country)}" data-version="${esc(l.version)}" data-size="${Number(l.size) || 0}" data-downloads="${l.downloads ?? ""}">
        <div class="ix-site"><b><bdi lang="${esc(l.code)}">${esc(l.native)}</bdi></b>${l.english !== l.native ? `<span>${esc(l.english)}</span>` : ""}</div>
        <div class="ix-lang"><span class="ix-lc"><svg viewBox="0 0 30 20" width="22" height="15" aria-hidden="true">${flag(l.flag)}</svg>${esc(l.code.toUpperCase())}</span></div>
        <div class="lg-country">${esc(l.country)}</div>
        <div class="lg-num lg-dl">${l.downloads === null ? "" : l.downloads.toLocaleString("en-US")}</div>
        <div class="lg-num lg-ver">v${esc(l.version)}</div>
        <div class="lg-num lg-size">${l.size ? size(l.size) : ""}</div>
      </li>`;
}
