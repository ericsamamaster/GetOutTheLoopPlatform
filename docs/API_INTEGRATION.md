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
