# Mapa y verificación de contratos Pact — Reserva360

## Relación real consumidor/proveedor

El vínculo API-a-API demostrado por el código es:

**Booking API (consumidor) → Inventory API (proveedor).**

`src/booking.js` realiza:

- `GET ${INVENTORY_URL}/rooms/:id/availability`; utiliza `available`, propaga el 404 del proveedor y retorna 409 `ROOM_UNAVAILABLE` si la respuesta indica habitación no disponible.
- `POST ${INVENTORY_URL}/rooms/:id/reserve` sin cuerpo; si Inventory confirma, Booking registra la reserva. Los errores HTTP funcionales del proveedor se propagan.

Gateway enruta llamadas de navegador a ambas APIs, pero no es el consumidor/proveedor de la relación requerida. No había Pact, OpenAPI ni otra especificación de contrato en el repositorio. Los contratos Pact de abajo se generan desde las interacciones reales del consumidor Booking y se verifican contra Inventory.

## Contrato generado

El archivo positivo generado por Pact es:

- `qa-deliverables/03-contract/pacts/Booking API-Inventory API.json`

La suite usa **Pact JS 16.5.0, Pact Specification V3**, compatible con el mínimo Node.js 20 del proyecto. No se usa Pact Broker: el archivo de contrato se guarda en el repositorio y se publica como artifact del workflow.

| Interacción | Consumidor | Proveedor | Request pactado | Response pactado y matching |
|---|---|---|---|---|
| Habitación disponible | Booking API | Inventory API | `GET /rooms/R101/availability`, sin cuerpo | 200, `Content-Type: application/json; charset=utf-8`; `roomId` string/exacto, `available` boolean, `checkedAt` string. |
| Reserva confirmada en Inventory | Booking API | Inventory API | `POST /rooms/R101/reserve`, sin cuerpo | 200, JSON; `roomId`, `reserved: boolean`, `status: HELD`. |
| Habitación inexistente | Booking API | Inventory API | `GET /rooms/R404/availability`, sin cuerpo | 404, JSON; `error.code: ROOM_NOT_FOUND`, `error.message` string. |
| Habitación inicialmente no disponible | Booking API | Inventory API | `GET /rooms/R103/availability`, sin cuerpo | 200, JSON; `roomId` y `checkedAt` string, `available: false`. |
| Reserva en conflicto | Booking API | Inventory API | `POST /rooms/R102/reserve`, sin cuerpo | 409, JSON; `error.code: ROOM_UNAVAILABLE`, `error.message` string. |
| Reserva en conflicto, precondición | Booking API | Inventory API | `GET /rooms/R102/availability`, sin cuerpo | 200, JSON; `available: true`; seguido del POST anterior, que retorna 409 en el estado pactado. |

El contrato no define autenticación, headers de idempotencia, campos opcionales conocidos ni versionado de ruta porque no existen en el código examinado. Los matchers requieren los campos que consume Booking y toleran campos adicionales del proveedor, favoreciendo compatibilidad aditiva.

## Qué verifica cada capa

### Consumer contract

`PACT-01` levanta **Booking API real** contra el mock server de Pact. Envía reservas por `POST /bookings` para éxito, habitación inexistente, habitación no disponible y conflicto al reservar. Pact captura y valida los requests salientes reales de Booking (método, path, ausencia de body), y proporciona responses pactadas. El test también verifica los status funcionales visibles de Booking.

### Provider verification

`PACT-02` ejecuta la verificación Pact de las seis interacciones contra **Inventory API real**. Los provider states reinician el proceso local entre interacciones; el estado “R102 is already reserved” prepara R102 usando su ruta real antes de verificar el 409. No se agregó endpoint de reset ni se modificó la aplicación.

### Compatibilidad negativa

`PACT-03` genera un contrato deliberadamente incompatible que espera `available` como string. La verificación contra Inventory real debe fallar al recibir boolean. El test pasa solo si Pact detecta y reporta el mismatch de tipo. El contrato de ejemplo se genera en:

- `qa-deliverables/03-contract/pacts-negative/Booking API Breaking Example-Inventory API.json`

Este pacto negativo es evidencia de detección; no forma parte del archivo positivo compartido.

## Distinción respecto a integration testing

Pact verifica compatibilidad de interacciones aisladas en el límite del contrato. No prueba por sí solo todos los efectos de negocio ni la persistencia del flujo. La [suite de integración](../02-integration/integration-test-plan.md) ejecuta Booking e Inventory juntos y verifica reserva, estado de habitación y ausencia de Booking confirmada ante fallos. Son verificaciones complementarias, no duplicadas.

## Ejecución local

```powershell
npm ci
npm run test:contract
```

Pact usa un mock server local para el consumidor y procesos locales de Inventory para provider verification. No hay servicios externos ni broker requerido.

## CI/CD

`.github/workflows/contract-tests.yml` se ejecuta en PR hacia `main` y push a `main`, instala con Node 20 y `npm ci`, corre `npm run test:contract` y sube la salida junto con los pact files generados como artifacts, aun si falla la suite.

El workflow dedicado verifica contratos; no se presenta como el pipeline QA completo. La integración con UI y smoke k6 quedará pendiente hasta que esas suites existan.

## Evidencia observada

- `npm run test:contract`: **PASS (3 tests)**; PACT-01 generó el consumer pact, PACT-02 verificó las seis interacciones con Inventory y PACT-03 observó el mismatch esperado.
- El provider verifier confirmó status, `Content-Type` y cuerpos para 200, 404 y 409.
- El control negativo reportó: `$.available -> Expected true (Boolean) to be the same type as 'true' (String)`; la suite confirmó que el verifier rechazó ese contrato.
- El workflow está creado, pero no ha sido ejecutado remotamente en GitHub Actions.
