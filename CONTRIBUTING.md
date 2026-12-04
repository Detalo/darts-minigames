# Contributing

Bug reports, ideas for new games and pull requests are welcome.

- **Found a bug or have an idea?** Open an issue and pick the matching form.
- **Security problem?** Please report it privately, see [SECURITY.md](SECURITY.md).

## Working on the code

```
python3 server.py        # http://localhost:8080; restart it after changing server.py
```

There is no build step and nothing to install. The front end is plain ES modules in
`static/`; reload the page after a change.

- **A new game mode** is one file in `static/games/` plus one line in
  `static/games/index.js`. Start from `golf.js` or `fight.js`.
  [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) explains the structure.
- **Test without a board** from the browser console with `darts.show("<id>")` and
  `darts.feed({ throws: [...] })`; `darts.feed({ throws: [] })` is the takeout.
- **Run the tests** before a pull request: `node --test "tests/js/*.test.mjs"` and
  `python3 -m unittest discover tests`. A new game is played through by
  `tests/js/all-games.test.mjs` on its own; rules worth pinning down get their own
  file, like `tests/js/x01.test.mjs`.
- **Keep it dependency-free:** standard library on the server, no frameworks or
  bundlers in the browser.
- **Line endings are mixed on purpose** (`.gitattributes` keeps them as they are).
  Make sure your editor does not rewrite a whole file.

Describe in the pull request what you changed and how you tested it, and add a line
to [CHANGELOG.md](CHANGELOG.md).
