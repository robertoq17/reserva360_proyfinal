# Reserva360 – Aplicación base del proyecto final

Aplicación académica funcional con suites de integración, contrato Pact y UI/E2E. El proyecto QA se completa con estrategia, rendimiento y pipeline CI/CD.

## Arquitectura
- Frontend + Gateway: `http://localhost:3000`
- Inventory API: `http://localhost:4001`
- Booking API: `http://localhost:4002`
- Booking API consume Inventory API para comprobar y reservar la habitación.
- Gateway enruta las llamadas del navegador a los dos servicios.

## Requisitos
- Node.js 20 o superior
- npm

## Ejecución
```bash
npm install
npm start
```
Abrir http://localhost:3000

El comando inicia los tres procesos. Detener con Ctrl+C.

## Endpoints

### Inventory API (puerto 4001)
| Método | Endpoint | Comportamiento |
|---|---|---|
| GET | `/health` | Estado del servicio |
| GET | `/rooms` | Lista habitaciones |
| GET | `/rooms/:id` | Detalle; 404 si no existe |
| GET | `/rooms/:id/availability` | Disponibilidad |
| POST | `/rooms/:id/reserve` | Marca habitación como no disponible; 409 si ya no está disponible |

### Booking API (puerto 4002)
| Método | Endpoint | Comportamiento |
|---|---|---|
| GET | `/health` | Estado del servicio |
| GET | `/bookings` | Lista reservas |
| POST | `/bookings` | Valida datos, consulta Inventory y solicita reservar |

Ejemplo de creación:
```json
{
  "customerName": "Ana Pérez",
  "roomId": "R101",
  "nights": 2
}
```
Respuesta exitosa: HTTP 201 con `data` y una reserva `CONFIRMED`.
Errores esperados: HTTP 400 `VALIDATION_ERROR`; HTTP 404 `ROOM_NOT_FOUND`; HTTP 409 `ROOM_UNAVAILABLE`; HTTP 503 `INVENTORY_SERVICE_UNAVAILABLE`.

### Gateway (puerto 3000)
- `GET /api/inventory/rooms`
- `GET /api/inventory/rooms/:id`
- `GET /api/inventory/rooms/:id/availability`
- `POST /api/inventory/rooms/:id/reserve`
- `GET /api/bookings/bookings`
- `POST /api/bookings/bookings`
- `GET /api/health`

## Datos iniciales
- R101 – Suite Andina – disponible
- R102 – Habitación Ejecutiva – disponible
- R103 – Habitación Familiar – no disponible

Los datos son en memoria y se reinician al reiniciar los procesos. La aplicación es una base de laboratorio, no un sistema productivo.

## Responsabilidad del equipo
El equipo debe crear desde cero:
1. Test Strategy.
2. Al menos 5 pruebas de integración.
3. Al menos 5 pruebas de contrato entre Booking API e Inventory API.
4. Suite de al menos 5 pruebas UI (implementada en `qa-deliverables/04-ui-e2e/`).
5. Suite de rendimiento k6 con escenarios, thresholds e informe.
6. Pipeline CI/CD con Quality Gates y evidencias.

Se permite usar Playwright, Pact, Jest/Vitest, Supertest, k6 y GitHub Actions, u otras herramientas justificadas.

## Pruebas de integración

Ejecutar los escenarios de Booking API e Inventory API con:

```bash
npm run test:integration
```

La suite inicia los servicios en procesos locales aislados, espera sus health checks y limpia los procesos al terminar. No requiere servicios externos; la simulación local de Inventory se limita a verificar que una solicitud inválida no contacte la dependencia y a comprobar el manejo de una conexión fallida.

## Verificación de contratos

Ejecutar los contratos de Booking API e Inventory API con:

```bash
npm run test:contract
```

Los contratos Pact generados se encuentran en `qa-deliverables/03-contract/pacts/`. Las pruebas verifican requests del consumidor, responses del proveedor real, códigos HTTP y tipos de campos. El mismo comando se ejecuta en el workflow `.github/workflows/quality-pipeline.yml`.

## Pruebas UI/E2E

Ejecutar los cinco journeys de navegador con:

```bash
npx playwright install chromium
npm run test:e2e
```

La suite inicia Gateway, Booking e Inventory en puertos locales disponibles por escenario y limpia los procesos al terminar. No requiere `npm start` en otra terminal. Incluye carga de habitaciones, disponibilidad, reserva confirmada con actualización de la UI y validación de campos incompletos/fuera de rango. Consulta `qa-deliverables/04-ui-e2e/ui-e2e-plan.md` para escenarios y resultados.

## Pruebas de rendimiento

Requieren k6 instalado. En una terminal, inicia el stack local con `npm start`; en otra, ejecuta el perfil smoke:

```powershell
npm run test:performance
```

La suite también define perfiles `load`, `stress` y `spike` de consultas read-only. Comandos, thresholds, resultados y limitaciones de datos están en `qa-deliverables/05-performance/performance-plan.md`. El smoke crea dos reservas y requiere reiniciar el stack antes de repetirlo. Ejecutar stress/spike sólo contra localhost o un entorno de prueba autorizado.

## CI/CD

`npm run build` valida la sintaxis JavaScript del proyecto; no genera un bundle porque la app Node.js no requiere compilación. GitHub Actions ejecuta jobs separados para build, API, UI/E2E y smoke k6 en PRs hacia `main` y pushes a `main`. Tras superar todos los gates, el job final solicita el despliegue a Render sólo en pushes a `main`; requiere configurar el secret `RENDER_DEPLOY_HOOK`. El flujo, sus artefactos y la ausencia de pruebas unitarias están documentados en [qa-deliverables/06-cicd/ci-pipeline.md](qa-deliverables/06-cicd/ci-pipeline.md).
