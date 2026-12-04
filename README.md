# Darts Minigames

**30 darts games in the browser, with an [Autodarts](https://autodarts.io) board or just your mouse.**

![Paint Battle in progress](docs/images/game.png)

Play a straight 501, or paint the board in your colour, drop blocks, fight off
zombies and race horses. One to four players at one board, or online with friends.

## The games

| | |
|---|---|
| **Classic games** | 501 · Lockout · Darts Golf · Finish Duel · High Score · Halve It · Around the Clock · Shanghai |
| **Mini-games** | Paint Battle · Conquest · Fight Club · Boccia · Call Shot · Campaign · Vault |
| **Table games** | Four in a Row · Tic-Tac-Toe · Billiards · Snooker · Ladders · Quiz Pot · Horse Race · Tug of War · Test Match |
| **Arcade** | Tower Defence · Block Party · Zombies · Kaiju · Bubbles · Bomb |

Every game explains its rules in the app, and most let you set the length and
difficulty before you start.

## Play in a minute

1. Start the server: `python3 server.py` (Python 3.9 or newer, nothing to install),
   or with Docker: `docker compose up -d`
2. Open http://localhost:8080
3. Pick a game and click your darts onto the board, or connect your Autodarts
   board under **Board**.

## Good to know

- **Tiny:** one Python file with the standard library, plain JavaScript, no build step.
- **Four ways to the board:** by hand, direct from Chrome or Edge, a bookmark, or a
  small agent for Windows, macOS and Linux.
- **Online lobby:** up to four players, an invite link and a chat. The score follows
  everyone live.
- **Statistics:** every finished game lands in your history. It is encrypted in your
  browser before it reaches the server, and a code or QR code takes it to another device.
- **Your look:** four colour themes, sounds, and a switch for less motion.

## More

- [Connect a board](docs/CONNECTING.md)
- [Host it for others](deploy/README.md)
- [How it works and how to add a game](docs/DEVELOPMENT.md)
- [Privacy and security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

Licence: [MIT](LICENSE). Not affiliated
with Autodarts.
