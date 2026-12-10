# Diagnóstico y plan de delegación — Reserva360

## Alcance de esta fase

Este documento cierra la fase de inspección y planificación. Separa el comportamiento que existe en el código de los criterios QA que exige el enunciado. **No se implementaron pruebas, herramientas ni cambios de lógica de negocio, y no se delegó todavía la implementación**: el siguiente paso, si se autoriza, es asignar los workstreams en el orden indicado.

La fuente de verdad para interfaces es el código de `src/`; el README aporta instrucciones y una descripción concordante. La matriz completa por requisitos oficiales es [traceability-matrix.md](./traceability-matrix.md). El inventario extendido de rutas, comandos y hechos del baseline está en [assignment-analysis.md](./assignment-analysis.md).

## Requisitos funcionales observables

El enunciado describe los flujos funcionales que deben probarse; los detalles abajo son comportamientos observados en la aplicación, no funcionalidades nuevas ni criterios de negocio añadidos.

| ID | Comportamiento observable | Evidencia actual | Cobertura automatizada |
|---|---|---|---|
| OBS-F01 | Consultar la lista y disponibilidad de habitaciones. | Inventory `GET /rooms`; la UI carga y muestra habitaciones. | No hay pruebas en el repositorio. |
| OBS-F02 | Consultar detalle y disponibilidad de una habitación y manejar inexistencia. | Inventory `GET /rooms/:id`, `GET /rooms/:id/availability`; 404 `ROOM_NOT_FOUND`. | No hay pruebas en el repositorio. |
| OBS-F03 | Reservar una habitación de inventario disponible y rechazar la no disponible. | Inventory `POST /rooms/:id/reserve`; 200 `HELD`, 409 `ROOM_UNAVAILABLE`. | No hay pruebas en el repositorio. |
| OBS-F04 | Crear una reserva con huésped, habitación y noches válidos; consultar las reservas registradas. | Booking `POST /bookings`, `GET /bookings`; la UI actualiza confirmación/listado. Booking exige nombre no vacío, roomId string y noches enteras de 1 a 30. | No hay pruebas en el repositorio. |
| OBS-F05 | Antes de confirmar, Booking consulta disponibilidad y solicita reservar en Inventory; solo luego agrega una reserva `CONFIRMED`. | Implementado por Booking y descrito en README/enunciado. | No hay pruebas en el repositorio. |
| OBS-F06 | Mostrar estados/errores en la interfaz y no ofrecer como seleccionables las habitaciones no disponibles. | `public/app.js` filtra opciones; el formulario usa validación HTML; `#message` muestra resultados de Booking. | No hay pruebas en el repositorio. |

No se encontró requisito de login, roles, pagos, cancelación, búsqueda avanzada ni persistencia durable; no deben añadirse al alcance.

## Requisitos no funcionales y de calidad del enunciado

| ID | Requisito verificable |
|---|---|
| CAL-01 | Estrategia basada en riesgos: describir arquitectura/alcance, ≥5 riesgos con probabilidad, impacto, mitigación y prioridad, niveles, herramientas, ambientes/datos, criterios de control, quality gates y métricas (REQ-01). |
| CAL-02 | Pruebas de integración, contrato y UI con mínimos de cinco escenarios cada una, aserciones verificables, datos controlados y trazabilidad (REQ-02 a REQ-04). |
| CAL-03 | Rendimiento k6 con ≥4 escenarios; smoke, load, stress y spike o soak; métricas/checks y thresholds explícitos. Las cifras de carga/latencia de la guía son referencias de laboratorio, no una garantía de capacidad (REQ-05). |
| CAL-04 | CI ante PR hacia `main` e integración a `main`; gates para suites obligatorias y smoke de rendimiento; publicar artifacts. Stress/spike/soak pueden quedar fuera del PR (REQ-06). |
| CAL-05 | Node.js ≥20; puertos locales 3000/4001/4002; instalaciones y ejecución reproducibles; datos sintéticos e aislamiento; no probar carga destructiva ni producción; no agregar funcionalidad de negocio (REQ-08). |
| CAL-06 | Locators UI mantenibles y sin esperas fijas innecesarias. Herramientas distintas de las sugeridas deben justificarse (REQ-04, REQ-08). |
| CAL-07 | Entregar README reproducible, scripts/reportes/evidencia de ejecuciones y presentación o demostración (REQ-07). |

El enunciado **no** define un requisito de seguridad, autenticación, disponibilidad productiva, persistencia, resiliencia como suite independiente ni despliegue obligatorio. Sí exige manejo de fallo de Inventory dentro de integración y declara el despliegue opcional.

