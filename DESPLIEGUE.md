# Despliegue de Cuts Barber

## Vercel (sitio web)

1. Importa el repositorio en Vercel. `vercel.json` publica `Barberia/Fronted` sin paso de compilación.
2. En el proyecto, abre **Analytics** y pulsa **Enable**. Haz un nuevo despliegue; luego de recibir visitas, las estadísticas aparecen en **Analytics**.
3. La medición está puesta únicamente en la página pública (`index.html`), no en los paneles de administración y barbero.
4. Copia la URL real de la API de Render en `Barberia/Fronted/api-config.js` si Render no asignó `https://cuts-barber-api.onrender.com`.

## Render (API)

1. En Render, crea un **Blueprint** desde este repositorio y selecciona `render.yaml`.
2. Configura los valores marcados `sync: false` en Render. No guardes credenciales en el repositorio.
3. `DB_HOST`, `DB_USER`, `DB_PASSWORD` y `DB_NAME` deben venir de TiDB Cloud. Este Blueprint no crea una base de datos: Render solo administra PostgreSQL y el backend usa MySQL compatible.
4. En TiDB Cloud, habilita un endpoint público o privado accesible desde Render y permite las IP de salida que Render muestra para el servicio. Usa el endpoint y usuario exactos de la opción **Connect**; en Starter/Essential el usuario puede incluir un prefijo de cuenta/cluster.
5. El puerto está configurado en `4000` y TLS está activado. Starter/Essential usan certificados públicos; deja `DB_SSL_CA` vacío salvo que tu conexión TiDB requiera una CA. Si necesitas una CA, pégala en Render conservando los saltos de línea como `\n`.
6. Configura `FRONTEND_ORIGINS` con el origen exacto de Vercel (por ejemplo, `https://tu-dominio.vercel.app`, sin ruta) y `FRONTEND_URL` con la URL pública usada para los enlaces de recuperación.
7. Configura las credenciales de Cloudinary (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET`) para conservar las fotos al redeplegar.
8. Ejecuta las migraciones SQL de `Barberia/backend/migrations` en orden en la base de TiDB antes de usar la API.
9. Ejecuta `010_web_push.sql` después de la migración anterior. Las migraciones 009 y 010 agregan reseñas, el último corte, recordatorios y suscripciones push.
10. Genera claves VAPID con `npx web-push generate-vapid-keys` desde `Barberia/backend`. Guarda las dos claves en `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` en Render y en el entorno local; define `VAPID_SUBJECT` como un correo `mailto:` o URL HTTPS. No publiques la clave privada.
11. Los recordatorios requieren SMTP configurado y un backend activo. Los avisos push requieren HTTPS (localhost también sirve), permiso del navegador y que el cliente active las notificaciones en su perfil. El correo funciona como respaldo; la entrega no puede garantizarse si el proveedor push/correo, el dispositivo o la conexión no están disponibles.
12. El programador se ejecuta dentro del proceso web de Render. Si el servicio se suspende por usar un plan gratuito, los recordatorios pueden retrasarse; para horarios confiables usa una instancia siempre activa o un programador externo.

Render proporciona `PORT` automáticamente; las citas se interpretan en `America/Bogota`.
Las fotos que ya existan solo en `backend/uploads/barberos` no se copian al desplegar; vuelve a cargarlas desde el panel después de configurar Cloudinary.
