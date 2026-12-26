// Rewrites the language list in README.md from languages/: the pictures of the first languages, a
// "See all N" fold with the rest, and a table with each language in its own name and in English.
// The count in the text and in the languages badge comes from languages/ too. The pictures
// themselves (docs/assets/languages-*.svg) are drawn separately and are not checked here.
//   node .github/scripts/readme_table.mjs [--check]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
const tag = { 'es-419': 'es-419', 'pt-br': 'pt-BR', 'pt-pt': 'pt-PT', 'zh-cn': 'zh-Hans', 'zh-tw': 'zh-Hant', 'fr-ca': 'fr-CA' };
// Names Intl lacks or gives in a form few people use: own name, English name.
const named = { ht: ['Kreyòl ayisyen', 'Haitian Creole'], ckb: ['کوردی (سۆرانی)', 'Kurdish (Sorani)'] };
const rows = readdirSync('languages').sort().map((code) => {
	const t = tag[code] ?? code;
	if (named[code]) return { code, own: named[code][0], en: named[code][1] };
	const own = new Intl.DisplayNames([t], { type: 'language' }).of(t);
	const en = new Intl.DisplayNames(['en'], { type: 'language' }).of(t);
	return { code, own: own[0].toLocaleUpperCase(t) + own.slice(1), en };
}).sort((a, b) => a.en.localeCompare(b.en));
const cols = 3, per = Math.ceil(rows.length / cols);
let html = '<table>\n';
for (let i = 0; i < per; i++) {
	html += '<tr>' + [0, 1, 2].map((c) => rows[c * per + i]).map((r) => (r ? `<td><a href="languages/${r.code}/"><b>${r.own}</b></a> <sub>${r.en} · <code>${r.code}</code></sub></td>` : '<td></td>')).join('') + '</tr>\n';
}
html += '</table>';
const n = rows.length;
const pic = (name, alt) => `<a href="languages/"><picture><source media="(max-width: 600px) and (prefers-color-scheme: light)" srcset="docs/assets/${name}-light-narrow.svg"><source media="(max-width: 600px)" srcset="docs/assets/${name}-dark-narrow.svg"><source media="(prefers-color-scheme: light)" srcset="docs/assets/${name}-light.svg"><img src="docs/assets/${name}-dark.svg" width="100%" alt="${alt}"></picture></a>`;
const list = [
	pic('languages', 'Languages you can install'),
	'',
	'<details>',
	`<summary><b>See all ${n} languages</b></summary>`,
	'',
	pic('languages-more', 'More languages'),
	'',
	'</details>',
	'',
	'<details>',
	'<summary><sub>As a table</sub></summary>',
	'',
	html,
	'',
	'</details>',
].join('\n');
// Windows checkouts can have CRLF line endings; they don't count as a difference.
const p = 'README.md', old = readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
const next = old.replace(/<!-- languages:start -->[\s\S]*<!-- languages:end -->/, `<!-- languages:start -->\n${list}\n<!-- languages:end -->`)
	.replace(/\d+ languages besides English/, `${n} languages besides English`)
	.replace(/badge\/languages-\d+%20%2B%20English/, `badge/languages-${n}%20%2B%20English`)
	.replace(/alt="languages: \d+ \+ English"/, `alt="languages: ${n} + English"`);
if (process.argv.includes('--check')) { if (next !== old) { console.error('README language list is out of date: run node .github/scripts/readme_table.mjs'); process.exit(1); } }
else writeFileSync(p, next);
console.log(`${rows.length} languages`);
