# Contributing

Bug reports and fixes are welcome. For a new feature, open an issue first, so that nobody works for nothing.

- The commands that test each package are in the [README](README.md#contributing).
- Each language has its own code, and all four must give the same answers: a change of the rules is made in the four.
- A real name that is refused, or a disguise that gets in, is best shown by a line in `fixtures/names.json`, which the tests of every language read.
- After a change of the rules, `npm run cases` in `js` writes `fixtures/cases.json` again from the JavaScript package. The other three must agree with it.
- The tables of letters are written by `npm run data` in `js`: do not edit them by hand.
- Pull requests are squashed. Their title becomes the commit message, as a [Conventional Commit](https://www.conventionalcommits.org).
- A vulnerability is reported in private: see [SECURITY.md](SECURITY.md).
