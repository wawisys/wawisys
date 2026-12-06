# Postgres mit den Rollen für wawisys (init-roles.sh). Auf mittwald lassen sich keine einzelnen
# Dateien in Container einbinden – deshalb steckt das Init-Skript im Image.
FROM postgres:18-alpine
COPY init-roles.sh /docker-entrypoint-initdb.d/10-init-roles.sh
# Täglicher Dump für den Dienst `backup` (deploy/compose.mittwald.yml)
COPY backup.sh /usr/local/bin/wawisys-backup.sh
# Lizenzhinweise (THIRD-PARTY-NOTICES.md im Repo): PostgreSQL ist aus dem Quellcode gebaut, der Rest
# sind Alpine-Pakete. Standardtexte aus scripts/lizenztexte (benannter Build-Kontext „lizenztexte“,
# in der CI und in docker-compose.yml gesetzt)
COPY --from=lizenztexte . /usr/share/wawisys-lizenzen/lizenztexte/
RUN mkdir -p /usr/share/wawisys-lizenzen \
  && echo "PostgreSQL $(postgres --version | awk '{print $3}') – PostgreSQL License: https://www.postgresql.org/about/licence/" \
    > /usr/share/wawisys-lizenzen/postgresql.txt \
  && awk 'BEGIN{print "Alpine-Pakete (Name Version, Quellpaket, Lizenz) – Quellcode: https://gitlab.alpinelinux.org/alpine/aports, Lizenztexte: lizenztexte/\n"} /^P:/{p=substr($0,3)} /^V:/{v=substr($0,3)} /^o:/{o=substr($0,3)} /^L:/{l=substr($0,3)} /^$/{if(p)print p" "v", "o", "l; p=""} END{if(p)print p" "v", "o", "l}' \
    /lib/apk/db/installed > /usr/share/wawisys-lizenzen/alpine-pakete.txt
