# Análisis del enunciado y del repositorio — Reserva360

## Resumen

El proyecto solicita diseñar y automatizar una estrategia de calidad para la aplicación existente Reserva360, no añadir funcionalidades de negocio. La aplicación es una solución Node.js/Express con una UI servida por un gateway y dos APIs REST independientes. Booking API consulta y reserva habitaciones mediante Inventory API. El estado de ambas APIs es en memoria.

El repositorio contiene la aplicación base y documentación, pero no contiene suites automatizadas, especificaciones de API, pipeline, scripts de rendimiento ni entregables QA. El README y las implementaciones fuente coinciden en los puertos, los endpoints principales y los datos iniciales. No se encontró una discrepancia funcional entre el enunciado y la aplicación que impida comenzar; sí hay riesgos técnicos que deberán validarse con pruebas, especialmente la reserva concurrente y la diferencia entre validación del formulario y del backend.

## Requisitos y criterios de aceptación

Los identificadores siguientes se usan en la matriz de trazabilidad.

| ID | Requisito y aceptación del enunciado |
|---|---|
| REQ-01 | **Estrategia de pruebas basada en riesgos:** documentar sistema, arquitectura, alcance y exclusiones; al menos 5 riesgos priorizados con probabilidad, impacto, mitigación y prioridad; enfoque de integración, contrato, UI y rendimiento con justificación; herramientas; ambientes, configuración, datos y aislamiento/restablecimiento; criterios de entrada, salida, suspensión y reanudación; quality gates y métricas. |
| REQ-02 | **Integración:** implementar al menos 5 pruebas automatizadas de colaboración real entre Booking API e Inventory API, cubriendo reserva exitosa, habitación no disponible, habitación inexistente, datos inválidos sin llamada innecesaria a inventario y fallo de Inventory API sin reserva confirmada. Concurrencia/doble intento es adicional valorado. |
| REQ-03 | **Contratos:** implementar al menos 5 verificaciones Booking consumidor / Inventory proveedor que comprueben método, ruta, parámetros, request/response, códigos y campos requeridos: disponibilidad 200, habitación inexistente 404, habitación no disponible/conflicto 409, reserva exitosa 200 y forma estable del error del proveedor. Deben ejecutarse en el pipeline; validar que solo se devuelve algún JSON no basta. |
| REQ-04 | **UI/E2E:** automatizar al menos 5 escenarios: carga/listado de habitaciones disponibles, habitación no disponible no seleccionable, reserva válida con confirmación, solicitud inválida/incompleta con validación comprensible y habitación/reserva actualizadas después de confirmar. Usar aserciones, selectores mantenibles y datos controlados; evitar esperas fijas. |
| REQ-05 | **Rendimiento:** suite k6 con al menos 4 escenarios diferenciados que ejerciten endpoints representativos de consulta y reserva. Incluir smoke, load, stress y spike o soak; declarar y justificar carga y límites seguros. Definir thresholds explícitos; el punto de partida para carga es errores <1%, p95 GET <800 ms y p95 reserva <1500 ms. Medir `http_req_duration`, `http_req_failed`, `http_reqs` y checks; separar consultas y reservas cuando sea posible. Entregar scripts, resultados, resumen/gráficas, análisis de cuellos de botella y recomendaciones. No cargar entornos compartidos o productivos. |
| REQ-06 | **CI/CD:** workflow preferentemente GitHub Actions en PR hacia `main` y al integrar en `main`; checkout, configurar Node, instalar reproduciblemente, validar/build, ejecutar integración, contratos y UI. Debe fallar si falla una suite obligatoria o si el smoke de rendimiento no cumple thresholds; publicar reportes/evidencias como artifacts. Despliegue de demostración es opcional y solo después de superar controles. No es obligatorio ejecutar stress/spike/soak en cada PR. |
| REQ-07 | **Entregables:** repositorio con aplicación y pruebas; Test Strategy; suites de integración, contrato y UI; scripts k6 y reporte; workflow(s) y evidencia de ejecuciones exitosas y fallidas; README con instrucciones reproducibles; presentación o demostración técnica. |
| REQ-08 | **Restricciones:** Node.js 20 o superior; puertos 3000/4001/4002; habitaciones iniciales R101 y R102 disponibles, R103 no disponible; datos en memoria restablecidos al reiniciar; aislar datos entre pruebas; usar datos sintéticos; no desarrollar nuevas funcionalidades de negocio; toda prueba debe tener aserciones; justificar herramientas alternativas; mantener trazabilidad de riesgos, casos, resultados y gates; no ejecutar carga destructiva ni usar producción. |

