// Service worker de l'espace staff : notifications (nouveaux dossiers du tournoi).
self.addEventListener("push", event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(d.title || "Fiveur Staff", {
    body: d.body || "",
    icon: "/images/parents-icon-192.png",
    badge: "/images/parents-icon-192.png",
    data: { url: d.url || "/staff/tournoi-u13" },
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/staff/tournoi-u13";
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(fenetres => {
    for (const f of fenetres) if (f.url.includes("/staff") && "focus" in f) { f.navigate(url); return f.focus(); }
    return clients.openWindow(url);
  }));
});
