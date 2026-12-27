# Integración
Contrato ejecutable en /api/v1/openapi.json. Éxito con data y errores con error. Enviar application/json incluso en DELETE. 400 indica formato o versión, 401 sesión, 403 permiso, 404 recurso, 409 conflicto y 429 límite. Los esquemas de salida son generales.

1. Obtener juegos y modos con GET /api/v1/games. Autenticar antes de enviar resultados.
2. Enviar POST games/ricochet/runs/start con requestId UUID estable, mode pit y version 1.0.0. Guardar data.id y usar POST games/ricochet/runs/{id}/finish con schema 1, duration en segundos, score, level, enemies, bosses, combo, modified y development. Reintentar con idéntico contenido.
3. Para matches incluir opponent UUID del participante acordado por el futuro coordinador. Ambos informan home (creador), away y disconnect (none, home, away) en matches/{id}/result con schema, duration y ambos indicadores de versión. Nunca aceptar identificadores del rival como prueba de identidad.
4. Consultar leaderboards/pit o leaderboards/nexus bajo games/{slug}. Parámetros period, period_id (YYYY-MM-DD), season, around=me, page, limit y search. El perfil en players/{alias} agrupa ratings, logros e historial.

## Unity
Copiar unity-sdk/LoopClient.cs a Assets/GetOutTheLoop/Online. Requiere UnityEngine.Networking, JsonUtility y runtime compatible con Task. Ejemplo dentro de un método async del hilo principal

    var api = new GetOutTheLoop.LoopClient(baseUrl, "ricochet");
    var board = await api.Board("pit", "weekly", cancellation);
    await api.Login(singleUseDevProof, cancellation);
    var key = System.Guid.NewGuid();
    var started = await api.StartRun(key, "1.0.0", "pit", cancellation);

Deserializar data.id como GUID para FinishRun. Conservar key durante reconexiones. El SDK renueva sesiones activas, limita reintentos y solicita nuevo login tras expiración. Capturar RequestError y cancelación, continuar offline y no bloquear el juego. En Quest, localhost apunta al visor. Usar HTTPS en pruebas físicas. Pendientes compilación Unity, IL2CPP, desconexiones reales y proveedor Meta.

## Enlazar unas gafas y récord personal
1. El juego llama a POST auth/device/start y muestra data.code (10 minutos). Guarda data.device solo en memoria.
2. El jugador, con su sesión web, escribe el código en /link (POST accounts/devices).
3. El juego consulta POST auth/device/claim con device cada pocos segundos. Con status linked recibe token (365 días) y username una sola vez. El token solo sirve para /device y personal-bests, no administra la cuenta.
4. POST games/ricochet/personal-bests/pit con Bearer, requestId UUID, version 1.0.0 y los campos de un resultado. Solo se guarda si supera el mejor anterior (registered true). Repetir la petición es seguro.

El récord aparece enseguida en el perfil del propio jugador. La clasificación pública sigue exigiendo revisión. DELETE /device desvincula desde las gafas y DELETE me/devices desde la web. Cambiar la contraseña también desvincula.

## Duelos clasificatorios desde las gafas
1. Los dos juegos calculan la misma clave UUID secreta del partido, que solo viaja entre ellos.
2. Cada uno envía POST games/ricochet/duels/nexus con su token de dispositivo: key, version 1.0.0, side (home anfitrión, away invitado) y result (schema, duration, home, away, disconnect, modified, development).
3. La respuesta trae status (open falta el otro informe, valid contado, disputed, pending, rejected), change, rating, played, wins y rank. Repetir la misma petición es seguro y sirve para consultar el estado.
4. GET games/ricochet/duels/nexus devuelve la puntuación propia.
