#![doc = include_str!("../README.md")]
#![forbid(unsafe_code)]
#![warn(missing_docs)]

mod data;

pub use data::Script;
use data::{Range, DIGITS, LETTERS, MARKS, OTHERS, VIRAMAS};
use std::fmt;
use unicode_normalization::UnicodeNormalization;

/// Why a name was refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum Reason {
    /// Nothing in it, or fewer characters than `min`.
    TooShort,
    /// More characters than `max`.
    TooLong,
    /// Only digits and punctuation.
    NoLetter,
    /// A letter in disguise: 𝓗, ｈ, ⓗ, ʜ.
    StyledLetter,
    /// A character nobody sees: zero-width, direction control, filler, control.
    Invisible,
    /// An emoji, a symbol, or punctuation names do not have.
    Symbol,
    /// Punctuation names do have, where it does not belong: `--Bob`.
    Punctuation,
    /// Stacked accents ("zalgo"), or an accent on something else than a letter.
    Marks,
    /// Letters of several alphabets in one word: `Pаypal` with a Russian `а`.
    MixedScripts,
    /// A script left out of [`Options::scripts`].
    Script,
    /// A digit, with `digits: false`.
    Digit,
}

impl Reason {
    /// The same code as in the other languages' packages, e.g. `styled_letter`.
    pub fn as_str(self) -> &'static str {
        match self {
            Reason::TooShort => "too_short",
            Reason::TooLong => "too_long",
            Reason::NoLetter => "no_letter",
            Reason::StyledLetter => "styled_letter",
            Reason::Invisible => "invisible",
            Reason::Symbol => "symbol",
            Reason::Punctuation => "punctuation",
            Reason::Marks => "marks",
            Reason::MixedScripts => "mixed_scripts",
            Reason::Script => "script",
            Reason::Digit => "digit",
        }
    }
}

/// What to accept. Start from `Options::default()`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Options<'a> {
    /// Fewest characters. Default: 1.
    pub min: usize,
    /// Most characters (`char`s, as databases count them). Default: 50.
    pub max: usize,
    /// Whether digits are fine, as in `Louis 14`. Default: true.
    pub digits: bool,
    /// Other characters to let in, e.g. `"_&"`. Default: none.
    pub allow: &'a str,
    /// The scripts to take. Default: every living one.
    pub scripts: Option<&'a [Script]>,
}

impl Default for Options<'_> {
    fn default() -> Self {
        Options {
            min: 1,
            max: 50,
            digits: true,
            allow: "",
            scripts: None,
        }
    }
}

/// A name that was refused.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct Refusal {
    /// Why.
    pub reason: Reason,
    /// The character at fault, when there is one.
    pub char: Option<char>,
    /// What [`clean_name`] makes of the name, to offer instead.
    pub suggestion: Option<String>,
}

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "name refused: {}", self.reason.as_str())?;
        match self.char {
            Some(c) => write!(f, " ({c:?})"),
            None => Ok(()),
        }
    }
}

impl std::error::Error for Refusal {}

// ---------------------------------------------------------------- characters

/// The number of a character (a script, or a kind in `OTHERS`).
fn find(table: &[Range], c: char) -> Option<u8> {
    let c = c as u32;
    let i = table.partition_point(|&(_, to, _)| to < c);
    table
        .get(i)
        .filter(|&&(from, ..)| from <= c)
        .map(|&(.., n)| n)
}

const LATIN: u8 = Script::Latin as u8;
const CYRILLIC: u8 = Script::Cyrillic as u8;
const GREEK: u8 = Script::Greek as u8;
const HAN: u8 = Script::Han as u8;
const HIRAGANA: u8 = Script::Hiragana as u8;
const KATAKANA: u8 = Script::Katakana as u8;
const BOPOMOFO: u8 = Script::Bopomofo as u8;
const HANGUL: u8 = Script::Hangul as u8;
const ARABIC: u8 = Script::Arabic as u8;

// The numbers in `OTHERS`.
const HIDDEN: u8 = 1;
const SIGN: u8 = 2;
const STYLED: u8 = 3;

const ZWNJ: char = '\u{200C}';
const ZWJ: char = '\u{200D}';

/// Accents shared by alphabets. The ones left out strike letters through
/// (U+0336) or box them, or only serve phonetics.
fn is_accent(c: char) -> bool {
    matches!(c, '\u{300}'..='\u{30C}' | '\u{30F}' | '\u{311}' | '\u{31B}' | '\u{323}'..='\u{328}'
        | '\u{32D}' | '\u{32E}' | '\u{330}' | '\u{331}' | '\u{358}')
}

