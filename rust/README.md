# nameplease

Check and clean the names people show on your site: real letters of every living script are in; styled fonts, stacked accents, emoji and invisible characters are out. [Why, and what it does not do](https://github.com/Scrawlee/nameplease#readme).

One dependency, `unicode-normalization`. No unsafe code.

```sh
cargo add nameplease
```

## Check what somebody typed

```rust
use nameplease::{check_name, Options};

let options = Options { min: 2, max: 30, ..Default::default() };

match check_name("ｈｅｌｌｏ", &options) {
    Ok(name) => println!("save {name}"),
    Err(refusal) => {
        assert_eq!(refusal.reason.as_str(), "styled_letter");
        assert_eq!(refusal.suggestion.as_deref(), Some("hello"));
    }
}
```

Store the name returned, not the input: it is trimmed, with single spaces and composed accents. `is_valid_name` only says yes or no. `Reason` is an enum (`Reason::StyledLetter`…); `as_str` gives the codes below.

| `reason` | Example | `suggestion` |
|---|---|---|
| `styled_letter` | `ｈｅｌｌｏ` | `hello` |
| `symbol` | `★star★` | `star` |
| `invisible` | a zero-width space, a direction control | the name without it |
| `marks` | `H̶e̶l̶l̶o̶` | `Hello` |
| `mixed_scripts` | `Pаypal` (Russian `а`) | `Paypal` |
| `punctuation` | `--Bob--` | `Bob` |
| `no_letter` | `42` | `None` |
| `too_short`, `too_long` | | cut between two words |
| `script`, `digit` | see the options | |

## Clean a name that comes from elsewhere

A Google or Discord profile, an import:

```rust
use nameplease::{clean_name, Options};

let name = clean_name("✨ Camille 😀 Dupont", &Options::default());
assert_eq!(name.as_deref(), Some("Camille Dupont")); // None when nothing usable is left
```

The result always passes the check with the same options.

## Options

| Field | Default | |
|---|---|---|
| `min`, `max` | `1`, `50` | In `char`s, as databases count them. |
| `digits` | `true` | `false` refuses `Louis 14`. |
| `allow` | `""` | More characters to let in, such as `"_&"`. |
| `scripts` | `None` (all) | Only these: `Some(&[Script::Latin, Script::Greek])`. |


Also for [JavaScript, Python, Rust and Go](https://github.com/Scrawlee/nameplease#readme), with the same answers in each.

## License

MIT. The letters come from the Unicode Character Database ([Unicode License](https://www.unicode.org/license.txt)).
