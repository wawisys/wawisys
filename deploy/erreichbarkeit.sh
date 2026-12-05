#!/bin/bash
# wawisys – Erreichbarkeit von außen (mittwald-Cronjob, alle 5 Minuten).
# Läuft auf einem anderen Server als wawisys, damit ein Ausfall nicht von wawisys selbst gemeldet
# werden muss; eigene Merkdatei und eigenes Log.
# Aufruf: wawisys-erreichbarkeit.sh <url> [<url> …]
# Exit 1 = mittwald mailt die Ausgabe an die Adresse des Cronjobs. Gemeldet wird beim ersten
# Fehler und danach höchstens stündlich. Ein Fehler zählt erst, wenn er nach 30 s noch besteht.
ADRESSEN=("$@")
MERKER="$HOME/.wawisys-erreichbarkeit-gemeldet"
LOG="$HOME/wawisys-erreichbarkeit.log"

pruefe() {
  local kaputt=()
  for u in "${ADRESSEN[@]}"; do
    c=$(curl -s -o /dev/null -m 20 -w '%{http_code}' "$u")
    [ "$c" = "200" ] || kaputt+=("$u antwortet $c")
  done
  printf '%s\n' "${kaputt[@]}"
}

befund=$(pruefe)
if [ -n "$befund" ]; then
  sleep 30
  befund=$(pruefe)
fi

if [ -z "$befund" ]; then
  if [ -f "$MERKER" ]; then
    rm -f "$MERKER"
    echo "$(date '+%F %T') wieder erreichbar" >> "$LOG"
  fi
  exit 0
fi

echo "$(date '+%F %T') $befund" >> "$LOG"
if [ -f "$MERKER" ] && [ -z "$(find "$MERKER" -mmin +60)" ]; then
  exit 0
fi
touch "$MERKER"
echo "wawisys nicht erreichbar:"
echo "$befund"
P="${WAWISYS_MW_PROJECT:-<projekt>}"
echo "Container: mw container list -p $P · Logs: mw container logs <id> -p $P"
echo "Neustart: mw container recreate <id> -p $P (docs/DEPLOYMENT.md im Repo wawisys)"
exit 1
