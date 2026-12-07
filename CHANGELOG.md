# Changelog

All notable changes. Versions follow [Semantic Versioning](https://semver.org).

## 2.2.0 – 2026-12-07

- **Server:** history files not written for a year are cleared out when the folder is
  full, and one address may create at most 30 new history files a day (otherwise one
  visitor could fill the folder and lock everyone else out). No directory listings,
  and versioned JS/CSS files are cached by the browser for good. On Windows the
  server no longer serves `.js` files from outside `static/`.
- **Docker:** `--build-arg AGENT_SERVER=https://...` builds the Windows package into the
  image. Without it, the Board window no longer offers a package that is not there.
- **Rules:**
  - Quiz Pot: Undo can no longer bring back a question you already answered.
  - Bomb, Block Party and Quiz Pot always use three darts, whatever the darts-per-visit
    setting says. In Bomb the last player with lives left now wins at once.
  - Tower Defence commits exactly what the preview showed.
  - Test Match: whoever takes the last wicket no longer throws twice in a row.
  - Tug of War with three players: the lone player's points count double.
  - Around the Clock and Horse Race no longer count void darts after the win.
  - 501: a bust is announced again after taking a dart back. You can now choose 301,
    501, 701 or 1001 as the start score.
  - Solo games end with "Game over" instead of "X wins".
- When the board reports several darts at once, every dart now counts its landing time
  (Bomb, Bubbles, Zombies, Block Party).
- With a slow board, a late answer to a direct connection can no longer overwrite a
  newer one. The page also works when the browser blocks local storage.
- Player names drop the characters `< > & " ' `` ` `` once, where the name is read, so
  no template can miss them (the bull-off boxes still could).
- No more emojis in the games: text, symbols and the drawn icons instead.
- Chat messages that pop up can be reached with the keyboard, and screen readers
  announce the big messages above the board.
- Tidier code: shared helpers in the core (fair shuffle, repeatable random numbers,
  round end, bed tags), unused imports gone, game logs capped at 60 entries.
- Tests: `tests/js/rules.test.mjs` for the rule fixes above and
  `tests/test_server_hardening.py` for the server limits.

## 2.1.0 – 2026-12-04

- **Docker without the source:** the release comes with a `compose.yaml` that builds
  straight from this version on GitHub – download it, `docker compose up -d`, done.
  The `Dockerfile` is attached too.
- Online: a game state is only taken from the host or from the browser whose turn it
  is. A tab that fell behind can no longer overwrite the match for everyone.
- Online: senders can no longer be forged. Every tab has a secret key; the server
  derives the sender from it, only the host hands out seats, and nobody can rename
  another player. **Hosting:** the lobby messages changed – deploy server and page
  together; open lobbies end with the restart anyway, and open tabs need a reload.
- The screen stays on while a game is open, so a tablet next to the board no longer
  goes dark mid-leg. Uses the Screen Wake Lock API where the browser offers it
  (https or localhost) and a tiny silent video elsewhere, such as a tablet opening
  the page over `http://` at home. Can be switched off under Settings → Screen.
- Full screen button in the bar (hidden where the browser cannot do it, such as
  Safari on the iPhone).
- Installable as an app: web app manifest, app icons and a favicon. The browser bar
  takes the colour of the chosen theme.
- The sound and settings buttons use drawn icons that match the new full screen button.
- Tests: every game is played through with random darts for every number of
  players, plus rule tests for 501 and Halve It and tests for the server.
  GitHub runs them on every push and pull request.
- README: a short guide by case – just try it, play at home with your board, or host
  it for friends – plus the project page and a few screenshots.
- Running it yourself at home: the guide and the Board window now say that "Direct"
  works in every browser when the page comes over `http://` from your home network.
  The Firefox/Safari warning only shows on an https page.
- Connecting guide: the download links pointed at the placeholder address and led
  nowhere on GitHub. They now point to the files in the repository, with a note on
  where to get them with the right address filled in.
- Player names are shown as text everywhere: a name like `<s>Tim` in an online lobby
  no longer turns into markup in the overlay or in the score tables of Halve It,
  Shanghai, Boccia, Quiz Pot, Block Party and Tic-Tac-Toe.

## 2.0.0 – 2026-12-04

- 20 new games, 30 in all, in four groups: classic games, mini-games, table games
  and arcade. New: High Score, Halve It, Around the Clock, Shanghai, Campaign, Vault,
  Four in a Row, Tic-Tac-Toe, Billiards, Snooker, Ladders, Quiz Pot, Horse Race,
  Tug of War, Test Match, Block Party, Zombies, Kaiju, Bubbles and Bomb.
- One to four players instead of two, at one board and online. The lobby keeps the
  seats, shows who is connected, and a player who has left can be skipped or handed over.
- Game history and statistics. The browser encrypts the history; the server stores it
  as an unreadable file per device (`/api/history`). A backup code or QR code moves it
  to another device.
- **Hosting:** the server now writes the history to `$STATE_DIRECTORY/history`. The
  systemd unit sets `StateDirectory=darts-minigames`, and Docker mounts a `history`
  volume at `/data`. See SECURITY.md.
- Board window: clearer names for the four ways to connect, and a choice of how strict
  the rings count (easy, medium, hard) in games that use whole numbers.

## 1.1.0 – 2026-12-04

- Everything in English: interface, game names, guides and code comments.
- Game ids and files renamed: lockout, paint, conquest, callshot; themes classic, sun, mint.

## 1.0.0 – 2026-12-04

First public release.

- Ten game modes: 501, Lockout, Darts Golf, Finish Duel, Paint Battle, Conquest,
  Fight Club, Boccia, Tower Defence and Call Shot.
- Play by hand without a board, or with an Autodarts board: direct from Chrome or
  Edge, through a bookmark, or through an agent (PowerShell, shell, Python, or a
  Windows package with Python included).
- Online lobby with invite link and chat; the game state follows both players.
- Four colour themes, sounds, and settings for every mode.
- Server in one Python file with the standard library only; systemd unit and Docker
  setup included.