## Componentes y responsabilidades reales

| Componente | Responsabilidad / interfaz que realmente ofrece |
|---|---|
| Frontend (`public/`) | Sirve la página de habitaciones/reservas, obtiene datos desde el gateway, presenta solo habitaciones disponibles en el selector y envía el formulario. |
| Gateway (`src/gateway.js`, puerto 3000) | Sirve la UI estática; proxifica `/api/inventory/...` y `/api/bookings/...`; tiene `GET /api/health`. No mantiene reservas ni inventario. |
| Inventory API (`src/inventory.js`, puerto 4001) | `GET /health`, `GET /rooms`, `GET /rooms/:id`, `GET /rooms/:id/availability` y `POST /rooms/:id/reserve`. Posee el estado en memoria de las habitaciones. |
| Booking API (`src/booking.js`, puerto 4002) | `GET /health`, `GET /bookings`, `POST /bookings`. Valida solicitud, consume Inventory y mantiene en memoria las reservas confirmadas. |
| Arrancador local (`src/dev.js`) | Inicia los tres procesos con puertos y URLs fijados; no es una API independiente. |

**No se observan** base de datos, cola, servicios de terceros, autenticación, archivo OpenAPI/Swagger, esquemas, contenedores ni servicio de despliegue. La lista de rutas detallada y sus códigos está en [assignment-analysis.md](./assignment-analysis.md); no se inventan rutas adicionales en este diagnóstico.

## Dependencias y flujo

```text
Navegador
  └─ HTTP :3000 → Frontend + Gateway
       ├─ consulta habitaciones → Inventory API :4001
       └─ crea/lista reservas → Booking API :4002
                              └─ consulta disponibilidad y reserva → Inventory API :4001
```

| Dependencia | Acoplamiento/implicación de prueba |
|---|---|
| Navegador → Gateway | UI E2E cubre navegación, selectores, validación y feedback; gateway sirve además los archivos estáticos. |
| Gateway → Inventory | La UI obtiene habitaciones a través de `/api/inventory/...`; error de upstream se convierte en 503 `UPSTREAM_UNAVAILABLE`. |
| Gateway → Booking | La UI crea/lista reservas a través de `/api/bookings/...`; un error de upstream del gateway tiene el mismo 503 genérico. |
| Booking → Inventory | Dependencia crítica de negocio y límite de contrato: consulta disponibilidad y luego llama a la ruta de reserva. Pruebas de integración deben levantar ambos servicios reales; verificación de contrato debe afirmar estructura/status/rutas del proveedor, no limitarse a JSON válido. |
| Booking/Inventory → memoria de proceso | El reinicio restablece los arreglos/estado; no existe endpoint de reset. Pruebas concurrentes o paralelas deben usar procesos/puertos aislados o serializarse. |

## Riesgos prioritarios

Probabilidad e impacto son evaluaciones iniciales del equipo QA para orientar pruebas, no mediciones históricas. Se recalibrarán con resultados.

| ID | Riesgo y consecuencia | Probabilidad | Impacto | Prioridad inicial | Mitigación / evidencia prevista |
|---|---|---:|---:|---|---|
| R-01 | Llamadas concurrentes compiten por una habitación entre consulta y reserva; podría haber confirmaciones duplicadas si la coordinación falla. El handler de Inventory comprueba y cambia estado en una operación síncrona por proceso, y la segunda reserva debería recibir 409; no asumir defecto antes de probarlo. | Media | Alto | Alta | Prueba de doble intento que aserte una sola reserva confirmada y estado coherente; repetir en procesos aislados. |
| R-02 | Fallo, 404 o conflicto de Inventory se traduce mal y Booking crea una reserva incorrecta. | Media | Alto | Alta | Casos de integración que verifican status/código y que no existe reserva `CONFIRMED` tras fallo. |
| R-03 | Estado en memoria contamina pruebas siguientes o paralelas. | Alta | Alto | Alta | Reiniciar stack/procesos por suite o worker y controlar serialización/puertos; documentar procedimiento. |
| R-04 | Cambios incompatibles del proveedor pasan inadvertidos porque no hay contrato versionado. | Media | Alto | Alta | Contrato explícito para método, ruta, request/response, campos requeridos, status y errores; correr en CI. |
| R-05 | La UI valida nombre con `minlength=2`, pero Booking API solo rechaza vacío tras trim; la expectativa ante nombre de un carácter es ambigua. | Media | Medio | Media | Caso diagnóstico y decisión de producto/docente antes de fijar aceptación; no modificar lógica ni afirmar regla no acordada. |
| R-06 | Sin lockfile o scripts QA, instalación/CI puede variar o invocar comandos inexistentes. | Alta | Medio | Alta | Resolver instalación reproducible y agregar comandos como parte de la implementación aprobada; workflow basado en scripts reales. |
| R-07 | Stress/soak excede capacidad del entorno y produce resultados engañosos o carga destructiva. | Media | Alto | Alta | Entorno local aislado, perfiles graduales, límites y criterios de parada; no ejecutar contra producción/servicios compartidos. |
| R-08 | Errores de interfaz o regresiones del recorrido completo no son visibles en pruebas de API aisladas. | Media | Medio-alto | Media-alta | E2E con assertions por texto/rol/label, datos reiniciados y sin sleeps fijos. |

