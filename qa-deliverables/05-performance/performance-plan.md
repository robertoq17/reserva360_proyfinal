# Plan de rendimiento — Reserva360

## Alcance e interfaces verificadas

El objetivo de carga es el Gateway local (`http://127.0.0.1:3000`), que representa el camino de navegador hacia las APIs. No hay autenticación configurada ni endpoint de métricas/telemetría; `/api/health` solo informa disponibilidad. No se declaran métricas distribuidas ni se atribuye trazabilidad que la aplicación no implementa.

| Transacción | Ruta real | Tipo/efecto | Validación k6 |
|---|---|---|---|
| Listar habitaciones | `GET /api/inventory/rooms` → Inventory `GET /rooms` | Lectura, segura para repetición | HTTP 200; `data` contiene R101, R102 y R103. |
| Consultar disponibilidad | `GET /api/inventory/rooms/R103/availability` → Inventory `GET /rooms/R103/availability` | Lectura; R103 inicia no disponible | HTTP 200; `roomId=R103`, `available=false`, `checkedAt` string. |
| Crear reserva | `POST /api/bookings/bookings` → Booking consulta Inventory `GET /rooms/:id/availability` y solicita `POST /rooms/:id/reserve` | Mutación; sólo R101 y R102 están disponibles al iniciar | Dos reservas sintéticas secuenciales en el smoke; HTTP 201, estado CONFIRMED, habitación luego no disponible y reserva presente en el listado. |

El script no inventa endpoints ni hace carga contra servicios externos. La URL predeterminada es loopback. Una URL no local requiere declarar `ALLOW_AUTHORIZED_TEST_TARGET=true`; solo debe usarse con un entorno de prueba explícitamente autorizado.

## Perfiles de carga

| Perfil | Virtual users y etapas | Duración | Trabajo |
|---|---|---|---|
| `smoke` | 1 VU constante por 1 min; su primera iteración hace dos reservas secuenciales sobre R101/R102 y consulta el listado/disponibilidad. | 1 min | Verifica endpoints de lectura y flujo completo de reserva en un stack recién iniciado. |
| `ci-smoke` | 1 VU constante por 15 s; mismas acciones y thresholds que `smoke`. | 15 s | Gate rápido de CI; confirma reservas funcionales y consultas con el stack local efímero. |
| `load` | 1→5 VUs en 1 min; 5→20 en 1 min; 20 VUs por 5 min; ramp-down a 0 en 1 min. | 8 min | Sólo consultas repetibles, con 1 s de pausa entre iteraciones. |
| `stress` | 1→20 en 1 min; 20→40 en 2 min; 40→60 en 3 min; 60 VUs por 2 min; ramp-down a 0 en 1 min. | 9 min | Lecturas únicamente. Perfil de laboratorio alto, ejecutar bajo demanda en máquina local controlada. |
| `spike` | 1 VU por 10 s; salto a 40 en 10 s; 40 VUs por 3 min; descenso a 1 y luego 0 en etapas de 10 s. | 3 min 40 s | Lecturas únicamente para observar reacción y recuperación del Gateway/API. |

`load`, `stress` y `spike` no crean reservas ni contaminan datos. Las solicitudes mutativas exitosas quedan limitadas al smoke: Inventory sólo inicia con dos habitaciones disponibles y no tiene reset/seed API. Por ello, no se presenta el p95 de dos reservas del smoke como una medición estadística de reservas bajo carga. Un perfil de carga de reservas exitosas requiere una decisión de producto/QA y datos sintéticos aislados autorizados; no se modificó la aplicación para añadir un reset.

GitHub Actions ejecuta `npm run test:performance:ci` con el perfil `ci-smoke`; las ejecuciones locales de rendimiento detalladas usan `npm run test:performance` (`smoke`, 1 minuto). Ambos perfiles usan los mismos thresholds y sólo crean las dos reservas iniciales en una instancia recién iniciada.

## Métricas y thresholds

El resumen incluye `http_req_duration`, `http_req_failed`, `http_reqs`, `checks`, p90 y p95. Tendencias propias segmentan duración de listado, disponibilidad y flujo completo de reserva; los checks verifican HTTP y resultados de negocio.

