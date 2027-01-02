# Eigene Apps – Anleitung für Entwickler

Mit einer eigenen App verbindest du dein Programm mit der Firma deines Kunden in wawisys. Der Kunde
sieht die verlangten Rechte, stimmt zu und kann den Zugang jederzeit beenden. Ein API-Schlüssel muss
dafür nicht verschickt werden.

- Eigene Apps gibt es ab dem Tarif Shop, auf beiden Seiten: beim Entwickler und beim Kunden.
- wawisys prüft eigene Apps nicht. Das steht auch auf der Seite, auf der der Kunde zustimmt.
- Eine App gilt für deine eigene Firma (zum Testen) und **eine** weitere. Die erste fremde Firma, die
  zustimmt, bindet die App an sich.

## 1. App anlegen

Einstellungen → Apps → „Eigene Apps“ → „Neue App“. Nötig sind Name, Weiterleitungs-Adresse und
mindestens ein Recht. Sieht die App Kundendaten, sind auch eine Webhook-Adresse und die Adresse der
Datenschutzerklärung Pflicht.

Du bekommst eine Client-ID (`wwc_…`) und ein Client-Geheimnis (`wwcs_…`). Das Geheimnis wird nur
einmal angezeigt und gehört auf deinen Server, nie in eine Webseite oder Handy-App.

## 2. Zustimmung einholen

Leite die Person im Browser hierhin:

```
https://app.wawisys.com/app-verbinden?client_id=wwc_…&state=ZUFALLSWERT
```

| Parameter               | Pflicht   | Bedeutung                                                      |
| ----------------------- | --------- | -------------------------------------------------------------- |
| `client_id`             | ja        | Client-ID der App                                              |
| `state`                 | empfohlen | Zufallswert, kommt unverändert zurück. Schützt vor CSRF        |
| `redirect_uri`          | nein      | Muss genau der hinterlegten Weiterleitungs-Adresse entsprechen |
| `code_challenge`        | nein      | PKCE, nur mit `code_challenge_method=S256`                     |
| `code_challenge_method` | nein      | `S256`                                                         |

Nach der Zustimmung geht es zurück an deine Weiterleitungs-Adresse mit `code` und `state`. Lehnt die
Person ab, kommt `error=access_denied`. Öffnet der Kunde den Installationslink direkt, fehlt `state`.
Nimm den Code dann nur an, wenn du diese Verbindung erwartest.

## 3. Code gegen Zugang tauschen

Der Code gilt 5 Minuten und einmal. Der Aufruf kommt von deinem Server:

```bash
curl https://app.wawisys.com/api/apps/token \
  -d grant_type=authorization_code \
  -d client_id=wwc_… -d client_secret=wwcs_… -d code=wwac_…
```

Mit PKCE kommt `code_verifier` dazu. Client-ID und Geheimnis gehen auch per Basic-Anmeldung.

```json
{
  "access_token": "wwa_…",
  "token_type": "Bearer",
  "scope": "products:read customers:read",
  "installation_id": "…",
  "tenant": { "id": "…", "name": "Beispiel GmbH" },
  "api_url": "https://app.wawisys.com/api/v1",
  "webhook_secret": "whsec_…"
}
```

Der Zugang läuft nicht ab. Er endet, wenn der Kunde die App entfernt, du sie löschst oder der Kunde
neu zustimmt (dann gilt der neue). `webhook_secret` gibt es nur mit Webhook-Adresse, und nur in
dieser Antwort. Speichere beides verschlüsselt.

Fehler kommen nach RFC 6749 als `{"error": "invalid_grant", …}`. Höchstens 30 Aufrufe pro Minute und
IP-Adresse.

## 4. REST-API aufrufen

```bash
curl https://app.wawisys.com/api/v1/products -H "Authorization: Bearer wwa_…"
```

Alle Endpunkte beschreibt <https://app.wawisys.com/api/v1/openapi.json>. Es gelten 120 Anfragen pro
Minute und Verbindung. Antworten, die du behandeln solltest:

- `401`: Die App ist nicht mehr verbunden.
- `403` mit `plan_required`: Der Tarif des Kunden enthält die Schnittstelle nicht.
- `403` mit `forbidden`: Dieses Recht hat die App nicht.
- `429`: Zu viele Anfragen, siehe `Retry-After`.

## 5. Webhooks

Die App bekommt die gewählten Ereignisse als POST mit JSON. Prüfe immer die Signatur:

`X-Wawisys-Signature: t=<sekunden>,v1=<hex>` ist ein HMAC-SHA256 über `<t>.<body>` mit
`webhook_secret`. Verwirf Meldungen, die älter als 5 Minuten sind. Antworte mit 2xx innerhalb von 10
Sekunden, sonst folgen Wiederholungen nach 1 Min., 5 Min., 30 Min., 2 Std. und 12 Std. mit
derselben `id`.

Diese Meldungen kommen ohne Auswahl, und du musst sie umsetzen:

| Ereignis          | Inhalt                           | Was die App tun muss                                                |
| ----------------- | -------------------------------- | ------------------------------------------------------------------- |
| `customer.redact` | `customer_id`, `customer_number` | Gespeicherte Daten dieses Kunden löschen (nur Apps mit Kundendaten) |
| `app.uninstalled` | `installation_id`, `tenant_id`   | Zugang verwerfen und alle Daten dieser Firma löschen                |

Löschst du die App selbst, kommt keine Meldung mehr. Lösche die Daten dann von dir aus.

## Rechte oder Adressen ändern

Änderungen gelten für eine verbundene Firma erst, wenn sie über den Installationslink neu zustimmt.
Ein neues Client-Geheimnis gilt sofort, der Zugang bleibt bestehen.

## Datenschutz

Sieht die App Kundendaten, verarbeitest du sie im Auftrag des Händlers. Schließt dafür einen Vertrag
zur Auftragsverarbeitung.
