// Writes the tables of the four packages: which characters a name may hold, taken from the
// Unicode Character Database. Kept in the packages rather than read from
// each language's own tables, so that a name gets the same answer everywhere.
import { writeFileSync } from 'node:fs';

// Its files are among the packages of `js/`.
const UCD = new URL('../js/node_modules/@unicode/unicode-17.0.0', import.meta.url).href;
const load = async (path) => new Set((await import(`${UCD}/${path}/code-points.mjs`)).default);


// Scripts people write in today: the "Recommended" and "Limited Use" ones of
// UAX #31, and a few in revival. The order is the script's number in the data.
const SCRIPTS = `Latin Cyrillic Greek Han Hiragana Katakana Bopomofo Hangul
Arabic Armenian Bengali Devanagari Ethiopic Georgian Gujarati Gurmukhi Hebrew Kannada Khmer Lao Malayalam
Myanmar Oriya Sinhala Tamil Telugu Thaana Thai Tibetan
Adlam Balinese Bamum Batak Buginese Canadian_Aboriginal Chakma Cham Cherokee Hanifi_Rohingya Javanese Kayah_Li
Lepcha Limbu Lisu Mandaic Meetei_Mayek Miao Mongolian New_Tai_Lue Newa Nko Nyiakeng_Puachue_Hmong Ol_Chiki
Osage Osmanya Saurashtra Sundanese Syloti_Nagri Syriac Tagalog Tai_Le Tai_Tham Tai_Viet Tifinagh Vai Wancho Yi`.split(/\s+/);

const range = (a, b = a) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// Letters by category that nobody has in their name: phonetic notation (it
// makes the "small caps" and "upside down" styles), medieval and other
// historic letters, invisible fillers, conjoining jamo left alone.
const OUT = new Set([
	...range(0x1aa), ...range(0x1ba, 0x1bb), ...range(0x1be, 0x1bf), ...range(0x1f7), ...range(0x21c, 0x21d),
	...range(0x250, 0x2af), ...range(0x1d00, 0x1dbf), ...range(0x1efa, 0x1eff), ...range(0x2c71, 0x2c7f),
	...range(0xa720, 0xa78a), ...range(0xa78d, 0xa7a9), ...range(0xa7ad), ...range(0xa7af, 0xa7ff), ...range(0xab30, 0xab6f), ...range(0x10780, 0x107ba), ...range(0x1df00, 0x1dfff),
	...range(0x2183, 0x2188), ...range(0x2c6f), ...range(0x2c70),
	...range(0x370, 0x377), ...range(0x37b, 0x37f), ...range(0x3cf, 0x3ff),
	...range(0x460, 0x489), ...range(0x1c80, 0x1c8f), ...range(0xa640, 0xa69f),
	...range(0x1100, 0x11ff), ...range(0xa960, 0xa97f), ...range(0xd7b0, 0xd7ff),
	...range(0x17a3, 0x17a4), ...range(0x17b4, 0x17b5), ...range(0x180b, 0x180f)
]);
// Letters of living spellings among those (Hausa, Ewe, Akan, Azerbaijani…).
const IN = new Set([...'ɓɔɖɗəɛɠɣɨɩɲɵʃʉʊʋʌʒʔʕ'].map((c) => c.codePointAt(0)));
// Written as one character though Unicode would split them: Catalan ŀ, Dutch
// ĳ, Spanish Mª, Armenian և, Thai and Lao vowels.
const WHOLE = new Set([...'ŀĿĳĲªºևำຳໜໝ'].map((c) => c.codePointAt(0)));
// Common to several scripts, but letters: 々 and 〇, ー.
const EXTRA = { Han: [0x3005, 0x3007], Katakana: [0x30fc] };
// Arabic vowel signs and digits, which Unicode counts as shared too.
const ARABIC = [...range(0x64b, 0x655), 0x670, ...range(0x660, 0x669)];

