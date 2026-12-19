# Operación
Para Compose detener antes la instancia de 5173. Añadir POSTGRES_PASSWORD aleatoria alfanumérica en .env y ejecutar docker compose up --build. PostgreSQL queda en el volumen pg sin puerto público. Leer el buzón con docker compose exec web ls outbox y cat del archivo dentro del contenedor. No exponer ese directorio.

Para Railway, una vez autorizado, usar Dockerfile desde esta raíz con PostgreSQL y DATABASE_URL privada, NODE_ENV=production, HOST=0.0.0.0, PORT inyectado, ORIGIN exacto HTTPS sin barra final, SMTP_URL, MAIL_FROM y META_MOCK=false. Comprobar proxy de confianza, DNS y certificado antes de abrir tráfico. Configurar [health check](https://docs.railway.com/deployments/healthchecks) en /health. La migración se ejecuta al arrancar. Probar primero en staging, una instancia. Revisar logs sin cuerpos ni secretos.

Usar assets versionados o URLs HTTPS de un almacén controlado para imágenes y vídeo. El panel guarda referencias. No hay subida directa. Confirmar derechos y limitar CSP a los hosts aprobados antes de publicar.

Con credenciales de operador en entorno seguro ejecutar pg_dump -Fc -f backup.dump "$DATABASE_URL" antes de migrar y diariamente. Cifrar fuera del servicio, limitar acceso y verificar con pg_restore --exit-on-error -d "$RESTORE_DATABASE_URL" backup.dump en base nueva aislada. Probar restauración y recuentos antes de cambiar tráfico. Versionar por separado los medios. Retención y alertas pendientes de acordar.