## Mapa de aplicación y servicios

| Componente | Responsabilidad / implementación | Puerto y comunicación |
|---|---|---|
| Frontend | `public/index.html`, `public/app.js` y `public/styles.css`; lista habitaciones, permite elegir solo habitaciones disponibles, envía reservas y actualiza la lista de habitaciones y reservas. | El navegador usa el gateway en `http://localhost:3000`. |
| Gateway | `src/gateway.js`; sirve `public/` y hace proxy de solicitudes de navegador hacia ambas APIs. Su health check propio es `GET /api/health`. | 3000; inventory por `INVENTORY_URL` (por defecto `http://localhost:4001`) y booking por `BOOKING_URL` (por defecto `http://localhost:4002`). |
| Inventory API | `src/inventory.js`; mantiene habitaciones en memoria, consulta detalle/disponibilidad y cambia una habitación disponible a no disponible al reservarla. | 4001; `INVENTORY_PORT` permite configurar el puerto. |
| Booking API | `src/booking.js`; valida `customerName`, `roomId` y `nights` (entero de 1 a 30), consulta disponibilidad y solicita la reserva a Inventory; solo entonces agrega una reserva `CONFIRMED` en memoria. | 4002; consume Inventory mediante `INVENTORY_URL`, configurable. |
| Arranque local | `src/dev.js` inicia los tres procesos con puertos y URLs fijados en su configuración. | `npm start`; detener con Ctrl+C. |

### Interfaces observadas

Las rutas siguientes se confirman en las implementaciones (`src/inventory.js`, `src/booking.js`, `src/gateway.js`) y se describen también en el README:

| Proveedor | Método y ruta | Comportamiento observado |
|---|---|---|
| Inventory | `GET /health` | JSON `service: inventory-api`, `status: UP`. |
| Inventory | `GET /rooms` | `{ data: [...] }`; cada habitación contiene id, nombre, tipo, precio, capacidad y disponibilidad. |
| Inventory | `GET /rooms/:id` | `{ data: room }`; error 404 `{ error: { code: ROOM_NOT_FOUND, message } }` si no existe. |
| Inventory | `GET /rooms/:id/availability` | `{ roomId, available, checkedAt }`; 404 con `ROOM_NOT_FOUND` si no existe. |
| Inventory | `POST /rooms/:id/reserve` | 200 `{ roomId, reserved: true, status: HELD }`; 404 `ROOM_NOT_FOUND`; 409 `ROOM_UNAVAILABLE`. No requiere cuerpo en la implementación. |
| Booking | `GET /health` | JSON `service: booking-api`, `status: UP`. |
| Booking | `GET /bookings` | `{ data: [...] }`. |
| Booking | `POST /bookings` | Entrada `{ customerName, roomId, nights }`; 201 `{ data: booking }` con id, datos validados, `CONFIRMED` y `createdAt`. Errores documentados: 400 `VALIDATION_ERROR`, 404 `ROOM_NOT_FOUND`, 409 `ROOM_UNAVAILABLE`, 503 `INVENTORY_SERVICE_UNAVAILABLE`. |
| Gateway | Rutas `/api/inventory/...`, `/api/bookings/...` | Proxy a las rutas de Inventory y Booking; el frontend consulta y crea reservas a través de estas rutas. |

No hay autenticación/autorización, persistencia externa ni contratos OpenAPI/JSON Schema definidos en el código examinado. El modelo de errores de Inventory es `{ error: { code, message } }`; Booking propaga los errores HTTP funcionales de Inventory y genera su propio 503 cuando la comunicación falla.

## Baseline del repositorio

- **Tecnologías:** CommonJS, Node.js y Express 4 (`express ^4.21.2`), frontend estático JavaScript/HTML/CSS, npm.
- **Versión declarada:** `engines.node` es `>=20`. En el entorno examinado `node --version` informó `v26.13.1` y `npm --version`, `11.20.0`.
- **Comandos disponibles en `package.json`:** `npm start`, `npm run start:gateway`, `npm run start:inventory`, `npm run start:booking`.
- **Setup/ejecución documentados:** `npm install`, `npm start`, luego abrir `http://localhost:3000`.
- **Pruebas/build/lint:** no hay scripts de `test`, `build` o lint. No hay tests existentes.
- **Reproducibilidad:** no se encontró lockfile; `npm ci` no está listo para usarse hasta que exista uno versionado.
- **Especificación de API:** no se encontró OpenAPI/Swagger ni esquema de contrato.
- **CI/CD, contenedores y rendimiento:** no se encontraron workflows de GitHub Actions, Docker/Compose ni scripts k6.
- **Git:** el comando `git status` informó que el directorio de trabajo no es un repositorio Git; no fue posible evaluar cambios locales o historial.
- **Ejecución de pruebas:** no se ejecutaron pruebas; actualmente no hay scripts ni suites. No se instalaron dependencias.