const [letters, modifiers, digits, mn, mc, ignorable] = [new Set(), await load('General_Category/Modifier_Letter'), await load('General_Category/Decimal_Number'), await load('General_Category/Nonspacing_Mark'), await load('General_Category/Spacing_Mark'), await load('Binary_Property/Default_Ignorable_Code_Point')];
for (const k of ['Uppercase', 'Lowercase', 'Titlecase', 'Other']) for (const c of await load(`General_Category/${k}_Letter`)) letters.add(c);

const kinds = { letters: [], digits: [], marks: [] };
const stable = (c) => { const s = String.fromCodePoint(c); return s.normalize('NFKC') === s; };
for (const [n, script] of SCRIPTS.entries()) {
	for (const c of [...(await load(`Script/${script}`)), ...(EXTRA[script] ?? []), ...(script === 'Arabic' ? ARABIC : [])]) {
		if (ignorable.has(c) || (OUT.has(c) && !IN.has(c))) continue;
		const extra = EXTRA[script]?.includes(c);
		if (extra || WHOLE.has(c) || (stable(c) && (letters.has(c) || (modifiers.has(c) && !['Latin', 'Greek', 'Cyrillic'].includes(script))))) kinds.letters.push([c, n]);
		else if (digits.has(c) && stable(c)) kinds.digits.push([c, n]);
		else if ((mn.has(c) || mc.has(c)) && c >= 0x370 && !(script === 'Cyrillic')) kinds.marks.push([c, n]);
	}
}
for (const c of range(0x30, 0x39)) kinds.digits.push([c, -1]);


