"""Check and clean the names people show."""

from __future__ import annotations

import re
from bisect import bisect_left
from dataclasses import dataclass
from typing import Collection, Literal, Optional
from unicodedata import normalize

from . import _data

__all__ = ["Reason", "Result", "check_name", "clean_name", "is_valid_name"]

Reason = Literal[
    "too_short",  # Nothing in it, or fewer characters than `min`.
    "too_long",  # More characters than `max`.
    "no_letter",  # Only digits and punctuation.
    "styled_letter",  # A letter in disguise: 𝓗, ｈ, ⓗ, ʜ.
    "invisible",  # Zero-width, direction control, filler, control.
    "symbol",  # An emoji, a symbol, or punctuation names do not have.
    "punctuation",  # Punctuation names do have, where it does not belong: --Bob.
    "marks",  # Stacked accents ("zalgo"), or an accent on something else than a letter.
    "mixed_scripts",  # Letters of several alphabets in one word.
    "script",  # A script left out of `scripts`.
    "digit",  # A digit, with `digits=False`.
]


@dataclass(frozen=True)
class Result:
    """What `check_name` says of a name. True when the name is fine."""

    #: The name to store (trimmed, single spaces, composed accents), when it is fine.
    name: Optional[str] = None
    #: Why it was refused.
    reason: Optional[Reason] = None
    #: The character at fault, when there is one.
    char: Optional[str] = None
    #: What `clean_name` makes of a refused name, to offer instead.
    suggestion: Optional[str] = None

    @property
    def ok(self) -> bool:
        return self.reason is None

    def __bool__(self) -> bool:
        return self.ok


# ---------------------------------------------------------------- characters


class _Table:
    """Ranges of characters, each with a number (a script, or a kind in `_OTHERS`)."""

    def __init__(self, packed: str) -> None:
        self.starts: list[int] = []
        self.ends: list[int] = []
        self.numbers: list[int] = []
        at = 0
        for item in packed.split(" "):
            gap, length, number = (int(n or "0", 36) for n in item.split("."))
            self.starts.append(at + gap)
            at += gap + length
            self.ends.append(at)
            self.numbers.append(number)

    def find(self, char: str) -> Optional[int]:
        code = ord(char)
        i = bisect_left(self.ends, code)
        return self.numbers[i] if i < len(self.ends) and self.starts[i] <= code else None


_LETTERS = _Table(_data.LETTERS)
_DIGITS = _Table(_data.DIGITS)
_MARKS = _Table(_data.MARKS)
_OTHERS = _Table(_data.OTHERS)
_NUMBERS = {script: n for n, script in enumerate(_data.SCRIPTS, 1)}

_LATIN, _HAN, _ARABIC = _NUMBERS["Latin"], _NUMBERS["Han"], _NUMBERS["Arabic"]
_KANA = frozenset({_NUMBERS["Hiragana"], _NUMBERS["Katakana"]})
_ACCENTED = frozenset({_LATIN, _NUMBERS["Cyrillic"], _NUMBERS["Greek"]})

# The numbers in `_OTHERS`.
_SIGN, _STYLED = 2, 3
_KINDS: dict[Optional[int], Reason] = {1: "invisible", _SIGN: "marks", _STYLED: "styled_letter"}

# Scripts that are written together: Japanese, Chinese, Korean, each with Latin.
_TOGETHER = (
    _KANA | {_LATIN, _HAN},
    {_LATIN, _HAN, _NUMBERS["Bopomofo"]},
    {_LATIN, _HAN, _NUMBERS["Hangul"]},
)

# Accents shared by alphabets. The ones left out strike letters through
# (U+0336) or box them, or only serve phonetics.
_ACCENTS = frozenset(
    map(
        chr,
        [*range(0x300, 0x30D), 0x30F, 0x311, 0x31B, *range(0x323, 0x329)]
        + [0x32D, 0x32E, 0x330, 0x331, 0x358],
    )
)
_VOICED = frozenset("\u3099\u309a")
_APOSTROPHES = frozenset("'’\u02bb\u02bc\u055a\u05f3\u0f0b")
_JOINTS = frozenset("-·・\u05be\u05f4")
_ZWNJ = "\u200c"
_ZWJ = "\u200d"

_SMALL_CAPS = dict(zip("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ", "abcdefghijklmnoprstuvwyz"))


def _is_sign(char: str) -> bool:
    """Whether a character belongs to the letter before it."""
    return char in (_ZWNJ, _ZWJ) or _MARKS.find(char) is not None or _OTHERS.find(char) == _SIGN


def _plain(char: str) -> str:
    """The plain letter behind a styled one, else the character itself."""
    if _OTHERS.find(char) != _STYLED:
        return char
    if char in _SMALL_CAPS:
        return _SMALL_CAPS[char]
    if "\U0001f150" <= char <= "\U0001f189":
        # 🅐 and 🅰, which Unicode does not tie to their letter.
        return chr(65 + (ord(char) - 0x1F150) % 32)
    # 𜳖 and 𜳰, newer than the Unicode of some versions of Python.
    if "\U0001ccd6" <= char <= "\U0001ccef":
        return chr(65 + ord(char) - 0x1CCD6)
    if "\U0001ccf0" <= char <= "\U0001ccf9":
        return chr(48 + ord(char) - 0x1CCF0)
    return normalize("NFKC", char)


