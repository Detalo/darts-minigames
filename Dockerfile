# Darts Minigames: the server with nothing but the Python standard library.

# Optional: the ready-made Windows package for the agent. It carries the
# site's address inside, so it can only be built when that address is known:
#   docker compose build --build-arg AGENT_SERVER=https://darts.your.domain
# Without it the image has no package and the page simply does not offer it.
FROM python:3.12-alpine AS agent
ARG AGENT_SERVER=
WORKDIR /src
COPY agent ./agent
COPY tools ./tools
RUN if [ -n "$AGENT_SERVER" ]; then \
      apk add --no-cache curl >/dev/null && sh tools/build-windows-package.sh "$AGENT_SERVER"; \
    fi

FROM python:3.12-alpine
WORKDIR /app
COPY server.py ./
COPY static ./static
COPY --from=agent /src/agent ./agent

# No root inside the container. The server reads its files, opens one port
# and writes only to /data (the encrypted game history).
RUN adduser -D -H -s /sbin/nologin darts  && mkdir /data && chown darts:darts /data && chmod 700 /data
USER darts

ENV PORT=8080 PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 STATE_DIRECTORY=/data
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
CMD ["python", "server.py"]