fn is_voiced(c: char) -> bool {
    matches!(c, '\u{3099}' | '\u{309A}')
}

fn is_apostrophe(c: char) -> bool {
    matches!(
        c,
        '\'' | '’' | '\u{2BB}' | '\u{2BC}' | '\u{55A}' | '\u{5F3}' | '\u{F0B}'
    )
}

fn is_joint(c: char) -> bool {
    matches!(c, '-' | '·' | '・' | '\u{5BE}' | '\u{5F4}')
}

/// Whether a character belongs to the letter before it.
fn is_sign(c: char) -> bool {
    c == ZWNJ || c == ZWJ || find(&MARKS, c).is_some() || find(&OTHERS, c) == Some(SIGN)
}

const SMALL_CAPS: &str = "ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ";
const SMALL: &str = "abcdefghijklmnoprstuvwyz";

/// The twin of a character of `from` in `to`, else the character itself.
fn swap(c: char, from: &str, to: &str) -> char {
    from.chars()
        .position(|x| x == c)
        .and_then(|i| to.chars().nth(i))
        .unwrap_or(c)
}

/// Adds the plain letter behind a styled one, else the character itself.
fn push_plain(out: &mut String, c: char) {
    if find(&OTHERS, c) != Some(STYLED) {
        out.push(c);
        return;
    }
    let small = swap(c, SMALL_CAPS, SMALL);
    if small != c {
        out.push(small);
    } else if ('\u{1F150}'..='\u{1F189}').contains(&c) {
        // 🅐 and 🅰, which Unicode does not tie to their letter.
        out.push((b'A' + ((c as u32 - 0x1F150) % 32) as u8) as char);
    } else if ('\u{1CCD6}'..='\u{1CCEF}').contains(&c) {
        // 𜳖 and 𜳰, newer than the Unicode of some libraries.
        out.push((b'A' + (c as u32 - 0x1CCD6) as u8) as char);
    } else if ('\u{1CCF0}'..='\u{1CCF9}').contains(&c) {
        out.push((b'0' + (c as u32 - 0x1CCF0) as u8) as char);
    } else {
        out.extend(std::iter::once(c).nfkc());
    }
}

// Letters drawn the same in two alphabets, to mend `Pаypal` (Russian `а`) or
// `Aнна` (Latin `A`). Greek ε stands for ɛ on many keyboards in Ghana.
const CYRILLIC_TWINS: (&str, &str) = ("аеорсухіјѕһӏАВЕКМНОРСТУХІЈЅ", "aeopcyxijshlABEKMHOPCTYXIJS");
const GREEK_TWINS: (&str, &str) = ("οεΑΒΕΖΗΙΚΜΝΟΡΤΥΧ", "oɛABEZHIKMNOPTYX");

/// A word of two alphabets put in one, when its odd letters have a twin there.
fn mend(word: &[char], options: &Options) -> Vec<char> {
    let (cyrillic, latin) = CYRILLIC_TWINS;
    let (greek, latin_too) = GREEK_TWINS;
    let tries: [&dyn Fn(char) -> char; 3] = [
        &|c| swap(swap(c, cyrillic, latin), greek, latin_too),
        &|c| swap(c, latin, cyrillic),
        &|c| swap(c, latin_too, greek),
    ];
    tries
        .iter()
        .map(|to| word.iter().map(|&c| to(c)).collect::<Vec<_>>())
        .find(|w| fault(w, options).map(|f| f.reason) != Some(Reason::MixedScripts))
        .unwrap_or_default()
}

// --------------------------------------------------------------------- rules

/// What typing alone changes: spaces, composed accents, quotes and dashes of
/// the same sense.
fn tidy(raw: impl Iterator<Item = char>) -> Vec<char> {
    let is_hebrew = |c: &char| ('א'..='ת').contains(c);
    let chars: Vec<char> = raw
        .nfc()
        .map(|c| match c {
            '\t'..='\r' | '\u{A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}' => ' ',
            '\u{202F}' | '\u{205F}' | '\u{3000}' => ' ',
            '`' | '´' | '‘' | '‛' | '′' => '’',
            '‐' | '‑' | '‒' | '–' | '−' => '-',
            '‧' => '·',
            c => c,
        })
        .collect();
    let mut out: Vec<char> = Vec::with_capacity(chars.len());
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        i += 1;
        match c {
            // Hebrew abbreviations, typed with what the keyboard has.
            '\u{5F3}' if chars.get(i) == Some(&'\u{5F3}') => {
                out.push('\u{5F4}');
                i += 1;
            }
            '"' if out.last().is_some_and(is_hebrew) && chars.get(i).is_some_and(is_hebrew) => {
                out.push('\u{5F4}')
            }
            // Older Kurdish and Persian keyboards leave one after a word,
            // where it does nothing.
            ZWNJ => {
                let end = i + chars[i..].iter().take_while(|&&c| c == ZWNJ).count();
                let inside = !matches!(out.last(), None | Some(' '))
                    && !matches!(chars.get(end), None | Some(' '));
                if inside {
                    out.extend(&chars[i - 1..end]);
                }
                i = end;
            }
            ' ' if matches!(out.last(), None | Some(' ')) => {}
            c => out.push(c),
        }
    }
    if out.last() == Some(&' ') {
        out.pop();
    }
    out
}