## Riesgos y observaciones técnicas para la estrategia

1. **Carrera al reservar (alto):** Booking primero consulta disponibilidad y luego hace un POST separado. Dos solicitudes concurrentes pueden observar la misma disponibilidad. La reserva en Inventory es una transición sin sincronización explícita; verificar si se producen reservas inconsistentes, sin modificar la lógica de negocio como parte de QA.
2. **Integridad distribuida (alto):** Booking registra una reserva solo tras la respuesta exitosa de Inventory, pero no hay transacción distribuida ni persistencia. Comprobar que fallos y conflictos no generan reservas `CONFIRMED`.
3. **Aislamiento (alto):** ambas APIs conservan estado en memoria y no ofrecen endpoint de reset. Las pruebas deben usar procesos/instancias nuevas o reiniciar el stack de forma controlada; los tests paralelos no deben compartir estado.
4. **Contrato no formalizado (medio-alto):** no hay especificación versionada; el contrato inicial debe derivarse del comportamiento del proveedor real y verificar explícitamente métodos, rutas, campos y estados.
5. **Deriva de validación UI/API (medio):** el campo de nombre de la UI declara `minlength=2`, mientras Booking API solo rechaza cadenas vacías después de `trim()`. Acordar qué comportamiento se considera requerido y reportar la discrepancia; no convertirla silenciosamente en requisito de negocio.
6. **Dependencias reproducibles (medio):** sin lockfile, la instalación no fija el árbol de dependencias, lo que limita CI reproducible.
7. **Carga académica vs capacidad (medio):** los valores VU y thresholds del enunciado son referencias para laboratorio, no SLO productivos; ajustar solo a un entorno local aislado y documentar recursos/configuración.

## Hechos, supuestos y preguntas abiertas

### Hechos del código

- Datos iniciales: R101 y R102 disponibles; R103 no disponible.
- Habitaciones y reservas se almacenan en memoria dentro de sus respectivos procesos.
- Booking valida los campos antes de contactar Inventory y responde con 503 cuando la llamada al servicio falla.
- La UI muestra las habitaciones y reservas al iniciar y vuelve a cargarlas después de confirmar una reserva.
- `src/dev.js` fija los puertos 3000, 4001 y 4002; para tests aislados se pueden ejecutar los servicios separados con variables de entorno, configurando las URLs consumidoras.

### Supuestos operativos a confirmar al implementar

- Usar datos exclusivamente sintéticos y servicios locales desechables.
- Reiniciar servicios para el aislamiento/restablecimiento de estado; no crear endpoints de reset ni modificar funcionalidad de negocio.
- Considerar Node.js 20 como runtime base de CI compatible con el mínimo del enunciado.
- Mantener despliegue fuera del alcance inicial: es opcional y requiere aprobación y entorno explícitos.

### Preguntas abiertas

- ¿Qué equipo/recursos de laboratorio y duración se usarán para load, stress y spike/soak? Deben definirse antes de fijar la carga final.
- ¿Qué evidencia de ejecuciones exitosas y fallidas estará disponible para la entrega final? No existe evidencia previa en el repositorio.
- ¿Se evaluará una suite de resiliencia independiente? El enunciado exige el caso de fallo de Inventory API dentro de integración, pero no solicita expresamente un entregable de resiliencia separado.

No hay preguntas bloqueantes para producir el intake y la matriz de trazabilidad. Las decisiones operativas anteriores deben cerrarse antes de ejecutar pruebas de rendimiento o preparar una demostración.

## Comandos de referencia

```powershell
npm install
npm start
```

Los siguientes comandos existen para iniciar componentes por separado; los servicios que consumen otros servicios necesitan URLs compatibles:

```powershell
npm run start:inventory
npm run start:booking
npm run start:gateway
```

No se declara un comando de pruebas, build o lint en el baseline.
