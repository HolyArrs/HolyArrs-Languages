// Writes the list that holyarrs.com/add-ons/languages/ shows, from the signed list HolyArrs downloads:
//   node .github/scripts/site_list.mjs languages.json PUBLISHED/site.json
// One entry per released language, its newest pack only. .github/page/ puts them on the page.
import { readFileSync, writeFileSync } from 'node:fs';
import { flagSvg } from './flags.mjs';

const [from, to] = process.argv.slice(2);
if (!to) { console.error('usage: node .github/scripts/site_list.mjs languages.json PUBLISHED/site.json'); process.exit(1); }

const nameIn = (code, inLang) => { try { const n = new Intl.DisplayNames([inLang], { type: 'language' }).of(code); return n.charAt(0).toLocaleUpperCase(inLang) + n.slice(1); } catch { return code; } };
const country = (region) => { try { return region ? new Intl.DisplayNames(['en'], { type: 'region' }).of(region) : ''; } catch { return ''; } };
// The country a flag stands for: the code's own region, else the one the language is most used in.
const home = (code) => {
  if (code === 'ar') return 'SA'; // the flag it uses
  try { const own = code.split('-')[1]; return own?.length === 2 ? own.toUpperCase() : new Intl.Locale(code).maximize().region || ''; } catch { return ''; }
};
// The same regions as the app's own Region filter; everything else is Europe.
const REGIONS = {
  Americas: ['US', 'CA', 'BR', 'MX', 'AR', '419'],
  Asia: ['CN', 'TW', 'HK', 'JP', 'KR', 'IN', 'BD', 'ID', 'MY', 'PH', 'VN', 'TH', 'PK', 'AF', 'NP', 'LK', 'MM', 'KH', 'UZ', 'KZ', 'AZ', 'GE', 'AM', 'MN'],
  'Middle East': ['IL', 'IR', 'EG', 'SA', 'TR', 'IQ', 'AE'],
  Africa: ['ET', 'TZ', 'ZA', 'KE', 'NG'],
};
const newer = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0;

const signed = JSON.parse(Buffer.from(JSON.parse(readFileSync(from, 'utf8')).payload, 'base64').toString());
const newest = new Map();
for (const e of signed.entries) {
  if (String(e.version).includes('-')) continue; // a test pack
  const had = newest.get(e.id);
  if (!had || newer(String(e.version), String(had.version))) newest.set(e.id, e);
}
const list = [...newest.values()].map((e) => {
  const code = String(e.id).replace(/^lang-/, ''), at = home(code);
  return { code, native: nameIn(code, code), english: nameIn(code, 'en'), country: country(at),
    region: Object.keys(REGIONS).find((r) => REGIONS[r].includes(at)) || 'Europe', version: String(e.version), size: Number(e.size) || 0, flag: flagSvg(code) };
}).sort((a, b) => a.english.localeCompare(b.english, 'en'));
if (!list.length) throw new Error('no released languages in the list');
writeFileSync(to, JSON.stringify(list, null, 1) + '\n');
console.log(`site.json: ${list.length} languages`);
for (const l of list) if (!l.flag || l.english === l.code) console.log(`::warning::${l.code} has no ${l.flag ? 'name' : 'flag'} for the website`);
