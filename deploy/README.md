# Running the server as a Linux service

`darts-minigames.service` starts `server.py` as a systemd service under its own
unprivileged user, tightly hardened (read-only, may only open one port).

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

With Docker instead of systemd: `docker compose up -d` in the main folder (see `../compose.yaml`).
