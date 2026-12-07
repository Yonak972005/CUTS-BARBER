self.addEventListener('install', (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
    let payload = {};
    try {
        const data = event.data ? event.data.json() : {};
        payload = data && typeof data === 'object' ? data : {};
    } catch (error) {
        console.error('El contenido push no es JSON válido:', error);
    }

    const title = typeof payload.title === 'string'
        ? payload.title
        : 'Recordatorio de Cuts Barber';
    const body = typeof payload.body === 'string'
        ? payload.body
        : 'Tienes una cita próxima en Cuts Barber.';
    const fallbackUrl = new URL('./index.html', self.registration.scope);
    let targetUrl = fallbackUrl;
    try {
        const candidateUrl = new URL(payload.url || fallbackUrl.href, self.registration.scope);
        if (candidateUrl.origin === self.location.origin) {
            targetUrl = candidateUrl;
        }
    } catch (error) {
        console.error('La URL de la notificación push no es válida:', error);
    }

    event.waitUntil(self.registration.showNotification(title, {
        body,
        icon: new URL('images/CUTSLOGO.jpeg', self.registration.scope).href,
        badge: new URL('images/CUTSLOGO.jpeg', self.registration.scope).href,
        data: { url: targetUrl.href },
        tag: typeof payload.tag === 'string'
            ? payload.tag
            : 'cutsbarber-appointment-reminder',
        renotify: false
    }));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const targetUrl = event.notification.data?.url ||
        new URL('./index.html', self.registration.scope).href;
    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
            for (const client of clients) {
                if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
                    return client.navigate(targetUrl).then((navigatedClient) =>
                        (navigatedClient || client).focus()
                    );
                }
            }
            return self.clients.openWindow(targetUrl);
        })
    );
});
