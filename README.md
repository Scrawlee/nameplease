# nameplease

Check and clean the names people show on your site. For JavaScript, Python, Rust and Go, with the same answers in each.

```js
import { checkName, cleanName } from 'nameplease'

checkName('José Núñez').ok   // true
checkName('田中 太郎').ok     // true
checkName('𝓗𝓮𝓵𝓵𝓸')           // { ok: false, reason: 'styled_letter', char: '𝓗', suggestion: 'Hello' }

cleanName('✨ Camille 😀 Dupont') // 'Camille Dupont'
```

`/^[a-z ]+$/i` turns away José, Владимир and 太郎. `/^\p{L}+$/u` lets in 𝓗𝓮𝓵𝓵𝓸, ｈｅｌｌｏ, invisible characters and stacked accents. nameplease knows the difference.

- **Real names pass**: every script people write in today, with what names need around the letters: O'Neil, ’t Hooft, J.-P., Gal·la, マイケル・ジャクソン, the invisible joiner in علی‌رضا.
- **Disguises do not**: styled "fonts", small caps, struck-through or stacked accents, emoji, symbols, invisible and direction characters, `Pаypal` with a Russian `а`.
- **The same answer everywhere**: the letters come with the package (Unicode 17), not from the browser or the language.
- **Small**: no network, no setup.

| | Install | Guide |
|---|---|---|
| JavaScript, TypeScript | `npm install nameplease` | [js](js/README.md) |
| Python 3.9+ | `pip install nameplease` | [python](python/README.md) |
| Rust | `cargo add nameplease` | [rust](rust/README.md) |
| Go 1.21+ | `go get github.com/scrawlee/nameplease/go` | [go](go/README.md) |

## What you get

A name that is fine comes back ready to store: trimmed, with single spaces and composed accents, so that the same name is always the same text. A name that is not comes back with a reason and, when there is one, a name to offer instead.

| `reason` | Example | `suggestion` |
|---|---|---|
| `styled_letter` | `ｈｅｌｌｏ` | `hello` |
| `symbol` | `★star★` | `star` |
| `invisible` | a zero-width space, a direction control | the name without it |
| `marks` | `H̶e̶l̶l̶o̶` | `Hello` |
| `mixed_scripts` | `Pаypal` (Russian `а`) | `Paypal` |
| `punctuation` | `--Bob--` | `Bob` |
| `no_letter` | `42` | `null` |
| `too_short`, `too_long` | | cut between two words |
| `script`, `digit` | see the options | |

## What it does not do

- **It does not say whether a name is true, polite or taken.** Use a word filter and your database for these.
- **It does not compare names.** A word written entirely in one alphabet passes, even if it looks like a word in another: Cherokee, Canadian syllabics and Chinese characters are letters too. If that matters, restrict `scripts`.
- **It is not for usernames** that go in addresses: keep these to `a-z`, digits and a few signs.

## Contributing

A real name that is refused is a bug: open an issue, or add it to `fixtures/names.json`, which the tests of every language read.

```sh
(cd js && npm install && npm test)
(cd python && python -m unittest discover tests)
(cd rust && cargo test)
(cd go && go test ./...)
```

`npm run data` in `js` writes the tables of the four packages from the Unicode Character Database. See [CONTRIBUTING.md](CONTRIBUTING.md) for the rest, and [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

MIT. The letters come from the Unicode Character Database ([Unicode License](https://www.unicode.org/license.txt)).
