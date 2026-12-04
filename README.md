# Darts Minigames

**Ten darts games in the browser, with an [Autodarts](https://autodarts.io) board or just your mouse.**

![Paint Battle in progress](docs/images/game.png)

Play a straight 501, or paint the board in your colour, defend a castle and roll
for the jack. Two players at one board, or online against a friend.

## The games

| | Game | What happens |
|---|---|---|
| **Classics** | 501 | Bull off, then count down from 501. |
| | Lockout | 501 with a twist: each round one number is drawn and blocked. |
| | Darts Golf | 18 holes, hole N is number N. Fewest points wins. |
| | Finish Duel | Same score left, one visit each to check out. The closer you get, the more points. |
| **Mini-games** | Paint Battle | Every dart splashes paint. Most of the board in your colour wins. |
| | Conquest | Each spot on the board belongs to the nearest dart. Hold the most ground. |
| | Fight Club | Two fields each: hit theirs to take a life, hit yours to heal. |
| | Boccia | Ten rounds. Every ball closer to the jack than their best one scores. |
| | Tower Defence | The bull is your castle. Enemies march in over the numbers. |
| | Call Shot | Your first dart is the call, the next ones must hit the same field. Hit fields burn out. |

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
- **Online lobby:** send an invite link and chat. The score follows both players live.
- **Your look:** four colour themes, sounds, and a switch for less motion.

## More

- [Connect a board](docs/CONNECTING.md)
- [Host it for others](deploy/README.md)
- [How it works and how to add a game](docs/DEVELOPMENT.md)
- [Privacy and security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

Licence: [MIT](LICENSE). Not affiliated
with Autodarts.
