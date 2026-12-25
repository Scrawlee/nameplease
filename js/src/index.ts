import { DIGITS, LETTERS, MARKS, OTHERS, SCRIPTS, VIRAMAS } from './data.ts';

/** Why a name was refused. */
export type Reason =
	/** Nothing in it, or fewer characters than `min`. */
	| 'too_short'
	/** More characters than `max`. */
	| 'too_long'
	/** Only digits and punctuation. */
	| 'no_letter'
	/** A letter in disguise: 𝓗, ｈ, ⓗ, ʜ. */
	| 'styled_letter'
	/** A character nobody sees: zero-width, direction control, filler, control. */
	| 'invisible'
	/** An emoji, a symbol, or punctuation names do not have. */
	| 'symbol'
	/** Punctuation names do have, where it does not belong: `--Bob`. */
	| 'punctuation'
	/** Stacked accents ("zalgo"), or an accent on something else than a letter. */
	| 'marks'
	/** Letters of several alphabets in one word: `Pаypal` with a Russian `а`. */
	| 'mixed_scripts'
	/** A script left out of `scripts`. */
	| 'script'
	/** A digit, with `digits: false`. */
	| 'digit';

export interface Options {
	/** Fewest characters. Default: 1. */
	min?: number;
	/** Most characters (Unicode code points, as databases count them). Default: 50. */
	max?: number;
	/** Whether digits are fine, as in `Louis 14`. Default: true. */
	digits?: boolean;
	/** Other characters to let in, e.g. `'_&'`. */
	allow?: string;
	/** Unicode names of the scripts to take, e.g. `['Latin', 'Greek']`. Default: every living one. */
	scripts?: readonly string[];
}

export type Result =
	| {
			ok: true;
			/** The name to store: trimmed, single spaces, composed accents. */
			name: string;
	  }
	| {
			ok: false;
			reason: Reason;
			/** The character at fault, when there is one. */
			char?: string;
			/** What `cleanName` makes of it, to offer instead. */
			suggestion: string | null;
	  };

// ---------------------------------------------------------------- characters

type Table = { from: number[]; to: number[]; script: number[] };

function unpack(packed: string): Table {
	const table: Table = { from: [], to: [], script: [] };
	let at = 0;
	for (const range of packed.split(' ')) {
		const [gap, length, script] = range.split('.').map((n) => parseInt(n || '0', 36)) as [number, number, number];
		table.from.push((at += gap));
		table.to.push((at += length));
		table.script.push(script);
	}
	return table;
}

/** The script of a character (0: any), or -1 when the table lacks it. */
function find({ from, to, script }: Table, code: number): number {
	let low = 0;
	let high = from.length - 1;
	while (low <= high) {
		const mid = (low + high) >> 1;
		if (code < from[mid]!) high = mid - 1;
		else if (code > to[mid]!) low = mid + 1;
		else return script[mid]!;
	}
	return -1;
}

const letters = unpack(LETTERS);
const digits = unpack(DIGITS);
const marks = unpack(MARKS);
const others = unpack(OTHERS);
const viramas = new Set(VIRAMAS);
const names = SCRIPTS.split(' ');
const number = (script: string) => names.indexOf(script) + 1;
const [LATIN, CYRILLIC, GREEK, HAN, HIRAGANA, KATAKANA, BOPOMOFO, HANGUL] = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const ARABIC = number('Arabic');

const code = (char: string) => char.codePointAt(0)!;

