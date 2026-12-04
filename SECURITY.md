# Security and privacy

## Reporting a vulnerability

Please do not open a public issue. Use **Report a vulnerability** on the
repository's Security tab, which reaches the maintainer privately.

## What the server keeps

- **Encrypted game history on disk** - the only thing the server writes. The
  browser creates a random backup code (130 bits) and keeps it in `localStorage`;
  from it, it derives an id and an AES-GCM key, and encrypts the history (names,
  games, scores) before sending it. The server stores one opaque blob per id
  (`<64 hex characters>.bin`) and cannot read names or games; it only sees how
  many blobs there are, how large they are and when they change. Whoever has the
  code can fetch and overwrite that history - treat it like a password. Limit:
  the page itself comes from this server, so this protects against someone
  reading the files, not against an operator who serves modified code.
  - Where: `$STATE_DIRECTORY/history` (systemd: `/var/lib/darts-minigames/history`;
    Docker: the `history` volume at `/data/history`), otherwise `data/history` next
    to `server.py`.
  - Limits: 768 KB per blob, 5000 blobs in total (after that new ids get
    `507`, existing ones can still be updated), 0.5 writes per second per address
    (bursts of 10). A write must name the version it replaces, or it is refused
    with `409`, so two devices cannot silently overwrite each other.
  - Kept: **until an operator deletes it.** There is no expiry and no way for a
    player to delete a blob through the server.
  - Delete: remove the files (one blob or the whole `history` folder) while the
    server is stopped; see [deploy/README.md](deploy/README.md). There is no
    database beyond these files.
- **Lobbies and chat** live in memory only. Each lobby keeps its latest game state
  and its last 40 chat lines (400 characters each) for players who reload the page.
  A lobby with no one connected is deleted after 30 minutes, and everything is gone
  when the server restarts.
- **Agents** report the board's state. It is kept in memory, counts as offline
  after 30 seconds without a report and is deleted after 10 minutes.
- **Lobby identities:** each browser tab makes a random secret key and keeps it in
  `sessionStorage`. It is sent with every lobby message; the server derives the
  sender's public ID from it and never stores or forwards the key itself. Nobody can
  send in someone else's name, and only the host can hand out the seats.
- **No accounts, no cookies, no tracking, no third-party requests.** The lobby or
  agent code is the only key, so share it only with the people you play with.

## What the server logs

Each request is written to standard error with the client's IP address and the
request line. The request line can contain a lobby or agent code. Under systemd this
ends up in the journal; keep or rotate it like any other web server log.

## What the browser keeps

Player names, settings, the chosen board connection and the current lobby are stored
in the browser's `localStorage` and `sessionStorage`, together with the history's
backup code and an unencrypted copy of the history itself. They never leave the browser
except as part of the game itself (names are shown to the other players online) and as
the encrypted history described above.

## Built-in limits

The server limits request size (64 KB, history uploads 768 KB), rooms (200), live streams (120, 8 per room)
and requests per address (20 per second; history writes 0.5 per second). Behind a reverse proxy, set
`TRUSTED_PROXIES` to the proxy's address, or all visitors share one limit. See
[deploy/README.md](deploy/README.md).
