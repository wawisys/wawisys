#!/usr/bin/env bash
# Legt die Labels aus .github/labels.json an oder aktualisiert sie (braucht gh mit Schreibrecht).
# Die Release-Notes (.github/release-drafter.yml) gruppieren nach diesen Labels.
# Aufruf: scripts/github-labels.sh [owner/repo]   (Standard: wawisys/wawisys)
set -euo pipefail
repo="${1:-wawisys/wawisys}"
cd "$(dirname "$0")/.."
node -e '
for (const l of require("./.github/labels.json"))
  console.log([encodeURIComponent(l.name), l.name, l.color, l.description].join("\t"));
' | while IFS=$'\t' read -r enc name color desc; do
  if gh api "repos/$repo/labels/$enc" >/dev/null 2>&1; then
    gh api -X PATCH "repos/$repo/labels/$enc" -f color="$color" -f description="$desc" >/dev/null
    echo "aktualisiert: $name"
  else
    gh api -X POST "repos/$repo/labels" -f name="$name" -f color="$color" -f description="$desc" >/dev/null
    echo "angelegt:     $name"
  fi
done
