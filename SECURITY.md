# Security and privacy

## Reporting a vulnerability

Please do not open a public issue. Use **Report a vulnerability** on the
repository's Security tab, which reaches the maintainer privately.

## What the server keeps

- **Nothing on disk.** The server writes no files and has no database.
- **Lobbies and chat** live in memory only. Each lobby keeps its latest game state
  and its last 40 chat lines (400 characters each) for players who reload the page.
  A lobby with no one connected is deleted after 30 minutes, and everything is gone
  when the server restarts.
- **Agents** report the board's state. It is kept in memory, counts as offline
  after 30 seconds without a report and is deleted after 10 minutes.
- **No accounts, no cookies, no tracking, no third-party requests.** The lobby or
  agent code is the only key, so share it only with the people you play with.

## What the server logs

Each request is written to standard error with the client's IP address and the
request line. The request line can contain a lobby or agent code. Under systemd this
ends up in the journal; keep or rotate it like any other web server log.

## What the browser keeps

Player names, settings, the chosen board connection and the current lobby are stored
in the browser's `localStorage` and `sessionStorage`. They never leave the browser
except as part of the game itself (names are shown to the other player online).

## Built-in limits

The server limits request size (64 KB), rooms (200), live streams (120, 8 per room)
and requests per address (20 per second). Behind a reverse proxy, set
`TRUSTED_PROXIES` to the proxy's address, or all visitors share one limit. See
[deploy/README.md](deploy/README.md).
