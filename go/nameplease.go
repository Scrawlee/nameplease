// Package nameplease checks and cleans the names people show: real letters of
// every living script are in, styled fonts, stacked accents, emoji and
// invisible characters are out.
package nameplease

import (
	"fmt"
	"slices"
	"sort"
	"strings"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

// A Reason says why a name was refused.
type Reason string

// The reasons of a Refusal.
const (
	TooShort     Reason = "too_short"     // Nothing in it, or fewer characters than Min.
	TooLong      Reason = "too_long"      // More characters than Max.
	NoLetter     Reason = "no_letter"     // Only digits and punctuation.
	StyledLetter Reason = "styled_letter" // A letter in disguise: 𝓗, ｈ, ⓗ, ʜ.
	Invisible    Reason = "invisible"     // Zero-width, direction control, filler, control.
	Symbol       Reason = "symbol"        // An emoji, a symbol, or punctuation names do not have.
	Punctuation  Reason = "punctuation"   // Punctuation names do have, where it does not belong: --Bob.
	Marks        Reason = "marks"         // Stacked accents ("zalgo"), or an accent on something else than a letter.
	MixedScripts Reason = "mixed_scripts" // Letters of several alphabets in one word: Pаypal with a Russian а.
	WrongScript  Reason = "script"        // A script left out of Options.Scripts.
	Digit        Reason = "digit"         // A digit, with NoDigits.
)

// Options say what to accept. The zero value, or nil, takes the defaults.
type Options struct {
	// Min is the fewest characters. Default: 1.
	Min int
	// Max is the most characters (runes, as databases count them). Default: 50.
	Max int
	// NoDigits refuses digits, as in "Louis 14".
	NoDigits bool
	// Allow lists other characters to let in, e.g. "_&".
	Allow string
	// Scripts are the ones to take. Default: every living one.
	Scripts []Script
}

func (o *Options) orDefault() Options {
	var out Options
	if o != nil {
		out = *o
	}
	if out.Min < 1 {
		out.Min = 1
	}
	if out.Max < 1 {
		out.Max = 50
	}
	return out
}

// A Refusal is the error of Check for a name that is not fine.
type Refusal struct {
	Reason Reason
	// Char is the character at fault, or 0 when there is not one.
	Char rune
	// Suggestion is what Clean makes of the name, to offer instead. It is
	// empty when nothing usable is left.
	Suggestion string
}

func (r *Refusal) Error() string {
	if r.Char == 0 {
		return "name refused: " + string(r.Reason)
	}
	return fmt.Sprintf("name refused: %s (%q)", r.Reason, r.Char)
}

// ---------------------------------------------------------------- characters

// find gives the number of a character (a script, or a kind in others), or -1.
func find(table []span, c rune) int {
	i := sort.Search(len(table), func(i int) bool { return table[i].to >= c })
	if i < len(table) && table[i].from <= c {
		return int(table[i].number)
	}
	return -1
}

// The numbers in others.
const (
	hidden = 1
	sign   = 2
	styled = 3
)

const (
	zwnj = '\u200C'
	zwj  = '\u200D'
)

// isAccent tells the accents shared by alphabets. The ones left out strike
// letters through (U+0336) or box them, or only serve phonetics.
func isAccent(c rune) bool {
	switch {
	case c >= 0x300 && c <= 0x30C, c >= 0x323 && c <= 0x328:
		return true
	}
	switch c {
	case 0x30F, 0x311, 0x31B, 0x32D, 0x32E, 0x330, 0x331, 0x358:
		return true
	}
	return false
}

func isVoiced(c rune) bool { return c == 0x3099 || c == 0x309A }

func isApostrophe(c rune) bool {
	switch c {
	case '\'', '’', 0x2BB, 0x2BC, 0x55A, 0x5F3, 0xF0B:
		return true
	}
	return false
}

func isJoint(c rune) bool {
	return c == '-' || c == '·' || c == '・' || c == 0x5BE || c == 0x5F4
}

// isSign tells whether a character belongs to the letter before it.
func isSign(c rune) bool {
	return c == zwnj || c == zwj || find(marks[:], c) >= 0 || find(others[:], c) == sign
}

func twins(from, to string) map[rune]rune {
	out, other := map[rune]rune{}, []rune(to)
	for i, c := range []rune(from) {
		out[c] = other[i]
	}
	return out
}

var smallCaps = twins("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ", "abcdefghijklmnoprstuvwyz")

// plain gives the letters behind a styled one, else the character itself.
func plain(c rune) string {
	if find(others[:], c) != styled {
		return string(c)
	}
	if small, ok := smallCaps[c]; ok {
		return string(small)
	}
	if c >= 0x1F150 && c <= 0x1F189 {
		// 🅐 and 🅰, which Unicode does not tie to their letter.
		return string('A' + (c-0x1F150)%32)
	}
	// 𜳖 and 𜳰, newer than the Unicode of some versions of x/text.
	if c >= 0x1CCD6 && c <= 0x1CCEF {
		return string('A' + c - 0x1CCD6)
	}
	if c >= 0x1CCF0 && c <= 0x1CCF9 {
		return string('0' + c - 0x1CCF0)
	}
	return norm.NFKC.String(string(c))
}

// nfc composes accents. Older versions of x/text only look at the last 16 bits
// of a character there, and make "Â" of U+E0041 and a circumflex: such a
// character ends a part that is composed on its own. None of the
// letters past U+FFFF that names may hold has a composed form.
func nfc(s string) string {
	if strings.IndexFunc(s, func(c rune) bool { return c > 0xFFFF }) < 0 {
		return norm.NFC.String(s)
	}
	var out strings.Builder
	from := 0
	for i, c := range s {
		if c > 0xFFFF && find(marks[:], c) < 0 {
			end := i + utf8.RuneLen(c)
			out.WriteString(norm.NFC.String(s[from:end]))
			from = end
		}
	}
	out.WriteString(norm.NFC.String(s[from:]))
	return out.String()
}

// Letters drawn the same in two alphabets, to mend "Pаypal" (Russian а) or
// "Aнна" (Latin A). Greek ε stands for ɛ on many keyboards in Ghana.
const (
	cyrillicTwins = "аеорсухіјѕһӏАВЕКМНОРСТУХІЈЅ"
	latinTwins    = "aeopcyxijshlABEKMHOPCTYXIJS"
	greekTwins    = "οεΑΒΕΖΗΙΚΜΝΟΡΤΥΧ"
	latinTwins2   = "oɛABEZHIKMNOPTYX"
)

var mends = [...]map[rune]rune{
	twins(cyrillicTwins+greekTwins, latinTwins+latinTwins2),
	twins(latinTwins, cyrillicTwins),
	twins(latinTwins2, greekTwins),
}

// mend puts a word of two alphabets in one, when its odd letters have a twin
// there.
func mend(word []rune, o *Options) []rune {
	for _, twin := range mends {
		mended := make([]rune, len(word))
		for i, c := range word {
			mended[i] = c
			if t, ok := twin[c]; ok {
				mended[i] = t
			}
		}
		if f := findFault(mended, o); f == nil || f.reason != MixedScripts {
			return mended
		}
	}
	return nil
}

// --------------------------------------------------------------------- rules

func typed(c rune) rune {
	switch {
	case c >= '\t' && c <= '\r', c >= 0x2000 && c <= 0x200A:
		return ' '
	}
	switch c {
	case 0xA0, 0x1680, 0x202F, 0x205F, 0x3000:
		return ' '
	case '`', '´', '‘', '‛', '′':
		return '’'
	case '‐', '‑', '‒', '–', '−':
		return '-'
	case '‧':
		return '·'
	}
	return c
}

func isHebrew(c rune) bool { return c >= 0x5D0 && c <= 0x5EA }

// tidy does what typing alone changes: spaces, composed accents, quotes and
// dashes of the same sense.
func tidy(raw string) []rune {
	chars := []rune(nfc(raw))
	for i, c := range chars {
		chars[i] = typed(c)
	}
	at := func(i int) rune {
		if i < len(chars) {
			return chars[i]
		}
		return ' '
	}
	out := make([]rune, 0, len(chars))
	last := func() rune {
		if len(out) > 0 {
			return out[len(out)-1]
		}
		return ' '
	}
	for i := 0; i < len(chars); i++ {
		c := chars[i]
		switch {
		// Hebrew abbreviations, typed with what the keyboard has.
		case c == 0x5F3 && at(i+1) == 0x5F3:
			out = append(out, 0x5F4)
			i++
		case c == '"' && isHebrew(last()) && isHebrew(at(i+1)):
			out = append(out, 0x5F4)
		// Older Kurdish and Persian keyboards leave one after a word, where
		// it does nothing.
		case c == zwnj:
			end := i
			for at(end) == zwnj {
				end++
			}
			if last() != ' ' && at(end) != ' ' {
				out = append(out, chars[i:end]...)
			}
			i = end - 1
		case c == ' ' && last() == ' ':
		default:
			out = append(out, c)
		}
	}
	if len(out) > 0 && last() == ' ' {
		out = out[:len(out)-1]
	}
	return out
}

type fault struct {
	reason  Reason
	at, end int
	// single: one character is at fault, rather than a word.
	single bool
}

// A set of scripts, one bit each.
type set [2]uint64

func (s *set) add(script int) { s[script/64] |= 1 << (script % 64) }

func setOf(scripts ...Script) (s set) {
	for _, script := range scripts {
		s.add(int(script))
	}
	return s
}

// Scripts that are written together: Japanese, Chinese, Korean, each with
// Latin.
var together = [...]set{
	setOf(Latin, Han, Hiragana, Katakana),
	setOf(Latin, Han, Bopomofo),
	setOf(Latin, Han, Hangul),
}

func (s set) mixed() bool {
	one := s[1] == 0 && s[0]&(s[0]-1) == 0 || s[0] == 0 && s[1]&(s[1]-1) == 0
	if one {
		return false
	}
	for _, t := range together {
		if s[0]&^t[0] == 0 && s[1]&^t[1] == 0 {
			return false
		}
	}
	return true
}

// findFault gives the first thing wrong in a tidied name, whatever its length.
func findFault(chars []rune, o *Options) *fault {
	refused := func(script int) bool {
		return len(o.Scripts) > 0 && !slices.Contains(o.Scripts, Script(script))
	}
	letterAt := func(i int) bool { return i < len(chars) && find(letters[:], chars[i]) >= 0 }
	digitAt := func(i int) bool { return i >= 0 && i < len(chars) && find(digits[:], chars[i]) >= 0 }

	base := -1 // Script of the letter that marks would go on; -1 after anything else.
	stacked := 0
	word := 0
	var scripts set
	hasLetter := false

	for i, c := range chars {
		var before rune = -1
		if i > 0 {
			before = chars[i-1]
		}
		no := func(reason Reason) *fault { return &fault{reason, i, i + 1, true} }

		if c == ' ' || c == '-' {
			if scripts.mixed() {
				return &fault{MixedScripts, word, i, false}
			}
			word = i + 1
			scripts = set{}
		}
		if c == ' ' || strings.ContainsRune(o.Allow, c) {
			base = -1
			continue
		}

		if script := find(letters[:], c); script >= 0 {
			if refused(script) {
				return no(WrongScript)
			}
			hasLetter = true
			scripts.add(script)
			base = script
			stacked = 0
			continue
		}

		if script := find(digits[:], c); script >= 0 {
			if o.NoDigits {
				return no(Digit)
			}
			if script > 0 {
				if refused(script) {
					return no(WrongScript)
				}
				scripts.add(script)
			}
			base = -1
			continue
		}

		// Vietnamese and Yoruba stack two accents, Burmese and Tibetan up to
		// five signs.
		fits, most := false, 0
		if isAccent(c) {
			fits, most = base == int(Latin) || base == int(Cyrillic) || base == int(Greek), 2
		} else if isVoiced(c) {
			fits, most = base == int(Hiragana) || base == int(Katakana), 1
		} else if script := find(marks[:], c); script >= 0 {
			fits, most = base == script, 5
		}
		if most > 0 {
			stacked++
			if !fits || c == before || stacked > most {
				return no(Marks)
			}
			continue
		}

		// Joiners have a role in Persian and in Indic scripts, and only there.
		if c == zwnj && base == int(Arabic) && letterAt(i+1) {
			continue
		}
		if viramas[before] && (c == zwj || c == zwnj && letterAt(i+1)) {
			continue
		}

		afterWord := base >= 0 || digitAt(i-1)
		beforeWord := letterAt(i+1) || digitAt(i+1)
		base = -1
		var fine bool
		switch {
		case isApostrophe(c):
			// O'Neil, 't Hooft, Rabiʻ.
			fine = (afterWord || beforeWord) && !isApostrophe(before)
		case isJoint(c):
			// Jean-Luc, J.-P., Gal·la, マイケル・ジャクソン.
			fine = (afterWord || before == '.') && beforeWord
		case c == '.' || c == ',':
			// J. R., King, Jr.
			fine = afterWord || c == ',' && before == '.'
		default:
			switch find(others[:], c) {
			case hidden:
				return no(Invisible)
			case styled:
				return no(StyledLetter)
			case sign:
				return no(Marks)
			}
			return no(Symbol)
		}
		if !fine {
			return no(Punctuation)
		}
	}
	if scripts.mixed() {
		return &fault{MixedScripts, word, len(chars), false}
	}
	if !hasLetter && len(chars) > 0 {
		return &fault{NoLetter, 0, len(chars), false}
	}
	return nil
}

// ----------------------------------------------------------------------- API

// The longest input looked at: a name is never that long, an attack may be.
const longest = 1000

// head gives the first n characters of s, and whether there are more.
func head(s string, n int) (string, bool) {
	for i := range s {
		if n == 0 {
			return s[:i], true
		}
		n--
	}
	return s, false
}

// Check checks a name somebody typed. When it is fine, store the name returned
// rather than the input: it is trimmed and its accents are composed. Otherwise
// the error is a *Refusal.
func Check(input string, options *Options) (string, error) {
	o := options.orDefault()
	name, refusal := check(input, &o)
	if refusal != nil {
		refusal.Suggestion, _ = clean(input, &o)
		return "", refusal
	}
	return name, nil
}

// Valid tells whether a name is fine as it is.
func Valid(input string, options *Options) bool {
	o := options.orDefault()
	_, refusal := check(input, &o)
	return refusal == nil
}

// Clean makes a valid name out of one that comes from elsewhere (a Google or
// Discord profile, an import): styled letters become plain ones, what a name
// does not have is dropped, and what is too long is cut between two words. It
// gives false when nothing usable is left. The result always passes Check with
// the same options.
func Clean(input string, options *Options) (string, bool) {
	o := options.orDefault()
	return clean(input, &o)
}

func check(input string, o *Options) (string, *Refusal) {
	if _, more := head(input, max(longest, o.Max)); more {
		return "", &Refusal{Reason: TooLong}
	}
	chars := tidy(input)
	if f := findFault(chars, o); f != nil {
		r := &Refusal{Reason: f.reason}
		if f.single {
			r.Char = chars[f.at]
		}
		return "", r
	}
	if len(chars) < o.Min {
		return "", &Refusal{Reason: TooShort}
	}
	if len(chars) > o.Max {
		return "", &Refusal{Reason: TooLong}
	}
	return string(chars), nil
}

func clean(input string, o *Options) (string, bool) {
	first, _ := head(input, max(longest, o.Max))
	var known strings.Builder
	for _, c := range nfc(first) {
		if strings.ContainsRune(o.Allow, c) {
			known.WriteRune(c)
		} else {
			known.WriteString(plain(c))
		}
	}
	chars := tidy(known.String())
	for {
		if f := findFault(chars, o); f != nil {
			var instead []rune
			switch f.reason {
			case MixedScripts:
				instead = mend(chars[f.at:f.end], o)
			case Symbol:
				// Letters on both sides of an emoji are two words; a hidden
				// character splits nothing.
				instead = []rune{' '}
			}
			chars = slices.Replace(chars, f.at, f.end, instead...)
		} else if len(chars) > o.Max {
			end := o.Max
			// Never between a letter and its accents.
			for end > 0 && isSign(chars[end]) {
				end--
			}
			for space := end; space >= o.Min; space-- {
				if chars[space] == ' ' {
					end = space
					break
				}
			}
			chars = chars[:end]
		} else if len(chars) < o.Min {
			return "", false
		} else {
			return string(chars), true
		}
		chars = tidy(string(chars))
	}
}
