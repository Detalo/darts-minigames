# Darts Minigames: the server with nothing but the Python standard library.
FROM python:3.12-alpine

WORKDIR /app
COPY server.py ./
COPY static ./static
COPY agent ./agent

# No root inside the container; the server only reads files and opens one port.
RUN adduser -D -H -s /sbin/nologin darts
USER darts

ENV PORT=8080 PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
CMD ["python", "server.py"]
