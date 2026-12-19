# GetOutTheLoop

Plataforma web independiente. Desde la raíz de este repositorio con Node 22.22 y npm, ejecutar `npm ci`, copiar .env.example como .env, `npm run build` y `npm start`. Abrir http://127.0.0.1:5173 con esa dirección exacta. La versión instalada en este equipo también admite iniciar con iniciar.cmd desde Windows. No abrir una segunda instancia sobre la misma base embebida.

Sin DATABASE_URL se usa PGlite en .local-web. El registro requiere un alias de 3 a 24 caracteres alfanuméricos o guion bajo y contraseña de 12 a 128 caracteres. Sin SMTP los enlaces de verificación y recuperación se guardan en outbox, fuera del sitio. Abrir el enlace más reciente en el navegador y confirmar. Usar cuentas de prueba. En producción es obligatorio configurar correo.

Ejecutar `npm test` con base en memoria y `node tests/browser.mjs` con Edge y servidor activo. Las respuestas HTTP negativas deliberadas aparecen en stderr. Abrir /api/v1/openapi.json para importar en Swagger. Consultar docs/PROJECT_STATUS.md antes de desplegar.

No hay administrador inicial. En PostgreSQL, tras comprobar personalmente el correo verificado, un operador autorizado puede ejecutar en psql `UPDATE users SET admin=true WHERE email=lower(:'email') AND verified RETURNING username;` con la variable email definida. Comprobar una sola fila. El panel /admin ofrece edición JSON de registros, filtros y revisión de resultados. Para crear noticias o temporadas generar un UUID nuevo. Las fechas son ISO UTC.