# Letters drawn the same in two alphabets, to mend `Pаypal` (Russian `а`) or
# `Aнна` (Latin `A`). Greek ε stands for ɛ on many keyboards in Ghana.
_CYRILLIC_TWINS = ("аеорсухіјѕһӏАВЕКМНОРСТУХІЈЅ", "aeopcyxijshlABEKMHOPCTYXIJS")
_GREEK_TWINS = ("οεΑΒΕΖΗΙΚΜΝΟΡΤΥΧ", "oɛABEZHIKMNOPTYX")
_MENDS = (
    str.maketrans(
        _CYRILLIC_TWINS[0] + _GREEK_TWINS[0],
        _CYRILLIC_TWINS[1] + _GREEK_TWINS[1],
    ),
    str.maketrans(_CYRILLIC_TWINS[1], _CYRILLIC_TWINS[0]),
    str.maketrans(_GREEK_TWINS[1], _GREEK_TWINS[0]),
)


# --------------------------------------------------------------------- rules

_TYPED = str.maketrans(
    {
        **dict.fromkeys(
            [*range(0x09, 0x0E), 0xA0, 0x1680, *range(0x2000, 0x200B), 0x202F, 0x205F, 0x3000],
            " ",
        ),
        **dict.fromkeys(map(ord, "`´‘‛′"), "’"),
        **dict.fromkeys(map(ord, "‐‑‒–−"), "-"),
        ord("‧"): "·",
    }
)
_HEBREW_QUOTE = re.compile('(?<=[\u05d0-\u05ea])"(?=[\u05d0-\u05ea])')
_IDLE_JOINER = re.compile(r"(?:(?<= )|\A)\u200c+|\u200c+(?= |\Z)")
_SPACES = re.compile(" {2,}")


def _tidy(raw: str) -> str:
    """What typing alone changes: spaces, composed accents, quotes and dashes of the same sense."""
    name = normalize("NFC", raw).translate(_TYPED)
    # Hebrew abbreviations, typed with what the keyboard has.
    name = _HEBREW_QUOTE.sub("\u05f4", name.replace("\u05f3\u05f3", "\u05f4"))
    # Older Kurdish and Persian keyboards leave one after a word, where it does nothing.
    name = _IDLE_JOINER.sub("", name)
    return _SPACES.sub(" ", name).strip(" ")


@dataclass(frozen=True)
class _Options:
    min: int
    max: int
    digits: bool
    allow: str
    scripts: Optional[frozenset[int]]


def _options(
    min: int, max: int, digits: bool, allow: str, scripts: Optional[Collection[str]]
) -> _Options:
    numbers = None
    if scripts is not None:
        if isinstance(scripts, str):
            raise TypeError("scripts must be a list of names, not a string")
        for script in scripts:
            if script not in _NUMBERS:
                raise ValueError(f"unknown script {script!r}")
        numbers = frozenset(_NUMBERS[script] for script in scripts)
    return _Options(min if min > 1 else 1, max, digits, allow, numbers)


#: Reason, start, end, and whether one character is at fault rather than a word.
_Fault = tuple[Reason, int, int, bool]


def _mixed(scripts: set[int]) -> bool:
    return len(scripts) > 1 and not any(scripts <= together for together in _TOGETHER)