// Everything else that is not a plain symbol: 1 what nobody sees, 2 signs that
// go on a letter, 3 styled letters. Worked out here because the Unicode of a
// language's own library may be years older.
const known = new Map([...kinds.letters, ...kinds.digits, ...kinds.marks]);
const readable = (c) => kinds.letterSet.has(c) || kinds.digitSet.has(c) || c === 0x3099 || c === 0x309a;
kinds.letterSet = new Set(kinds.letters.map(([c]) => c));
kinds.digitSet = new Set(kinds.digits.map(([c]) => c));
const SMALL_CAPS = [...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ'].map((c) => c.codePointAt(0));
const has = async (...paths) => { const all = new Set(); for (const p of paths) for (const c of await load(p)) all.add(c); return all; };
const GC = 'General_Category/';
const hidden = await has(GC + 'Control', GC + 'Format', GC + 'Surrogate', GC + 'Private_Use', GC + 'Line_Separator', GC + 'Paragraph_Separator', 'Binary_Property/Default_Ignorable_Code_Point');
hidden.add(0x2800);
const signs = await has(GC + 'Nonspacing_Mark', GC + 'Spacing_Mark', GC + 'Enclosing_Mark');
const others = [];
for (let c = 0; c <= 0x10ffff; c++) {
	if (known.has(c)) continue;
	if (hidden.has(c)) others.push([c, 1]);
	else if (signs.has(c)) others.push([c, 2]);
	else if (SMALL_CAPS.includes(c) || (c >= 0x1f150 && c <= 0x1f189 && (c - 0x1f150) % 32 < 26)) others.push([c, 3]);
	else {
		const char = String.fromCodePoint(c);
		const to = [...char.normalize('NFKC')];
		// ﬁ is two letters, but ™ is a symbol.
		if (to.join('') !== char && to.every((x) => readable(x.codePointAt(0))) && (to.length === 1 || letters.has(c) || modifiers.has(c))) others.push([c, 3]);
	}
}

const ranges = (list) => {
	const out = [];
	for (const [c, s] of list.sort((a, b) => a[0] - b[0])) {
		const last = out.at(-1);
		if (last && last[1] === c - 1 && last[2] === s) last[1] = c;
		else out.push([c, c, s]);
	}
	return out;
};
// Script numbers start at 1; 0 is any script (the digits 0 to 9).
const up = (list) => list.map(([c, s]) => [c, s + 1]);
const TABLES = { LETTERS: ranges(up(kinds.letters)), DIGITS: ranges(up(kinds.digits)), MARKS: ranges(up(kinds.marks)), OTHERS: ranges(others) };
const viramas = (await import(`${UCD}/Indic_Syllabic_Category/Virama/code-points.mjs`)).default.filter((v) => kinds.marks.some(([c]) => c === v));

// As `gap.length.number` in base 36, one after the other.
function pack(list) {
	let at = 0;
	return list.map(([a, b, s]) => { const t = [a - at, b - a, s].map((n) => n.toString(36)).join('.'); at = b; return t.replace('.0.', '..'); }).join(' ');
}

const MADE = 'Made by scripts/data.mjs from Unicode 17: do not edit.';
const WHAT = { LETTERS: 'Letters, with their script', DIGITS: 'Digits, with their script (0: any)', MARKS: 'Signs that go on a letter of their script', OTHERS: 'What else is known: 1 unseen, 2 other signs, 3 styled letters' };
const write = (path, text) => writeFileSync(new URL('../' + path, import.meta.url), text);
const hex = (c) => '0x' + c.toString(16);

write('js/src/data.ts', `// ${MADE}
// Ranges: gap since the last one, length, number, in base 36.
export const SCRIPTS =
	'${SCRIPTS.join(' ')}';
${Object.entries(TABLES).map(([k, t]) => `// ${WHAT[k]}.\nexport const ${k} =\n	'${pack(t)}';`).join('\n')}
// Signs that join a consonant to the next, after which a joiner has a role.
export const VIRAMAS = ${JSON.stringify(viramas)};
`);

write('python/nameplease/_data.py', `# ${MADE}
# Ranges: gap since the last one, length, number, in base 36.
# ruff: noqa: E501
SCRIPTS = (
    "${SCRIPTS.join(' ')}"
).split()
${Object.entries(TABLES).map(([k, t]) => `# ${WHAT[k]}.\n${k} = "${pack(t)}"`).join('\n')}
# Signs that join a consonant to the next, after which a joiner has a role.
VIRAMAS = frozenset({${viramas.map(hex).join(', ')}})
`);

const camel = (s) => s.replace(/_/g, '');
const rows = (t, open, close) => t.map(([a, b, s]) => `${open}${hex(a)}, ${hex(b)}, ${s}${close}`).reduce((lines, x) => { if (lines.at(-1).length + x.length > 96) lines.push(''); lines[lines.length - 1] += (lines.at(-1) ? ' ' : '') + x + ','; return lines; }, ['']);

write('rust/src/data.rs', `// ${MADE}

/// A script people write in today, by its Unicode name.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[non_exhaustive]
#[repr(u8)]
#[allow(missing_docs)]
pub enum Script {
${SCRIPTS.map((s, i) => `    ${camel(s)} = ${i + 1},`).join('\n')}
}

/// First and last character, number.
pub(crate) type Range = (u32, u32, u8);

${Object.entries(TABLES).map(([k, t]) => `/// ${WHAT[k]}.\n#[rustfmt::skip]\npub(crate) static ${k}: [Range; ${t.length}] = [\n${rows(t, '(', ')').map((l) => '    ' + l).join('\n')}\n];`).join('\n\n')}

/// Signs that join a consonant to the next, after which a joiner has a role.
#[rustfmt::skip]
pub(crate) static VIRAMAS: [u32; ${viramas.length}] = [${viramas.map(hex).join(', ')}];
`);

write('go/data.go', `// Code generated by scripts/data.mjs from Unicode 17. DO NOT EDIT.

package nameplease

// A Script is a script people write in today, by its Unicode name.
type Script uint8

// The scripts that Options.Scripts can name.
const (
${SCRIPTS.map((s, i) => `	${camel(s)}${i ? '' : ' Script = iota + 1'}`).join('\n')}
)

// First and last character, number.
type span struct {
	from, to rune
	number   uint8
}

${Object.entries(TABLES).map(([k, t]) => `// ${WHAT[k]}.\nvar ${k.toLowerCase()} = [...]span{\n${rows(t, '{', '}').map((l) => '	' + l).join('\n')}\n}`).join('\n\n')}

// Signs that join a consonant to the next, after which a joiner has a role.
var viramas = map[rune]bool{${viramas.map((v) => hex(v) + ': true').join(', ')}}
`);
console.log(Object.entries(TABLES).map(([k, t]) => `${k} ${t.length} ranges, ${pack(t).length} bytes`).join('; '));
