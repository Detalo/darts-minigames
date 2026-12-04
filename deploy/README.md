# Running the server as a Linux service

`darts-minigames.service` starts `server.py` as a systemd service under its own
unprivileged user, tightly hardened (read-only except for its history folder,
may only open one port).

    sudo useradd --system --no-create-home darts-minigames
    sudo mkdir -p /opt/darts-minigames && sudo cp -a . /opt/darts-minigames/
    sudo chown -R root:darts-minigames /opt/darts-minigames && sudo chmod -R o-rwx /opt/darts-minigames
    sudo cp /opt/darts-minigames/deploy/darts-minigames.service /etc/systemd/system/
    sudo systemctl daemon-reload && sudo systemctl enable --now darts-minigames

The server then listens on port 8080. Put a reverse proxy with TLS in front of
it (nginx example in `../docs/CONNECTING.md`, section "For the operator").

- `TRUSTED_PROXIES` in the unit: the proxy's IP. Otherwise rate limiting
  sees all visitors as one.
- Your own address does not need to be entered anywhere: when serving the
  agent downloads, the server replaces the placeholder address
  `https://darts.example.org` with the address it is called under.

Build the Windows package for the agent once on the server with
`../tools/build-windows-package.sh https://your-address`; it lands in `agent/`.

## Game history

The browser encrypts each player's history and the server stores it as one
file per device: `/var/lib/darts-minigames/history/<id>.bin` (systemd's
`StateDirectory`). The server cannot read it. Nothing expires on its own.

- Back up: copy the folder, e.g.
  `sudo tar -czf darts-history.tgz -C /var/lib/darts-minigames history`.
  Restore it the same way, owned by `darts-minigames`.
- Delete everything: `sudo systemctl stop darts-minigames`,
  `sudo rm -rf /var/lib/darts-minigames/history`, start it again. Players
  whose browser still holds the history upload it again on their next game.

With Docker the folder is `/data/history` in the named volume `history`
(`docker compose down -v` deletes it; back up with
`docker run --rm -v <project>_history:/data -v "$PWD":/backup alpine tar -czf /backup/darts-history.tgz -C /data history`).
Without either, the server uses `data/history` next to `server.py`.

With Docker instead of systemd: `docker compose up -d` in the main folder (see `../compose.yaml`).
