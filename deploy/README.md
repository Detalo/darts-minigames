# Server unter Linux als Dienst betreiben

`darts-minigames.service` startet `server.py` als systemd-Dienst unter einem eigenen
Benutzer ohne Rechte, scharf gehaertet (nur lesen, nur einen Port oeffnen).

    sudo useradd --system --no-create-home darts-minigames
    sudo mkdir -p /opt/darts-minigames && sudo cp -a . /opt/darts-minigames/
    sudo chown -R root:darts-minigames /opt/darts-minigames && sudo chmod -R o-rwx /opt/darts-minigames
    sudo cp /opt/darts-minigames/deploy/darts-minigames.service /etc/systemd/system/
    sudo systemctl daemon-reload && sudo systemctl enable --now darts-minigames

Danach lauscht der Server auf Port 8080. Davor gehoert ein Reverse-Proxy mit
TLS (Beispiel fuer nginx in `../docs/ANBINDUNG.md`, Abschnitt „Fuer den Betreiber").

- `TRUSTED_PROXIES` in der Unit: die IP des Proxys. Sonst sieht die
  Ratenbegrenzung alle Besucher als einen.
- Die eigene Adresse muss nirgends eingetragen werden: der Server ersetzt die
  Platzhalter-Adresse `https://darts.example.org` in den Agenten-Downloads
  beim Ausliefern durch die Adresse, unter der er aufgerufen wird.

Das Windows-Paket fuer den Agenten baut `../tools/build-windows-paket.sh
https://deine-adresse` einmal auf dem Server; es landet in `agent/`.

Mit Docker statt systemd: `docker compose up -d` im Hauptordner (siehe `../compose.yaml`).