struct Fault {
    reason: Reason,
    at: usize,
    /// Where the fault ends.
    end: usize,
    /// Whether one character is at fault, rather than a word.
    single: bool,
}

/// Whether several scripts are written together: Japanese, Chinese, Korean,
/// each with Latin. `scripts` has one bit per script.
fn mixed(scripts: u128) -> bool {
    const fn set(scripts: &[u8]) -> u128 {
        let (mut bits, mut i) = (0, 0);
        while i < scripts.len() {
            bits |= 1 << scripts[i];
            i += 1;
        }
        bits
    }
    const TOGETHER: [u128; 3] = [
        set(&[LATIN, HAN, HIRAGANA, KATAKANA]),
        set(&[LATIN, HAN, BOPOMOFO]),
        set(&[LATIN, HAN, HANGUL]),
    ];
    scripts.count_ones() > 1 && !TOGETHER.iter().any(|t| scripts & !t == 0)
}

/// The first thing wrong in a tidied name, whatever its length.
fn fault(chars: &[char], options: &Options) -> Option<Fault> {
    let refused = |script: u8| {
        options
            .scripts
            .is_some_and(|all| !all.iter().any(|&s| s as u8 == script))
    };
    let letter_at = |i: usize| chars.get(i).is_some_and(|&c| find(&LETTERS, c).is_some());
    let digit_at = |i: usize| chars.get(i).is_some_and(|&c| find(&DIGITS, c).is_some());
    let whole = |reason, at, end| {
        Some(Fault {
            reason,
            at,
            end,
            single: false,
        })
    };

    // Script of the letter that marks would go on; none after anything else.
    let mut base: Option<u8> = None;
    let mut stacked = 0;
    let mut word = 0;
    let mut scripts = 0u128;
    let mut has_letter = false;

    for (i, &c) in chars.iter().enumerate() {
        let before = i.checked_sub(1).map(|b| chars[b]);
        let no = |reason| {
            Some(Fault {
                reason,
                at: i,
                end: i + 1,
                single: true,
            })
        };

        if c == ' ' || c == '-' {
            if mixed(scripts) {
                return whole(Reason::MixedScripts, word, i);
            }
            word = i + 1;
            scripts = 0;
        }
        if c == ' ' || options.allow.contains(c) {
            base = None;
            continue;
        }

        if let Some(script) = find(&LETTERS, c) {
            if refused(script) {
                return no(Reason::Script);
            }
            has_letter = true;
            scripts |= 1 << script;
            base = Some(script);
            stacked = 0;
            continue;
        }

        if let Some(script) = find(&DIGITS, c) {
            if !options.digits {
                return no(Reason::Digit);
            }
            if script > 0 {
                if refused(script) {
                    return no(Reason::Script);
                }
                scripts |= 1 << script;
            }
            base = None;
            continue;
        }

        // Vietnamese and Yoruba stack two accents, Burmese and Tibetan up to
        // five signs.
        let sign = if is_accent(c) {
            Some((matches!(base, Some(LATIN | CYRILLIC | GREEK)), 2))
        } else if is_voiced(c) {
            Some((matches!(base, Some(HIRAGANA | KATAKANA)), 1))
        } else {
            find(&MARKS, c).map(|script| (base == Some(script), 5))
        };
        if let Some((fits, most)) = sign {
            stacked += 1;
            if !fits || before == Some(c) || stacked > most {
                return no(Reason::Marks);
            }
            continue;
        }

        // Joiners have a role in Persian and in Indic scripts, and only there.
        if c == ZWNJ && base == Some(ARABIC) && letter_at(i + 1) {
            continue;
        }
        if before.is_some_and(|b| VIRAMAS.contains(&(b as u32)))
            && (c == ZWJ || (c == ZWNJ && letter_at(i + 1)))
        {
            continue;
        }

        let after_word = base.is_some() || (i > 0 && digit_at(i - 1));
        let before_word = letter_at(i + 1) || digit_at(i + 1);
        base = None;
        let fine = if is_apostrophe(c) {
            // O'Neil, 't Hooft, Rabiʻ.
            (after_word || before_word) && !before.is_some_and(is_apostrophe)
        } else if is_joint(c) {
            // Jean-Luc, J.-P., Gal·la, マイケル・ジャクソン.
            (after_word || before == Some('.')) && before_word
        } else if c == '.' || c == ',' {
            // J. R., King, Jr.
            after_word || (c == ',' && before == Some('.'))
        } else {
            return no(match find(&OTHERS, c) {
                Some(HIDDEN) => Reason::Invisible,
                Some(STYLED) => Reason::StyledLetter,
                Some(SIGN) => Reason::Marks,
                _ => Reason::Symbol,
            });
        };
        if !fine {
            return no(Reason::Punctuation);
        }
    }
    if mixed(scripts) {
        return whole(Reason::MixedScripts, word, chars.len());
    }
    if !has_letter && !chars.is_empty() {
        return whole(Reason::NoLetter, 0, chars.len());
    }
    None
}

