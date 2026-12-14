
# Correo con Gmail API en Render Free

1. En [Google Cloud Console](https://console.cloud.google.com/) crea o selecciona
   un proyecto y habilita **Gmail API**.
2. Configura la pantalla de consentimiento OAuth para usuarios externos. En
   **Acceso a los datos**, añade el alcance
   `https://www.googleapis.com/auth/gmail.send`. Mientras esté en pruebas,
   agrega en **Público** la cuenta Gmail que enviará los correos como usuario de prueba.
3. En **Clientes**, crea un cliente OAuth de tipo aplicación web y agrega como
   URI de redirección autorizada `https://developers.google.com/oauthplayground`.
   Guarda el ID y el secreto de cliente de forma privada.
4. En [OAuth 2.0 Playground](https://developers.google.com/oauthplayground/),
   abre el engranaje, selecciona **Use your own OAuth credentials** e introduce
   el ID y secreto del cliente. Mantén **Access type: Offline**.
   En el paso 1 introduce el alcance `https://www.googleapis.com/auth/gmail.send`,
   pulsa **Authorize APIs** y autoriza con la cuenta Gmail remitente. En el paso 2,
   pulsa **Exchange authorization code for tokens** y guarda el refresh token.
5. En las variables de entorno del backend de Render configura:
   - `MAIL_PROVIDER=gmail`
   - `GMAIL_CLIENT_ID`: ID del cliente OAuth.
   - `GMAIL_CLIENT_SECRET`: secreto del cliente OAuth.
   - `GMAIL_REFRESH_TOKEN`: refresh token obtenido en el paso anterior.
   - `GMAIL_FROM`: por ejemplo `Cuts Barber <tu-cuenta@gmail.com>`, usando la
     cuenta que autorizaste o un alias configurado en esa cuenta.
   - `FRONTEND_URL`: URL pública de la página principal.
6. Despliega los cambios y prueba con un correo registrado. No publiques ni
   compartas los secretos o tokens.

Google limita el envío y puede revocar tokens. Si la aplicación OAuth externa
está en modo de prueba, el refresh token para Gmail puede caducar a los siete
días; para uso continuo consulta los requisitos de publicación y verificación
de Google. Los recordatorios y reactivaciones usan la misma cuenta Gmail.

Al desplegar la validación de sesiones vinculada a la contraseña, las sesiones
anteriores al cambio deben iniciar sesión nuevamente. Los cambios posteriores
de contraseña invalidan las demás sesiones y conservan la sesión que los hizo.

Las sesiones nuevas duran 30 días y se guardan en el almacenamiento local del
navegador; cerrar sesión las elimina de ese navegador. El correo se recuerda en
una cookie durante 30 días, sin guardar la contraseña. No se recomienda usar
esta función en dispositivos compartidos. Cerrar sesión no revoca copias del
token; cambiar la contraseña sí invalida las sesiones anteriores.

Las notificaciones requieren HTTPS, permiso del usuario y configuración Web
Push en el servidor. El navegador puede exigir instalar la aplicación en la
pantalla de inicio antes de permitirlas.

En Render se confía en un solo proxy inverso para aplicar límites por dirección.
Si se añade otro proxy delante del servicio, verifica la cadena de proxies y la
IP detectada antes de cambiar esta configuración.

## Alternativa: Resend


