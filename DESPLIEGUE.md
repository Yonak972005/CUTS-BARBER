
# Correo en Render

El plan gratuito de Render bloquea los puertos SMTP habituales. Para enviar
correos por HTTPS, configura estas variables en Environment del servicio:

- `MAIL_PROVIDER`: `resend`
- `RESEND_API_KEY`: clave API de Resend (no la publiques ni la subas al repositorio)
- `RESEND_FROM`: remitente de un dominio verificado en Resend, por ejemplo
  `Cuts Barber <noreply@tudominio.com>`
- `FRONTEND_URL`: URL pública de la página principal, donde se abrirán los enlaces
  de recuperación.

Guarda las variables y despliega la versión actualizada del backend. El remitente
de prueba de Resend puede tener restricciones de destinatarios; para enviar a
clientes se necesita un dominio verificado. Comprueba también `FRONTEND_ORIGINS`
y aplica las migraciones de la base de datos.

Para conservar SMTP, configura `MAIL_PROVIDER=smtp` (o déjala sin definir) y
establece las variables `SMTP_*` indicadas en `Barberia/backend/.env.example`.
