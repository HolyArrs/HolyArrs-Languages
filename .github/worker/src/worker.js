// Languages: api.holyarrs.com/addons/languages/ - languages.json, the language packs
// (languages/<code>/<version>.json.bz2) and stats.json. Files come only from the
// holyarrs-languages bucket. Counts are per language (language-de) plus the old
// shared "language-packs" total.
import { countDownload, addonsPath, served } from '../../shared/core.js';

const RE = /^\/languages\/([a-z]{2,3}(?:-[a-z0-9]{2,4})?)\/[^/]+\.json\.bz2$/i;

export function classify(path) {
  const m = path.match(RE);
  return m ? { key: 'language-' + m[1].toLowerCase() } : null;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const sub = addonsPath(url, 'languages');
    if (sub === null) return new Response('Not found', { status: 404 });
    // stats.json is built by holyarrs-counter (service binding, no public route of its own).
    if (sub === '/stats.json') return env.STATS.fetch(request);
    if (sub !== '/languages.json' && !sub.startsWith('/languages/')) return new Response('Not found', { status: 404 });
    url.pathname = sub;
    // Pack files never change once published (the version is in the name).
    const res = await served(env.FILES, sub.slice(1), request, ctx, sub.endsWith('.json.bz2'));
    const hit = res.status === 200 && classify(url.pathname);
    if (hit) {
      await countDownload({
        request, url, env,
        seen: [env.COUNTER, 'seen'],
        store: [env.COUNTER, 'languages'],
        key: hit.key,
        also: [env.COUNTER, 'all', 'language-packs'],
      }).catch(() => {});
    }
    return res;
  },
};
