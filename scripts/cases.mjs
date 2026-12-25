// Writes `fixtures/cases.json`: odd names drawn at random and what the
// JavaScript package answers, for the four packages to agree on. Run it after
// a change of the rules: `npm run cases` in `js`.
// Two arguments write another number of them elsewhere: count, file.
import { readFileSync, writeFileSync } from 'node:fs';
import { checkName, cleanName } from '../js/src/index.ts';

const at = (path) => new URL('../' + path, import.meta.url);
const { valid, refused } = JSON.parse(readFileSync(at('fixtures/names.json'), 'utf8'));
const names = [...valid, ...refused.map((r) => r.name)];
const signs = [...'\'’.,·・-_`"–&@ 😀★7٣𝓗ⓗｈᴀ🅰ﾞゞﬁª™ㅤ་﷽Ǆ\u0301\u0302\u0327\u0336\u064e\u0e47\u094d\u200c\u200c\u200d\u202e\ufeff\u00a0\u0000\u0085\u05f3\u05f3\u3099\ue000\u{e0041}\u{1ccd6}\u{1ccf1}'];
const letters = [...'aéBAIоεАαК田カが한ㅋحהمשक़ш්รกြམཱུßɛʜӏ'];

let seed = 2026;
const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
const pick = (list) => list[next(list.length)];
// The oldest Python supported has Unicode 13: what came after has no accents
// to compose or letters behind it there.
const { default: later } = await import(new URL('../js/node_modules/@unicode/unicode-13.0.0/General_Category/Unassigned/code-points.mjs', import.meta.url).href);
const unknown = new Set(later);
const anything = () => { const c = next(5) ? next(0x3400) : next(0x20000); return unknown.has(c) || (c >= 0xd800 && c < 0xe000) ? 'x' : String.fromCodePoint(c); };

function draw() {
	const chars = next(3) ? [...pick(names)] : [];
	for (let n = 1 + next(chars.length ? 4 : 10); n > 0; n--) {
		const char = [() => pick(signs), () => pick(letters), anything][next(8) < 4 ? 0 : next(4) < 3 ? 1 : 2]();
		chars.splice(next(chars.length + 1), 0, ...Array(next(6) ? 1 : 1 + next(6)).fill(char));
	}
	if (!next(6)) chars.push(' ', ...pick(names));
	return chars.join('');
}
function options() {
	const o = {};
	if (!next(3)) o.max = 1 + next(16);
	if (!next(6)) o.min = 1 + next(5);
	if (!next(8)) o.digits = false;
	if (!next(8)) o.allow = pick(['_', '_&', '★-', '😀']);
	if (!next(10)) o.scripts = pick([['Latin'], ['Latin', 'Cyrillic', 'Arabic'], ['Han', 'Hiragana', 'Katakana'], ['Thai', 'Devanagari', 'Hangul', 'Hebrew']]);
	return o;
}

const [count = 3000, file = at('fixtures/cases.json')] = process.argv.slice(2);
const lines = [];
for (let n = 0; n < count; n++) {
	const input = draw(), o = options();
	const r = checkName(input, o);
	lines.push({ input, options: o, name: r.ok ? r.name : null, reason: r.ok ? null : r.reason, char: r.ok ? null : (r.char ?? null), clean: cleanName(input, o) });
}
// Past ASCII, in `\u` form: some of it would not survive an editor.
const ascii = (s) => s.replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
writeFileSync(file, '[\n' + lines.map((l) => ascii(JSON.stringify(l))).join(',\n') + '\n]\n');