// ----------------------------------------------------------------------- API

/// Longest input looked at: a name is never that long, an attack may be.
const LONGEST: usize = 1000;

/// Checks a name somebody typed. When it is fine, store the name returned
/// rather than the input: it is trimmed and its accents are composed.
///
/// ```
/// use nameplease::{check_name, Options, Reason};
///
/// assert_eq!(check_name("  José Núñez ", &Options::default()).unwrap(), "José Núñez");
///
/// let refusal = check_name("𝓗𝓮𝓵𝓵𝓸", &Options::default()).unwrap_err();
/// assert_eq!(refusal.reason, Reason::StyledLetter);
/// assert_eq!(refusal.suggestion.as_deref(), Some("Hello"));
/// ```
pub fn check_name(input: &str, options: &Options) -> Result<String, Refusal> {
    check(input, options).map_err(|(reason, char)| Refusal {
        reason,
        char,
        suggestion: clean_name(input, options),
    })
}

/// Whether a name is fine as it is.
pub fn is_valid_name(input: &str, options: &Options) -> bool {
    check(input, options).is_ok()
}

fn check(input: &str, options: &Options) -> Result<String, (Reason, Option<char>)> {
    if input.chars().nth(LONGEST.max(options.max)).is_some() {
        return Err((Reason::TooLong, None));
    }
    let chars = tidy(input.chars());
    if let Some(f) = fault(&chars, options) {
        return Err((f.reason, f.single.then(|| chars[f.at])));
    }
    if chars.len() < options.min.max(1) {
        return Err((Reason::TooShort, None));
    }
    if chars.len() > options.max {
        return Err((Reason::TooLong, None));
    }
    Ok(chars.into_iter().collect())
}

/// Makes a valid name out of one that comes from elsewhere (a Google or
/// Discord profile, an import): styled letters become plain ones, what a name
/// does not have is dropped, and what is too long is cut between two words.
///
/// `None` when nothing usable is left. The result always passes
/// [`check_name`] with the same options.
///
/// ```
/// use nameplease::{clean_name, Options};
///
/// let name = clean_name("✨ Camille 😀 Dupont", &Options::default());
/// assert_eq!(name.as_deref(), Some("Camille Dupont"));
/// ```
pub fn clean_name(input: &str, options: &Options) -> Option<String> {
    let min = options.min.max(1);
    let mut plain = String::with_capacity(input.len().min(4 * LONGEST));
    for c in input.chars().take(LONGEST.max(options.max)).nfc() {
        if options.allow.contains(c) {
            plain.push(c);
        } else {
            push_plain(&mut plain, c);
        }
    }
    let mut chars = tidy(plain.chars());
    loop {
        if let Some(f) = fault(&chars, options) {
            let instead = match f.reason {
                Reason::MixedScripts => mend(&chars[f.at..f.end], options),
                // Letters on both sides of an emoji are two words; a hidden
                // character splits nothing.
                Reason::Symbol => vec![' '],
                _ => Vec::new(),
            };
            chars.splice(f.at..f.end, instead);
        } else if chars.len() > options.max {
            let mut end = options.max;
            // Never between a letter and its accents.
            while end > 0 && is_sign(chars[end]) {
                end -= 1;
            }
            let space = chars[..=end].iter().rposition(|&c| c == ' ');
            chars.truncate(space.filter(|&s| s >= min).unwrap_or(end));
        } else {
            return (chars.len() >= min).then(|| chars.into_iter().collect());
        }
        chars = tidy(chars.into_iter());
    }
}