def _fault(name: str, options: _Options) -> Optional[_Fault]:
    """The first thing wrong in a tidied name, whatever its length."""

    def letter_at(i: int) -> bool:
        return i < len(name) and _LETTERS.find(name[i]) is not None

    def digit_at(i: int) -> bool:
        return 0 <= i < len(name) and _DIGITS.find(name[i]) is not None

    allowed = options.scripts
    base: Optional[int] = None  # Script of the letter that marks would go on.
    stacked = 0
    word = 0
    scripts: set[int] = set()
    has_letter = False

    for i, char in enumerate(name):
        before = name[i - 1] if i else ""

        if char in " -":
            if _mixed(scripts):
                return "mixed_scripts", word, i, False
            word = i + 1
            scripts = set()
        if char == " " or char in options.allow:
            base = None
            continue

        letter = _LETTERS.find(char)
        if letter is not None:
            if allowed is not None and letter not in allowed:
                return "script", i, i + 1, True
            has_letter = True
            scripts.add(letter)
            base = letter
            stacked = 0
            continue

        digit = _DIGITS.find(char)
        if digit is not None:
            if not options.digits:
                return "digit", i, i + 1, True
            if digit:
                if allowed is not None and digit not in allowed:
                    return "script", i, i + 1, True
                scripts.add(digit)
            base = None
            continue

        # Vietnamese and Yoruba stack two accents, Burmese and Tibetan up to five signs.
        mark = _MARKS.find(char)
        if char in _ACCENTS:
            fits, most = base in _ACCENTED, 2
        elif char in _VOICED:
            fits, most = base in _KANA, 1
        else:
            fits, most = mark is not None and base == mark, 5
        if mark is not None or char in _ACCENTS or char in _VOICED:
            stacked += 1
            if not fits or char == before or stacked > most:
                return "marks", i, i + 1, True
            continue

        # Joiners have a role in Persian and in Indic scripts, and only there.
        if char == _ZWNJ and base == _ARABIC and letter_at(i + 1):
            continue
        if (
            before
            and ord(before) in _data.VIRAMAS
            and (char == _ZWJ or (char == _ZWNJ and letter_at(i + 1)))
        ):
            continue

        after_word = base is not None or digit_at(i - 1)
        before_word = letter_at(i + 1) or digit_at(i + 1)
        base = None
        if char in _APOSTROPHES:
            # O'Neil, 't Hooft, Rabiʻ.
            fine = (after_word or before_word) and before not in _APOSTROPHES
        elif char in _JOINTS:
            # Jean-Luc, J.-P., Gal·la, マイケル・ジャクソン.
            fine = (after_word or before == ".") and before_word
        elif char in ".,":
            # J. R., King, Jr.
            fine = after_word or (char == "," and before == ".")
        else:
            return _KINDS.get(_OTHERS.find(char), "symbol"), i, i + 1, True
        if not fine:
            return "punctuation", i, i + 1, True

    if _mixed(scripts):
        return "mixed_scripts", word, len(name), False
    if name and not has_letter:
        return "no_letter", 0, len(name), False
    return None


def _mend(word: str, options: _Options) -> str:
    """A word of two alphabets put in one, when its odd letters have a twin there."""
    for twins in _MENDS:
        mended = word.translate(twins)
        fault = _fault(mended, options)
        if fault is None or fault[0] != "mixed_scripts":
            return mended
    return ""


# ----------------------------------------------------------------------- API

# Longest input looked at: a name is never that long, an attack may be.
_LONGEST = 1000


def check_name(
    input: str,
    *,
    min: int = 1,
    max: int = 50,
    digits: bool = True,
    allow: str = "",
    scripts: Optional[Collection[str]] = None,
) -> Result:
    """Check a name somebody typed.

    When it is fine, store `result.name` rather than the input: it is trimmed
    and its accents are composed.

    min, max: length in characters. digits: whether digits are fine, as in
    "Louis 14". allow: other characters to let in, e.g. "_&". scripts: Unicode
    names of the scripts to take, e.g. ["Latin", "Greek"]; every living one by
    default.
    """
    options = _options(min, max, digits, allow, scripts)
    name, reason, char = _check(input, options)
    if reason is None:
        return Result(name=name)
    return Result(reason=reason, char=char, suggestion=_clean(input, options))


def is_valid_name(
    input: str,
    *,
    min: int = 1,
    max: int = 50,
    digits: bool = True,
    allow: str = "",
    scripts: Optional[Collection[str]] = None,
) -> bool:
    """Whether a name is fine as it is. Same options as `check_name`."""
    return _check(input, _options(min, max, digits, allow, scripts))[1] is None


def clean_name(
    input: str,
    *,
    min: int = 1,
    max: int = 50,
    digits: bool = True,
    allow: str = "",
    scripts: Optional[Collection[str]] = None,
) -> Optional[str]:
    """Make a valid name out of one that comes from elsewhere (a Google or
    Discord profile, an import).

    Styled letters become plain ones, what a name does not have is dropped, and
    what is too long is cut between two words. None when nothing usable is
    left. The result always passes `check_name` with the same options.
    """
    return _clean(input, _options(min, max, digits, allow, scripts))


def _check(input: str, options: _Options) -> tuple[str, Optional[Reason], Optional[str]]:
    if len(input) > max(_LONGEST, options.max):
        return "", "too_long", None
    name = _tidy(input)
    fault = _fault(name, options)
    if fault:
        reason, start, _, single = fault
        return "", reason, name[start] if single else None
    if len(name) < options.min:
        return "", "too_short", None
    if len(name) > options.max:
        return "", "too_long", None
    return name, None, None


def _clean(input: str, options: _Options) -> Optional[str]:
    known = normalize("NFC", input[: max(_LONGEST, options.max)])
    name = _tidy("".join(c if c in options.allow else _plain(c) for c in known))
    while True:
        fault = _fault(name, options)
        if fault:
            reason, start, end, _ = fault
            instead = ""
            if reason == "mixed_scripts":
                instead = _mend(name[start:end], options)
            elif reason == "symbol":
                # Letters on both sides of an emoji are two words; a hidden
                # character splits nothing.
                instead = " "
            name = name[:start] + instead + name[end:]
        elif len(name) > options.max:
            end = options.max
            # Never between a letter and its accents.
            while end > 0 and _is_sign(name[end]):
                end -= 1
            space = name.rfind(" ", 0, end + 1)
            name = name[: space if space >= options.min else end]
        else:
            return name if len(name) >= options.min else None
        name = _tidy(name)
