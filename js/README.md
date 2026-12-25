# nameplease

Check and clean the names people show on your site: real letters of every living script are in; styled fonts, stacked accents, emoji and invisible characters are out. [Why, and what it does not do](https://github.com/Scrawlee/nameplease#readme).

No dependencies, under 6 KB minified and gzipped. Browsers, Node 18+, Deno, Bun, workers.

```sh
npm install nameplease
```

## Check what somebody typed

```js
import { checkName } from 'nameplease'

const result = checkName(input, { min: 2, max: 30 })

if (result.ok) save(result.name)
else show(result.reason, result.suggestion)
```

Store `result.name`, not the input: it is trimmed, with single spaces and composed accents. `isValidName(input, options)` only says yes or no.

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

## Clean a name that comes from elsewhere

A Google or Discord profile, an import:

```js
import { cleanName } from 'nameplease'

cleanName('✨ Camille 😀 Dupont') // 'Camille Dupont'
cleanName(profile.name, { max: 24 }) ?? 'New member' // null when nothing usable is left
```

The result always passes the check with the same options.

## Options

| Option | Default | |
|---|---|---|
| `min`, `max` | `1`, `50` | In characters (code points), as databases count them. |
| `digits` | `true` | `false` refuses `Louis 14`. |
| `allow` | `''` | More characters to let in, such as `'_&'`. |
| `scripts` | all | Only these, by Unicode name: `['Latin', 'Greek']`. |


Also for [JavaScript, Python, Rust and Go](https://github.com/Scrawlee/nameplease#readme), with the same answers in each.

## License

MIT. The letters come from the Unicode Character Database ([Unicode License](https://www.unicode.org/license.txt)).
