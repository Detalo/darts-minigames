# Darts Minigames

**30 darts games in the browser, with an [Autodarts](https://autodarts.io) board or just your mouse.**

![Paint Battle in progress](docs/images/game.png)

Play a straight 501, or paint the board in your colour, drop blocks, fight off
zombies and race horses. One to four players at one board, or online with friends.

**[See all 30 games on the project page →](https://detalo.github.io/darts-minigames/)**

## The games

| | |
|---|---|
| **Classic games** | 501 · Lockout · Darts Golf · Finish Duel · High Score · Halve It · Around the Clock · Shanghai |
| **Mini-games** | Paint Battle · Conquest · Fight Club · Boccia · Call Shot · Campaign · Vault |
| **Table games** | Four in a Row · Tic-Tac-Toe · Billiards · Snooker · Ladders · Quiz Pot · Horse Race · Tug of War · Test Match |
| **Arcade** | Tower Defence · Block Party · Zombies · Kaiju · Bubbles · Bomb |

| | | |
|---|---|---|
| ![Four in a Row](docs/images/games/connect4.jpg) | ![Snooker](docs/images/games/snooker.jpg) | ![Zombies](docs/images/games/zombies.jpg) |
| **Four in a Row:** every dart drops a disc, four in a row wins. | **Snooker:** a red first, then a colour, then clear yellow to black. | **Zombies:** hit their target before they reach your base. |

Every game explains its rules in the app, and most let you set the length and
difficulty before you start.

## Which way is yours?

Darts Minigames is a small server that you run yourself, and a web page that it
serves. Where the server runs decides what you have to do. Pick the case that fits:

### A · Just try it, no board

1. Get the code: [download the latest release](https://github.com/Detalo/darts-minigames/releases/latest)
   and unpack it, or `git clone https://github.com/Detalo/darts-minigames.git`.
2. Start the server in that folder: `python3 server.py`.
   It needs Python 3.9 or newer and nothing else. macOS and Linux have it. On Windows,
   install it from [python.org](https://www.python.org/downloads/), or use Docker:
   `docker compose up -d`.
3. Open http://localhost:8080, pick a game and click your darts onto the board.
   **Next** ends the visit.

### B · At home, with your Autodarts board

Same as A, on any computer in your home network. Then:

1. Open the page on the device you play on: http://localhost:8080 on the computer
   itself, or `http://<that computer's address>:8080` on a tablet or another computer
   in the same network.
2. Click **Board**, choose **Direct – board on the same Wi-Fi**, enter your Board
   Manager's address (the one you open the Board Manager with, e.g. `192.168.0.10:3180`)
   and click **Connect**.

That's all: because the page and the board are both on your home network, the browser
talks to the board directly. No agent, no script, no certificate.

### C · Host it for friends on the internet

One person runs the server behind https on a domain
([deploy/README.md](deploy/README.md): systemd or Docker, plus a reverse proxy). Everyone
else only opens that address. Each player with a board connects it once with one of
four ways, all described in [Connecting a board](docs/CONNECTING.md): direct from
Chrome or Edge, a bookmark, or a small agent for Windows, macOS and Linux.
Players without a board play by hand.

## Good to know

- **Tiny:** one Python file with the standard library, plain JavaScript, no build step.
- **Online lobby:** up to four players, an invite link and a chat. The score follows
  everyone live. In case B this works only inside your home network; to play with
  friends elsewhere, use case C.
- **Statistics:** every finished game lands in your history. It is encrypted in your
  browser before it reaches the server, and a code or QR code takes it to another device.
- **Made for a screen next to the board:** the screen stays on while a game is open,
  one tap goes full screen, and the page installs as an app ("Install app" in Chrome
  and Edge, "Add to Home Screen" on a phone or tablet).
- **Your look:** four colour themes, sounds, and a switch for less motion.

## More

- [Connect a board](docs/CONNECTING.md): every way, step by step, with troubleshooting
- [Host it for others](deploy/README.md)
- [How it works and how to add a game](docs/DEVELOPMENT.md)
- [Privacy and security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)
- Found a bug or have an idea: [open an issue](https://github.com/Detalo/darts-minigames/issues/new/choose)

Licence: [MIT](LICENSE). Not affiliated
with Autodarts.
