# Postgres mit den Rollen für wawisys (init-roles.sh). Auf mittwald lassen sich keine einzelnen
# Dateien in Container einbinden – deshalb steckt das Init-Skript im Image.
FROM postgres:18-alpine
COPY init-roles.sh /docker-entrypoint-initdb.d/10-init-roles.sh
# Täglicher Dump für den Dienst `backup` (deploy/compose.mittwald.yml)
COPY backup.sh /usr/local/bin/wawisys-backup.sh