## Inventario de pruebas y brechas

| Capa / entrega | Estado observado | Brecha |
|---|---|---|
| Pruebas unitarias | No se encontraron. | No hay runner ni script; no son un mínimo explícito independiente, pero se puede evaluar cobertura de lógica unitaria en la estrategia. |
| Integración Booking–Inventory | No se encontraron. | Faltan ≥5 casos definidos en REQ-02 y evidencia de interacción entre procesos reales. |
| Contrato consumidor/proveedor | No se encontraron contratos ni esquemas. | Faltan ≥5 verificaciones REQ-03 y ejecución integrada al pipeline. |
| UI/E2E | No se encontraron. | Faltan ≥5 flujos REQ-04, fixtures/datos aislados y configuración de navegador. |
| Rendimiento | No hay scripts k6 ni reportes. | Faltan ≥4 escenarios, thresholds aplicados, resultados y análisis REQ-05. |
| CI/CD | No hay `.github/workflows/` inspeccionable ni comandos de test. | Faltan workflow, gates, artifacts y evidencia REQ-06. |
| Resiliencia | No existe suite. | No es una entrega independiente exigida; el fallo de Inventory es obligatorio dentro de integración. El workstream puede recomendar pruebas adicionales seguras sin ampliar alcance por defecto. |
| Documentación de QA / demo | Solo hay README de la app base, brief y plantilla. | Faltan estrategia, instrucciones de pruebas, reporte final/evidencias y demostración REQ-01/07. |

La configuración existente solo declara `start` y tres scripts `start:*`; no existen scripts `test`, `build` o lint. No hay lockfile ni contrato formal. El resultado previo de `git status` indicó que este directorio no es un repositorio Git, por lo que no se pudo auditar historial ni cambios no confirmados.

## Plan de delegación propuesto

No iniciar hasta que se acepte este alcance. Cada especialista debe informar: archivos modificados, supuestos, comandos ejecutados, evidencia observada y preguntas abiertas.

| Orden | Especialista | Encargo acotado y salida esperada | Dependencias / criterio de cierre |
|---|---|---|---|
| 0 | Orquestador | Congelar inventario de interfaces y criterios REQ-01 a REQ-08; mantener matriz y supuestos compartidos. | Este diagnóstico y el código/README actual. No cambiar comportamiento de negocio. |
| 1 | `qa-test-strategy` | Producir Test Strategy con alcance, ≥5 riesgos ponderados, pirámide/niveles, herramientas, ambiente/datos/reset, criterios de entrada/salida/suspensión/reanudación y quality gates/métricas. | Basarse en REQ-01, en R-01..R-08 y en interfaces reales; aclarar que targets k6 son académicos. |
| 2A | `qa-integration-testing` | Diseñar/implementar ≥5 pruebas Booking–Inventory: éxito, no disponible, inexistente, validación antes de inventario, caída de Inventory; evaluar el caso adicional concurrente. | Usar procesos reales en el límite de servicio; aislar memoria; respetar REQ-02. |
| 2B | `qa-contract-testing` | Elegir y justificar Pact u otra opción; crear ≥5 contratos/checks de proveedor y comando de verificación para los cinco casos de REQ-03. | En paralelo con 2A una vez congelado el inventario; no redefinir rutas ni códigos desde el contrato. |
| 3 | `qa-ui-e2e-playwright` | Crear ≥5 escenarios E2E de REQ-04 con locators estables, assertions, arranque/limpieza fiables y sin esperas fijas. | Stack completo local; resolver estrategia de datos y la ambigüedad de validación de nombre. |
| 4A | `qa-performance-k6` | Crear cuatro escenarios requeridos, thresholds separados por tipo de request, métricas/checks y procedimiento de ejecución; producir informe solo con ejecuciones observadas. | Esperar ambiente/capacidad acordados; empezar con smoke; contener stress/spike/soak y permitir parada segura. |
| 4B | `qa-resilience-testing` | Evaluar alcance seguro para fallo/recuperación del Inventory, timeouts/errores actualmente observables y recomendaciones; no agregar una suite separada salvo aprobación. | Puede trabajar en paralelo con k6 solo en planificación; no usar fallos destructivos ni añadir endpoints. |
| 5 | `qa-cicd-pipeline` | Integrar los comandos reales de suites y smoke en GitHub Actions, triggers solicitados, gates y artifacts; sin despliegue por defecto. | Depende de scripts y reportes definidos por 2A–4A; no inventar nombres de scripts. |
| 6 | `qa-deliverables-review` | Reconciliar requisitos, archivos, cantidades mínimas, consistencia de contratos, reproducibilidad y evidencia; reportar brechas sin editar trabajo de otros sin coordinar. | Después de las ejecuciones; verificar estado PASS/FAIL/NOT RUN/BLOCKED sin afirmar evidencia no producida. |
| 7 | Orquestador | Escribir `qa-deliverables/FINAL-REPORT.md`, actualizar matriz y README con comandos comprobados; enumerar approvals pendientes. | Solo tras revisión y ejecución efectiva; no commit/push/deploy. |