// Accents shared by alphabets. The ones left out strike letters through
// (U+0336) or box them, or only serve phonetics.
const ACCENT = /[\u0300-\u030C\u030F\u0311\u031B\u0323-\u0328\u032D\u032E\u0330\u0331\u0358]/;
const VOICED = /[\u3099\u309A]/;
const APOSTROPHE = /['’ʻʼ՚׳་]/;
const JOINT = /[-·・־״]/;
const ZWNJ = '\u200C';
const ZWJ = '\u200D';
/** The numbers in `others`. */
const [HIDDEN, SIGN, STYLED] = [1, 2, 3] as const;

const SMALL_CAPS = 'ᴀaʙbᴄcᴅdᴇeꜰfɢgʜhɪiᴊjᴋkʟlᴍmɴnᴏoᴘpʀrꜱsᴛtᴜuᴠvᴡwʏyᴢz';

/** Whether a character belongs to the letter before it. */
const isSign = (char: string) =>
	char === ZWNJ || char === ZWJ || find(marks, code(char)) >= 0 || find(others, code(char)) === SIGN;

/** The plain letter behind a styled one, else the character itself. */
function plain(char: string): string {
	const c = code(char);
	if (find(others, c) !== STYLED) return char;
	const at = SMALL_CAPS.indexOf(char);
	if (at >= 0) return SMALL_CAPS[at + 1]!;
	// 🅐 and 🅰, which Unicode does not tie to their letter.
	if (c >= 0x1f150 && c <= 0x1f189) return String.fromCharCode(65 + ((c - 0x1f150) % 32));
	// 𜳖 and 𜳰, newer than the Unicode of some runtimes.
	if (c >= 0x1ccd6 && c <= 0x1ccef) return String.fromCharCode(65 + c - 0x1ccd6);
	if (c >= 0x1ccf0 && c <= 0x1ccf9) return String.fromCharCode(48 + c - 0x1ccf0);
	return char.normalize('NFKC');
}

// Letters drawn the same in two alphabets, to mend `Pаypal` (Russian `а`) or
// `Aнна` (Latin `A`). Greek ε stands for ɛ on many keyboards in Ghana.
const TWINS = { cyrillic: 'аеорсухіјѕһӏАВЕКМНОРСТУХІЈЅ', latin: 'aeopcyxijshlABEKMHOPCTYXIJS' };
const GREEK_TWINS = { greek: 'οεΑΒΕΖΗΙΚΜΝΟΡΤΥΧ', latin: 'oɛABEZHIKMNOPTYX' };

const swap = (word: string[], from: string, to: string) => word.map((c) => to[from.indexOf(c)] ?? c);

/** A word of two alphabets put in one, when its odd letters have a twin there. */
function mend(word: string[], options: Options): string[] {
	const tries = [
		swap(swap(word, TWINS.cyrillic, TWINS.latin), GREEK_TWINS.greek, GREEK_TWINS.latin),
		swap(word, TWINS.latin, TWINS.cyrillic),
		swap(word, GREEK_TWINS.latin, GREEK_TWINS.greek)
	];
	return tries.find((w) => fault(w, options)?.reason !== 'mixed_scripts') ?? [];
}

// --------------------------------------------------------------------- rules

/** What typing alone changes: spaces, composed accents, quotes and dashes of the same sense. */
const tidy = (raw: string) =>
	raw
		.normalize('NFC')
		.replace(/[\t-\r\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ')
		.replace(/[`´‘‛′]/g, '’')
		.replace(/[‐‑‒–−]/g, '-')
		.replace(/‧/g, '·')
		// Hebrew abbreviations, typed with what the keyboard has.
		.replace(/׳׳/g, '״')
		.replace(/([א-ת])"(?=[א-ת])/g, '$1״')
		// Older Kurdish and Persian keyboards leave one after a word, where it does nothing.
		.replace(/(^| )\u200C+/g, '$1')
		.replace(/\u200C+(?= |$)/g, '')
		.replace(/ {2,}/g, ' ')
		.replace(/^ | $/g, '');

/** Scripts that are written together: Japanese, Chinese, Korean, each with Latin. */
const TOGETHER = [
	[LATIN, HAN, HIRAGANA, KATAKANA],
	[LATIN, HAN, BOPOMOFO],
	[LATIN, HAN, HANGUL]
];

type Fault = { reason: Reason; at: number; /** Where the fault ends, for a whole word. */ end?: number };

/** The first thing wrong in a tidied name, whatever its length. */
function fault(chars: string[], options: Options): Fault | null {
	const allowed =
		options.scripts &&
		new Set(
			options.scripts.map((script) => {
				const n = number(script);
				if (!n) throw new TypeError(`nameplease: unknown script "${script}"`);
				return n;
			})
		);
	const letterAt = (i: number) => i < chars.length && find(letters, code(chars[i]!)) >= 0;
	const wordish = (i: number) => letterAt(i) || (i < chars.length && find(digits, code(chars[i]!)) >= 0);

	let base = -1; // Script of the letter that marks would go on; -1 after anything else.
	let stacked = 0;
	let word = 0;
	let scripts = new Set<number>();
	let hasLetter = false;

	const mixed = () => scripts.size > 1 && !TOGETHER.some((set) => [...scripts].every((s) => (set as number[]).includes(s)));

	for (let i = 0; i < chars.length; i++) {
		const char = chars[i]!;
		const before = chars[i - 1];
		const c = code(char);
		const no = (reason: Reason): Fault => ({ reason, at: i });

		if (char === ' ' || char === '-') {
			if (mixed()) return { reason: 'mixed_scripts', at: word, end: i };
			word = i + 1;
			scripts = new Set();
		}
		if (char === ' ' || options.allow?.includes(char)) {
			base = -1;
			continue;
		}

		const letter = find(letters, c);
		if (letter >= 0) {
			if (allowed && !allowed.has(letter)) return no('script');
			hasLetter = true;
			scripts.add((base = letter));
			stacked = 0;
			continue;
		}

		const digit = find(digits, c);
		if (digit >= 0) {
			if (options.digits === false) return no('digit');
			if (digit) {
				if (allowed && !allowed.has(digit)) return no('script');
				scripts.add(digit);
			}
			base = -1;
			continue;
		}

		const mark = find(marks, c);
		const accent = ACCENT.test(char);
		const voiced = VOICED.test(char);
		if (mark >= 0 || accent || voiced) {
			const fits = accent
				? base === LATIN || base === CYRILLIC || base === GREEK
				: voiced
					? base === HIRAGANA || base === KATAKANA
					: base === mark;
			// Vietnamese and Yoruba stack two accents, Burmese and Tibetan up to five signs.
			if (!fits || char === before || ++stacked > (accent ? 2 : voiced ? 1 : 5)) return no('marks');
			continue;
		}

		// Joiners have a role in Persian and in Indic scripts, and only there.
		if (char === ZWNJ && base === ARABIC && letterAt(i + 1)) continue;
		if (before && viramas.has(code(before)) && (char === ZWJ || (char === ZWNJ && letterAt(i + 1)))) continue;

		const afterWord = base >= 0 || (i > 0 && find(digits, code(before!)) >= 0);
		base = -1;
		if (APOSTROPHE.test(char)) {
			// O'Neil, 't Hooft, Rabiʻ.
			if ((afterWord || wordish(i + 1)) && !(before && APOSTROPHE.test(before))) continue;
			return no('punctuation');
		}
		if (JOINT.test(char)) {
			// Jean-Luc, J.-P., Gal·la, マイケル・ジャクソン.
			if ((afterWord || before === '.') && wordish(i + 1)) continue;
			return no('punctuation');
		}
		if (char === '.' || char === ',') {
			// J. R., King, Jr.
			if (afterWord || (char === ',' && before === '.')) continue;
			return no('punctuation');
		}
		const other = find(others, c);
		return no(other === HIDDEN ? 'invisible' : other === STYLED ? 'styled_letter' : other === SIGN ? 'marks' : 'symbol');
	}
	if (mixed()) return { reason: 'mixed_scripts', at: word, end: chars.length };
	return hasLetter || !chars.length ? null : { reason: 'no_letter', at: 0, end: chars.length };
}

// ----------------------------------------------------------------------- API

/** Longest input looked at: a name is never that long, an attack may be. */
const LONGEST = 1000;

/**
 * Checks a name somebody typed. When it is fine, store `name` rather than
 * the input: it is trimmed and its accents are composed.
 */
export function checkName(input: string, options: Options = {}): Result {
	const { min = 1, max = 50 } = options;
	const no = (reason: Reason, char?: string): Result => ({
		ok: false,
		reason,
		...(char === undefined ? {} : { char }),
		suggestion: cleanName(input, options)
	});
	const longest = Math.max(LONGEST, max);
	if (input.length > longest && (input.length > longest * 2 || [...input].length > longest)) return no('too_long');
	const name = tidy(input);
	const chars = [...name];
	const wrong = fault(chars, options);
	if (wrong) return wrong.end === undefined ? no(wrong.reason, chars[wrong.at]) : no(wrong.reason);
	if (chars.length < Math.max(min, 1)) return no('too_short');
	if (chars.length > max) return no('too_long');
	return { ok: true, name };
}

/** Whether a name is fine as it is. */
export function isValidName(input: string, options: Options = {}): boolean {
	return checkName(input, options).ok;
}

/**
 * Makes a valid name out of one that comes from elsewhere (a Google or
 * Discord profile, an import): styled letters become plain ones, what a name
 * does not have is dropped, and what is too long is cut between two words.
 * Null when nothing usable is left. The result always passes `checkName`.
 */
export function cleanName(input: string, options: Options = {}): string | null {
	const { min = 1, max = 50 } = options;
	const longest = Math.max(LONGEST, max);
	let name = tidy(
		[...[...input.slice(0, longest * 2)].slice(0, longest).join('').normalize('NFC')]
			.map((char) => (options.allow?.includes(char) ? char : plain(char)))
			.join('')
	);
	for (;;) {
		const chars = [...name];
		const wrong = fault(chars, options);
		if (wrong) {
			const end = wrong.end ?? wrong.at + 1;
			const instead =
				wrong.reason === 'mixed_scripts'
					? mend(chars.slice(wrong.at, end), options)
					: // Letters on both sides of an emoji are two words; a hidden character splits nothing.
						wrong.reason === 'symbol'
						? [' ']
						: [];
			chars.splice(wrong.at, end - wrong.at, ...instead);
			name = tidy(chars.join(''));
		} else if (chars.length > max) {
			let end = max;
			// Never between a letter and its accents.
			while (end > 0 && isSign(chars[end]!)) end--;
			const space = chars.lastIndexOf(' ', end);
			name = tidy(chars.slice(0, space >= Math.max(min, 1) ? space : end).join(''));
		} else {
			return chars.length >= Math.max(min, 1) ? name : null;
		}
	}
}
