/*
 * wawisys App-Brücke (Sprint F2). Auf der Seite einer App einbinden, die in der Verwaltung läuft:
 *   <script src="https://app.wawisys.com/app-bridge.js"></script>
 * Danach gibt es window.wawisys. Anleitung: docs/EIGENE-APPS.md im Repo wawisys/wawisys.
 */
(function () {
  "use strict";
  var script = document.currentScript;
  if (!script || !script.src || window.parent === window) return;
  var host = new URL(script.src).origin;
  var waiting = {};
  var count = 0;

  function call(type, values) {
    return new Promise(function (resolve, reject) {
      var id = String(++count);
      waiting[id] = { resolve: resolve, reject: reject };
      window.parent.postMessage(
        Object.assign({}, values, { wawisys: 1, id: id, type: type }),
        host,
      );
    });
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (event.source !== window.parent || event.origin !== host) return;
    if (!data || data.wawisys !== 1 || !waiting[data.id]) return;
    var open = waiting[data.id];
    delete waiting[data.id];
    if (data.ok) open.resolve(data.result);
    else open.reject(new Error(data.error));
  });

  function resize(height) {
    return call("resize", {
      height: height || Math.ceil(document.documentElement.getBoundingClientRect().height),
    });
  }

  window.wawisys = {
    /** Neuer Ausweis (JWT, 60 Sekunden gültig) – vor jedem Aufruf des eigenen Servers holen */
    token: function () {
      return call("token");
    },
    /** Seite der Verwaltung öffnen, z. B. "/bestellungen" */
    navigate: function (path) {
      return call("navigate", { path: String(path) });
    },
    /** Hinweis über der Seite; tone: "success", "danger" oder "info" */
    toast: function (message, tone) {
      return call("toast", { message: String(message), tone: tone || "info" });
    },
    /** Rückfrage; liefert true oder false */
    confirm: function (message) {
      return call("confirm", { message: String(message) });
    },
    /** Höhe des Rahmens; ohne Angabe die Höhe des Inhalts */
    resize: resize,
  };

  // Der Rahmen wächst mit dem Inhalt
  if (window.ResizeObserver)
    new ResizeObserver(function () {
      resize().catch(function () {});
    }).observe(document.documentElement);
})();
