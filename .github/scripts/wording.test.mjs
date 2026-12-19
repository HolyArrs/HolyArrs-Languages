// Wording checks that slots and markers can't catch (check-lang.mjs covers keys, {slots} and <markers>).
// Run: HOLYARRS_APP=<HolyArrs checkout> node --test .github/scripts/wording.test.mjs
// A line not translated yet is skipped; a key English no longer has fails, so a renamed key is noticed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..', 'languages');
const app = process.env.HOLYARRS_APP;
if (!app) throw new Error('set HOLYARRS_APP to a HolyArrs checkout');
const enDir = join(app, 'app', 'frontend', 'src', 'lib', 'core', 'i18n', 'messages', 'en');
const codes = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const cache = new Map();
const read = (p) => {
	if (!cache.has(p)) cache.set(p, existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {});
	return cache.get(p);
};
/** One language's line, or undefined when it is not translated yet. */
function line(code, area, key) {
	assert.ok(key in read(join(enDir, `${area}.json`)), `English has no ${key} (${area}.json)`);
	return read(join(root, code, `${area}.json`))[key];
}
const each = (area, key, fn) => {
	for (const code of codes) {
		const s = line(code, area, key);
		if (s !== undefined) fn(code, s);
	}
};

test('the custom hint names the Custom button as it reads on screen', () => {
	for (const code of codes) {
		const hint = line(code, 'settings-users', 'settings.users.customHint');
		const button = line(code, 'settings-users', 'settings.users.custom');
		if (hint !== undefined && button !== undefined) assert.ok(hint.includes(button), code);
	}
});

test('Serbian lines stay in Cyrillic', () => {
	const s = line('sr', 'settings-users', 'settings.users.customHint');
	if (s !== undefined) assert.doesNotMatch(s, /[A-Za-z]/);
});

test('the free space choices name their unit and give their example', () => {
	each('mediafiles', 'mediafiles.storage.strategy.most_free', (code, s) => assert.match(s, /[(（]/, code));
	for (const k of ['most_free', 'most_free_percent']) each('mediafiles', `mediafiles.storage.strategyHint.${k}`, (code, s) => assert.match(s, /4/, `${code} ${k}`));
	each('mediafiles', 'mediafiles.storage.strategyHint.most_free_percent', (code, s) => assert.match(s, /50\s?[%٪]|[%٪]\s?50/, code));
});

test('the edition refusal uses the edition field word, not the Version word', () => {
	const words = {
		ar: ['الإصدار', 'النسخة'],
		bn: ['এডিশন', 'সংস্করণ'],
		cs: ['edic', 'vydání'],
		fa: ['ویرایش', 'نسخه'],
		hi: ['एडिशन', 'संस्करण'],
		ja: ['版', 'エディション'],
		pl: ['wydani', 'edycj'],
		ru: ['версию фильма', 'издание'],
		sk: ['edíci', 'vydanie'],
		ta: ['வெளியீட்டு வடிவ', 'பதிப்ப'],
		tr: ['baskı', 'sürüm'],
		'zh-cn': ['剪辑版', '版本'],
		'zh-tw': ['剪輯版', '版本']
	};
	for (const [code, [edition, version]] of Object.entries(words)) {
		const s = line(code, 'movies', 'movies.versions.editionInvalid')?.toLowerCase();
		if (s === undefined) continue;
		assert.ok(s.includes(edition), `${code} lacks ${edition}`);
		assert.ok(!s.includes(version), `${code} says ${version}`);
	}
	for (const [code, version] of [['ar', 'النسخة'], ['cs', 'verze'], ['da', 'version'], ['fr', 'version']]) {
		const s = line(code, 'movies', 'movies.versions.editionFileHint')?.toLowerCase();
		if (s !== undefined) assert.ok(!s.includes(version), code);
	}
	for (const code of ['zh-cn', 'zh-tw', 'ja']) {
		const s = line(code, 'movies', 'movies.versions.editionInvalid');
		if (s !== undefined) assert.doesNotMatch(s, /[(),]/, `${code} uses half-width brackets or commas`);
	}
});

test('folders the metadata server did not answer for read as not looked up, never as not found', () => {
	for (const [code, found] of [['ru', /найти|найд/], ['uk', /знайти|знайд/], ['pl', /znalez/], ['cs', /nalez/], ['sk', /nájd/], ['bg', /намер/], ['sr', /пронађ/], ['hr', /pronađ/]]) {
		const notLooked = line(code, 'mediafiles', 'mediafiles.adopt.not_looked_up');
		if (notLooked !== undefined) assert.notEqual(notLooked, line(code, 'mediafiles', 'mediafiles.adopt.unmatched'), code);
		const lines = [notLooked, line(code, 'library', 'library.import.lookFailAll'), line(code, 'library', 'library.import.lookFailSome'), line(code, 'server-lines', 'server.library.the-server-holyarrs-gets-details-from')];
		for (const s of lines) if (s !== undefined) assert.doesNotMatch(s.toLowerCase(), found, code);
	}
});

test('Ukrainian says тека for folder in the import lines', () => {
	const lib = ['foldersPart', 'leftHint', 'leaveAsk', 'interrupted', 'interruptedLeft', 'interruptedSignedOut', 'askScanRestOne', 'askScanRestMany', 'lookFailSome', 'lookFailAll'].map((k) => `library.import.${k}`);
	const srv = ['is-already-in-the-library-in', 'the-server-holyarrs-gets-details-from', 'the-server-holyarrs-gets-details-from-2'].map((k) => `server.library.${k}`);
	for (const [area, keys] of [['library', [...lib, 'library.byHand.wherePlaced', 'library.byHand.wherePlacedMove']], ['server-lines', srv]]) {
		for (const k of keys) {
			const s = line('uk', area, k);
			if (s !== undefined) assert.doesNotMatch(s.toLowerCase(), /папк|папок/, k);
		}
	}
});
