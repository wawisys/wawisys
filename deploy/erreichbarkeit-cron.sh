#!/bin/bash
# Hülle für den mittwald-Cronjob „wawisys – Erreichbarkeit“ (Cronjobs kennen keine Argumente).
# Liegt auf dem Überwachungs-Server als ~/html/wawisys-erreichbarkeit-cron.sh.
exec "$HOME/html/wawisys-erreichbarkeit.sh" \
  https://app.wawisys.com/health \
  https://demo.wawisys.com/health \
  https://demo.wawisys.com/