| Métrica | Threshold | Justificación |
|---|---|---|
| `http_req_failed` | tasa `< 1%` | Objetivo inicial explícito del enunciado; los status funcionales esperados en smoke son 200/201. |
| Listado y disponibilidad | p90 `< 600 ms` y p95 `< 800 ms` | p95 `< 800 ms` es objetivo del enunciado para GET; p90 `< 600 ms` es criterio provisional más estricto para observar la cola antes del p95. |
| Flujo de reserva | p90 `< 1000 ms` y p95 `< 1500 ms` | p95 `< 1500 ms` es objetivo del enunciado para la reserva; p90 `< 1000 ms` es provisional. Mide POST Booking más lectura posterior de disponibilidad y listado. |
| `checks`, `business_checks`, `booking_flow_success` | tasa `> 99%` | Evita aceptar una prueba rápida que no produce las respuestas y efectos esperados. En smoke, cualquier fallo de las dos reservas hace fallar este threshold. |

Son objetivos de laboratorio, no SLA de producción. No se rebajan para convertir un resultado fallido en aprobado; deben calibrarse con baseline de hardware y entorno documentados.

## Ejecución local

Requisitos: Node.js y dependencias del proyecto, k6 instalado. En una terminal:

```powershell
npm start
```

En otra terminal, ejecutar el smoke contra la instancia local recién iniciada:

```powershell
k6 run --env TEST_PROFILE=smoke --summary-export=qa-deliverables\05-performance\smoke-summary.json qa-deliverables\05-performance\reserva360.js
```

Cada smoke de reserva consume R101 y R102. Para repetirlo, detener el stack y volver a iniciar `npm start` para reiniciar el estado en memoria.

Perfiles de lecturas, bajo demanda y sólo en el entorno local controlado:

```powershell
k6 run --env TEST_PROFILE=load qa-deliverables\05-performance\reserva360.js
k6 run --env TEST_PROFILE=stress qa-deliverables\05-performance\reserva360.js
k6 run --env TEST_PROFILE=spike qa-deliverables\05-performance\reserva360.js
```

Si k6 se ejecuta con una URL no local, debe ser una instancia de pruebas autorizada y declararse explícitamente con `BASE_URL` y `ALLOW_AUTHORIZED_TEST_TARGET=true`; nunca usar una URL productiva, de terceros o no autorizada.

No ejecutar `stress`/`spike` contra producción, terceros o servicios compartidos. Detener la ejecución si afecta otros procesos o el equipo.

## Observabilidad y recomendaciones

- Correlacionar el output de k6 con logs de inicio/errores del Gateway, Booking e Inventory. No hay request IDs, métricas Prometheus ni APM; el resumen de k6 no identifica por sí solo cuál proceso fue cuello de botella.
- Comparar por transacción y perfil (`room_list`, `room_availability`, `booking_flow`) antes de optimizar. No se afirma un cuello de botella sin ejecución/profiling que lo demuestre.
- Antes de medir reservas exitosas sostenidas, acordar fixture/reset sintético de prueba fuera del producto o ampliar datos exclusivamente en un entorno autorizado. Mantener el estado productivo y el código de negocio intactos.
- Si resultados indican latencia alta, instrumentar tiempos por servicio y dependencias; luego perfilar el componente implicado y repetir el mismo perfil/datos para comparar.

## Resultado observado

- **Smoke local — PASS**, `npm run test:performance`, k6 v2.4.0, `http://127.0.0.1:3000`, 1 VU de lectura por 1 min y una iteración de reserva (R101/R102). El stack reportó Gateway, Booking e Inventory `UP`.
- `http_req_failed`: **0/126 (0%)**; checks: **252/252 (100%)**; checks de negocio: **126/126 (100%)**; flujo de reserva confirmado: **2/2 (100%)**.
- Latencias observadas: listado p90 **1.95 ms**, p95 **2.20 ms**; disponibilidad p90 **1.65 ms**, p95 **1.91 ms**; flujo completo de reserva p90 **124.4 ms**, p95 **130.70 ms**.
- Todos los thresholds del smoke pasaron en esta ejecución local. El flujo de reserva tiene sólo dos muestras: son evidencia funcional/smoke, no una estimación estadística de rendimiento bajo carga.
- Evidencia numérica: `qa-deliverables/05-performance/smoke-summary.json`. La salida de k6 mostró checks y thresholds aprobados; no inferir resultados adicionales de este resumen. La ejecución duró aproximadamente 1 min con un máximo de 1 VU y completó 126 requests (2.09 req/s).
- **CI smoke local — PASS**, `npm run test:performance:ci`, perfil `ci-smoke` de 15 s, 1 VU. Completó 36/36 requests sin fallos, 72/72 checks, 36/36 checks de negocio y 2/2 reservas; todos los thresholds pasaron. Flujo de reserva p90 **124.3 ms**, p95 **130.64 ms**. Esta ejecución local valida el perfil corto, no es evidencia de una ejecución remota de GitHub Actions.
- Perfiles `load`, `stress`, `spike`: diseñados para loopback; **NOT RUN**.
