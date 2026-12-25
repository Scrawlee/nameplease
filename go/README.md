# nameplease

Check and clean the names people show on your site: real letters of every living script are in; styled fonts, stacked accents, emoji and invisible characters are out. [Why, and what it does not do](https://github.com/Scrawlee/nameplease#readme).

One dependency, `golang.org/x/text`. Go 1.21+.

```sh
go get github.com/scrawlee/nameplease/go
```

## Check what somebody typed

```go
import nameplease "github.com/scrawlee/nameplease/go"

name, err := nameplease.Check(input, &nameplease.Options{Min: 2, Max: 30})

var refusal *nameplease.Refusal
if errors.As(err, &refusal) {
	show(refusal.Reason, refusal.Suggestion)
	return
}
save(name)
```

Store the name returned, not the input: it is trimmed, with single spaces and composed accents. `Valid` only says yes or no.

| `reason` | Example | `suggestion` |
|---|---|---|
| `styled_letter` | `ｈｅｌｌｏ` | `hello` |
| `symbol` | `★star★` | `star` |
| `invisible` | a zero-width space, a direction control | the name without it |
| `marks` | `H̶e̶l̶l̶o̶` | `Hello` |
| `mixed_scripts` | `Pаypal` (Russian `а`) | `Paypal` |
| `punctuation` | `--Bob--` | `Bob` |
| `no_letter` | `42` | none |
| `too_short`, `too_long` | | cut between two words |
| `script`, `digit` | see the options | |

## Clean a name that comes from elsewhere

A Google or Discord profile, an import:

```go
name, ok := nameplease.Clean("✨ Camille 😀 Dupont", nil) // "Camille Dupont", true
```

`ok` is false when nothing usable is left.

The result always passes the check with the same options.

## Options

Pass `nil` for the defaults.

| Field | Default | |
|---|---|---|
| `Min`, `Max` | `1`, `50` | In runes, as databases count them. |
| `NoDigits` | `false` | `true` refuses `Louis 14`. |
| `Allow` | `""` | More characters to let in, such as `"_&"`. |
| `Scripts` | all | Only these: `[]nameplease.Script{nameplease.Latin, nameplease.Greek}`. |


Also for [JavaScript, Python, Rust and Go](https://github.com/Scrawlee/nameplease#readme), with the same answers in each.

## License

MIT. The letters come from the Unicode Character Database ([Unicode License](https://www.unicode.org/license.txt)).
