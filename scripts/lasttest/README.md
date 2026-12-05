# Lasttest der Storefront

Lokal, gegen eine eigene Datenbank `wawisys_last` – nie gegen live. Braucht Docker (Postgres
aus `docker-compose.yml`) und [k6](https://k6.io) (`brew install k6`).

```sh
scripts/lasttest/db.sh                         # Datenbank anlegen und migrieren
node scripts/lasttest/daten.mjs 1000 20        # 1000 Shops à 20 Artikel + „last-heiss“ (≈ 1,5 min)
pnpm --filter @wawisys/storefront build        # Produktions-Build (standalone)
node scripts/lasttest/start.mjs MODE=alle STUFEN=8,16,24,32
node scripts/lasttest/start.mjs MODE=heiss     # Überverkauf: 200 Käufer auf 50 Stück
scripts/lasttest/db.sh --weg                   # aufräumen
```

`start.mjs` startet den Shop auf Port 3201, liest die IDs der Server-Aktionen aus dem Build und
ruft `k6.js` auf. Ein Besuch ist Start → Liste → Produkt; jeder zehnte legt in den Warenkorb und
bestellt per Vorkasse. `MODE=einer` lässt alles auf einen Shop laufen, `STUFEN` hält je Wert eine
Minute lang so viele Besuche pro Sekunde. Lastgenerator und Shop teilen sich den Rechner – die
Zahlen sind Größenordnungen, keine Zusage für den Server bei mittwald.

## Ergebnisse

29.10.2026, MacBook (Intel i7-9750H, 6 Kerne), ein Shop-Prozess, 1000 Shops:

| Stand                         | ruhig bis    | Seiten p95 | Bestellung p95 | Grenze        |
| ----------------------------- | ------------ | ---------- | -------------- | ------------- |
| mit `inlineCss`               | 16 Besuche/s | 59 ms      | 138 ms         | ≈ 55 Seiten/s |
| ohne, Daten einmal je Anfrage | 24 Besuche/s | 87 ms      | 190 ms         | ≈ 84 Seiten/s |

- Ein Shop oder 1000 Shops verteilt: kein Unterschied.
- Über der Grenze stauen sich die Anfragen (Antworten 4–40 s), Fehler gibt es keine.
- Datenbank: eine Produktseite ≈ 27 kleine Abfragen, ≈ 1 ms. Engpass ist die Rechenzeit des
  Node-Prozesses (React-Rendering).
- Überverkauf: 200 Käufer gleichzeitig auf 50 Stück → genau 50 Bestellungen, Bestand 0.