### Paralelismo y orden

- 2A y 2B pueden ejecutarse en paralelo después de congelar el contrato compartido.
- UI empieza después de confirmar arranque local y reset de estado.
- k6 y análisis de resiliencia deben respetar límites del entorno; no correr cargas intensas simultáneamente.
- CI se implementa cuando existan scripts que realmente pasan localmente; revisión final solo con resultados verificables.

## Decisiones que deben cerrarse antes de ejecutar

No bloquean el diagnóstico; sí son prerequisitos de ejecución:

1. **Rendimiento:** recursos del entorno, concurrencia máxima segura y duración real; justificar los valores de referencia de k6 y definir parada temprana.
2. **Validación del nombre:** aclarar si el criterio esperado mínimo es el del HTML (`minlength=2`) o el backend (no vacío tras trim); no hacer que QA altere el comportamiento de producto por cuenta propia.
3. **Pruebas concurrentes:** confirmar si se incluye el caso adicional de concurrencia, recomendado por el riesgo R-01.
4. **Entrega:** decidir formato de la presentación/demostración y dónde se almacenarán evidencias; no hay ejecuciones exitosas/fallidas previas que puedan reportarse.
5. **Herramientas/lockfile:** aceptar herramienta de contratos y navegador, y si se autoriza generar lockfile para instalación reproducible antes de configurar `npm ci`.
6. **Resiliencia extra:** confirmar si la evaluación requiere más que el fallo de Inventory ya exigido en integración.

## Estado de esta fase

- Inspección de enunciado/repositorio: **completada**.
- Inventario de servicios e interfaces: **documentado desde código y README**.
- Requisitos, brechas, riesgos y trazabilidad: **documentados**.
- Plan de delegación: **propuesto; especialistas no lanzados**.
- Implementación y pruebas: **NOT RUN / no iniciadas**, de acuerdo con el alcance solicitado.

## Actualización posterior — integración

Se implementó la suite Booking API → Inventory API en `qa-deliverables/02-integration/`, con cinco escenarios del requisito REQ-02 y el comando `npm run test:integration`. Después se añadieron contratos Pact Booking→Inventory en `qa-deliverables/03-contract/` y `npm run test:contract`. La suite UI/E2E `npm run test:e2e` cubre cinco journeys mediante Chromium y fixtures aisladas. Se agregaron perfiles k6 de consulta y un smoke de reserva; las reservas exitosas están limitadas por las dos habitaciones disponibles. El smoke local pasó con 0% de errores y 100% de checks; load/stress/spike no se ejecutaron. Evidencia y limitaciones: [performance-plan.md](../05-performance/performance-plan.md). Integración (5/5), Pact (3 tests; seis interacciones de proveedor) y UI/E2E (5/5) también pasaron localmente. El workflow `.github/workflows/quality-pipeline.yml` separa los jobs de validación, API, UI y rendimiento, y deja el deploy a Render como último gate tras éxito en push a `main`. El workflow completo aún no se ha ejecutado remotamente.
