# Plan y evidencia de pruebas de integración — Reserva360

## Límite probado

La integración entre APIs que existe en el código es **Booking API → Inventory API**. Booking valida la solicitud, consulta `GET /rooms/:id/availability` y solicita `POST /rooms/:id/reserve`; el Gateway sirve la UI y enruta llamadas del navegador, pero no es una API independiente de negocio dentro de esta suite.

Los casos INT-01 a INT-03 ejecutan los dos servicios reales en procesos locales separados. INT-04 usa un servidor HTTP local de instrumentación para probar que una solicitud inválida no llama a la dependencia. INT-05 usa un servidor HTTP local que cierra la conexión para simular una falla de Inventory. Estos dos fixtures son simulaciones locales explícitas; no reemplazan la cobertura real de Booking–Inventory de los tres primeros casos. No se conectan servicios externos.

Los procesos se inician con puertos locales libres descubiertos por el test; la suite espera health checks mediante polling y detiene únicamente los procesos que inició. Cada escenario recibe procesos nuevos para reiniciar el estado en memoria.

## Escenarios

| ID | Requisito | Setup y pasos | Resultado esperado | Resultado actual | Evidencia |
|---|---|---|---|---|---|
| INT-01 | REQ-02: reserva exitosa | Iniciar Inventory y Booking reales; enviar `POST /bookings` con huésped sintético, `R101`, 2 noches; consultar disponibilidad y lista de reservas. | Booking 201 con `data` y campos de reserva `CONFIRMED`; Inventory marca R101 no disponible; la lista contiene exactamente una reserva con el mismo ID. | PASS | `npm run test:integration`, `[INT-01]`; assertions de status, payload, disponibilidad y lista. |
| INT-02 | REQ-02: habitación no disponible | Iniciar ambos servicios; solicitar `R103`, que parte no disponible; consultar reservas y disponibilidad. | Booking 409 con `{ error: { code: "ROOM_UNAVAILABLE", message } }`; lista vacía; R103 permanece no disponible. | PASS | `npm run test:integration`, `[INT-02]`; assertions de status/body y estado observable. |
| INT-03 | REQ-02: habitación inexistente | Iniciar ambos servicios; solicitar habitación sintética inexistente `R404`; consultar reservas. | Booking propaga 404 con código `ROOM_NOT_FOUND`; no se agrega reserva. | PASS | `npm run test:integration`, `[INT-03]`; assertions de status/body y lista vacía. |
| INT-04 | REQ-02: datos inválidos antes de Inventory | Iniciar Booking real apuntando a un HTTP probe local que cuenta solicitudes; enviar `nights: 0`; leer reservas. | 400 con código `VALIDATION_ERROR`, cero llamadas al probe y lista vacía. | PASS | `npm run test:integration`, `[INT-04]`; contador de llamadas en cero y assertions del response. |
| INT-05 | REQ-02: fallo de Inventory | Iniciar Booking real apuntando a un servidor local de fault simulation que acepta y cierra la conexión; enviar reserva válida; leer reservas. | 503 con código `INVENTORY_SERVICE_UNAVAILABLE`; una llamada observada al fixture y lista vacía. | PASS | `npm run test:integration`, `[INT-05]`; contador, response y assertions del test. |

No se ejecuta todavía el caso de concurrencia adicional recomendado por el enunciado; los cinco casos requeridos están incluidos. No se cambió la aplicación base ni se añadió un endpoint de reset.

## Ejecución

Comando del proyecto:

```powershell
npm run test:integration
```

El comando usa el runner integrado `node:test` y `fetch` de Node; la prueba no requiere servicios externos. La aplicación requiere Express ya declarado en `package.json`.

## Estado de ejecución

- Implementación de escenarios: completada.
- Comando específico agregado: `npm run test:integration`.
- Primer intento: **FAIL (0/5)** porque Express no estaba instalado (`MODULE_NOT_FOUND`); no fue un fallo de assertions.
- Dependencias restauradas con `npm install`: **PASS**, se instalaron dependencias ya declaradas y se generó `package-lock.json`; npm informó 0 vulnerabilidades en la auditoría de esa instalación.
- Tres ejecuciones posteriores de `npm run test:integration`: **PASS (5/5)** en todas; duraciones reportadas por Node: 2186.546 ms, 2145.154 ms y 2188.3225 ms. La tercera fue después de `npm ci`.
- Escenarios cubiertos en ambas ejecuciones: INT-01, INT-02, INT-03, INT-04 e INT-05.
- No se ejecutó una suite más amplia: no hay otras suites en el repositorio.
