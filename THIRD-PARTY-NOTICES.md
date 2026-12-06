# Software Dritter

wawisys steht unter der [AGPL-3.0](LICENSE). Die Images unter `ghcr.io/wawisys` enthalten außerdem
Software Dritter mit eigenen Lizenzen. Die vollständigen Hinweise mit allen Lizenztexten liegen in
jedem Image und werden beim Bauen aus genau dem ausgelieferten Stand erzeugt
([scripts/drittlizenzen.mjs](scripts/drittlizenzen.mjs)).

| Image                                  | Ordner                         | Inhalt                                                                                                                                                                                          |
| -------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `wawisys-admin`, `-storefront`, `-web` | `/app/LIZENZEN/`               | `THIRD-PARTY-NOTICES.txt` (npm-Pakete der App mit Lizenztexten), `node-basis.txt` (Node.js, npm, corepack), `alpine-pakete.txt`, `lizenztexte/` (GPL, LGPL, MPL, Apache), `LICENSE-wawisys.txt` |
| `wawisys-db`                           | `/usr/share/wawisys-lizenzen/` | `postgresql.txt`, `alpine-pakete.txt`, `lizenztexte/`                                                                                                                                           |

Ansehen, z. B. für den Admin:

```sh
docker run --rm --entrypoint cat ghcr.io/wawisys/wawisys-admin:v0.1.1 /app/LIZENZEN/THIRD-PARTY-NOTICES.txt
```

## Bestandteile unter GPL und LGPL

- **libvips** und die mit ihm gebündelten Bibliotheken (über das Bildmodul `sharp`, Paket
  `@img/sharp-libvips-*`, LGPL-3.0-or-later). Admin und Shop laden sie als eigenständige
  Programmbibliothek. Versionen stehen in `THIRD-PARTY-NOTICES.txt`; Quellcode und Build-Skripte:
  [lovell/sharp-libvips](https://github.com/lovell/sharp-libvips) unter dem Tag der Paketversion,
  Lizenzen der gebündelten Bibliotheken dort in `THIRD-PARTY-NOTICES.md`.
- **Alpine Linux** (Basis aller Images), u. a. BusyBox (GPL-2.0-only) und weitere Pakete unter GPL
  und LGPL. Liste mit Versionen in `alpine-pakete.txt`; Quellcode: [Alpine aports](https://gitlab.alpinelinux.org/alpine/aports)
  unter dem Branch der Alpine-Version.

## Schriftliches Angebot für den Quellcode

Für die Bestandteile unter GPL und LGPL in den Images unter `ghcr.io/wawisys` stellen wir auf
Anfrage den vollständigen entsprechenden Quellcode bereit – für jede veröffentlichte Version,
mindestens drei Jahre ab ihrer Veröffentlichung, zu nicht mehr als den Kosten der Bereitstellung.
Anfrage mit Image und Version (z. B. `wawisys-admin:v0.1.1`) an:

Studio Luy UG (haftungsbeschränkt), Norderreihe 21, 22767 Hamburg – hello@wawisys.com

## Schriftart

Geist (Vercel) unter der SIL Open Font License 1.1, beim Bauen über `next/font` eingebunden.
