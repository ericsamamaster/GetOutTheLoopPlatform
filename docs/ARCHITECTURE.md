# Arquitectura
React y React Router se compilan con Vite. Express sirve interfaz y REST en el mismo origen. Los módulos accounts, competition y admin comparten http y db. Zod describe entradas y genera OpenAPI. La navegación toma el idioma del HTML con fallback inglés. Falta extraer el resto de cadenas y localizar contenido editorial.

PostgreSQL y SQL parametrizado con Sequelize en servidor. PGlite ejecuta el mismo esquema durante desarrollo local. La migración 001 se registra bajo bloqueo en migrations. Añadir futuras migraciones por versión sin reescribir las aplicadas. El cargador actual separa por punto y coma y solo admite SQL sencillo.

Games usa un slug estable independiente del título. Para añadir un juego, crear games con metadata de imágenes, soporte, plataformas y características, después modes y una fila rules por modo. La ficha obtiene sus datos por slug. El primer juego en orden de slug ocupa la portada. Las modalidades disponibles son run, ranked, friendly y story. La competición se modela con events, submissions y results. La última tabla conserva historial ELO por participante. Los perfiles se identifican por usuario y juego.
