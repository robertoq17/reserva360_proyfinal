# Estrategia integral de pruebas — Reserva360

## 1. Propósito y objetivos de calidad

Esta estrategia define cómo validar Reserva360 sin desarrollar funcionalidades de negocio. Se basa en el enunciado y en el comportamiento observado en el código y README. Sus objetivos son:

- proteger el flujo principal desde la consulta de habitaciones hasta la reserva confirmada;
- verificar la colaboración Booking API–Inventory API y la compatibilidad de sus interfaces;
- comprobar los journeys de interfaz exigidos;
- medir el comportamiento de consulta y reserva con cargas acotadas en un entorno local;
- impedir que fallos de las suites obligatorias o del smoke de rendimiento pasen los quality gates;
- conservar trazabilidad entre requisitos, riesgos, pruebas y evidencia.

Esta estrategia es una propuesta de pruebas; no certifica conformidad con un estándar ni afirma resultados que todavía no se han ejecutado.

## 2. Contexto y arquitectura

Reserva360 es una aplicación académica en Node.js/Express con frontend estático y dos APIs REST:

```text
Navegador → Frontend + Gateway :3000
                 ├─ Inventory API :4001
                 └─ Booking API :4002 → Inventory API :4001
```

- **Frontend + Gateway:** sirve `public/`, enruta `/api/inventory/...` y `/api/bookings/...`, y expone `GET /api/health`.
- **Inventory API:** expone `GET /health`, `GET /rooms`, `GET /rooms/:id`, `GET /rooms/:id/availability` y `POST /rooms/:id/reserve`; contiene habitaciones en memoria.
- **Booking API:** expone `GET /health`, `GET /bookings` y `POST /bookings`; valida los datos, consulta disponibilidad y solicita reservar en Inventory antes de registrar una reserva `CONFIRMED`.
- **Estado:** R101 y R102 empiezan disponibles; R103 no disponible. Habitaciones y reservas viven en memoria y se reinician al reiniciar los procesos.

El inventario detallado de request/response/status observados está en [assignment-analysis.md](../00-intake/assignment-analysis.md). Este documento no añade rutas, servicios ni reglas de negocio.

## 3. Alcance

### Dentro del alcance

- Consulta de habitaciones, detalle y disponibilidad; respuestas para habitación no existente.
- Reserva de una habitación disponible, rechazo de habitación no disponible y consulta de reservas.
- Validación existente en Booking: `customerName` no vacío tras `trim()`, `roomId` string, `nights` entero de 1 a 30.
- Manejo de errores de Inventory en Booking y en Gateway, incluyendo los estados documentados.
- Compatibilidad entre Booking (consumidor) e Inventory (proveedor).
- Los cinco journeys UI/E2E definidos por el enunciado.
- Escenarios k6 de consulta y reserva dentro de límites acordados y en ambiente aislado.
- Integración de los comandos reales de test y smoke k6 a CI/CD, con evidencia.

### Fuera del alcance

- Añadir, cambiar o corregir funcionalidad de negocio como parte de QA.
- Login, permisos, pagos, cancelaciones, nuevas búsquedas o persistencia durable: no se observan en el código ni son requisitos del enunciado.
- Pruebas contra producción o servicios compartidos; carga destructiva.
- Despliegue automático: el enunciado lo declara opcional y requiere un ambiente y aprobación explícitos.
- Pentest, certificación de seguridad o afirmación de cumplimiento normativo. No hay un requisito de seguridad dedicado ni autenticación implementada.

## 4. Journeys críticos

1. **Consultar disponibilidad:** la página llama al Gateway, que obtiene Inventory `/rooms`; muestra habitaciones y disponibilidad.
2. **Elegir y reservar:** la UI ofrece en el selector solo habitaciones disponibles. El navegador envía huésped, habitación y noches a Booking a través del Gateway.
3. **Confirmar reserva:** Booking valida, consulta `GET /rooms/:id/availability`, solicita `POST /rooms/:id/reserve` y registra la reserva solo si Inventory acepta. Booking responde 201 con una reserva `CONFIRMED`.
4. **Rechazar operación:** Booking debe propagar 404/409 funcionales o responder 503 si Inventory no está accesible, sin registrar una reserva confirmada.
5. **Actualizar UI:** luego del éxito, la UI presenta la confirmación, recarga habitaciones y muestra la nueva reserva.

## 5. Registro y priorización de riesgos

Probabilidad e impacto son estimaciones iniciales para ordenar pruebas, no datos históricos. Priorizar por impacto en reserva/integridad, posibilidad de ocurrencia y cobertura ausente; recalibrar después de las ejecuciones.

| ID | Modo de fallo / consecuencia | Probabilidad | Impacto | Prioridad | Mitigación | Verificación |
|---|---|---:|---:|---|---|---|
| R-01 | Intentos concurrentes compiten por una habitación; potencial de confirmaciones duplicadas o conflicto mal manejado. El handler de Inventory comprueba y cambia estado síncronamente por proceso, por lo que el resultado esperado del segundo intento debe verificarse y no presumirse defectuoso. | Media | Alto | Alta | Mantener cobertura explícita de conflicto y, si el presupuesto lo permite, doble intento simultáneo. | Integración adicional: como máximo una confirmación para una habitación; el otro intento recibe rechazo coherente; inventario y lista de reservas quedan consistentes. |
| R-02 | Error, 404 o 409 de Inventory se traduce mal y Booking crea una reserva incorrecta. | Media | Alto | Alta | Probar las ramas funcionales y de fallo con servicios aislados. | Integración: status/código esperado y ausencia de booking `CONFIRMED` tras rechazo o caída. |
| R-03 | Estado en memoria contamina resultados entre pruebas o workers. | Alta | Alto | Alta | Reiniciar procesos por escenario/suite y serializar casos que mutan el inventario. | Repetición desde estado inicial; R101/R102 disponibles, R103 no disponible y reservas vacías al iniciar procesos nuevos. |
| R-04 | Cambio de método, ruta, forma de request/response o errores rompe al consumidor. | Media | Alto | Alta | Contrato explícito del Booking consumidor y verificación frente a Inventory real. | Contratos verifican métodos, paths, campos, status 200/404/409 y estructura de error. |
| R-05 | Expectativas distintas de validación entre interfaz y API producen resultados confusos. | Media | Medio | Media | Registrar y elevar la diferencia; no cambiar el criterio sin decisión del responsable del producto/enunciado. | UI/API diagnóstico para nombre de un carácter; documentar decisión antes de convertirla en gate. |
| R-06 | Sin lockfile ni scripts de test, CI no es reproducible o ejecuta comandos inexistentes. | Alta | Medio | Alta | Elegir runner, scripts y versionar lockfile antes de usar `npm ci`. | Instalación limpia y workflow ejecutan exactamente scripts existentes. |
| R-07 | Stress/soak afecta el ambiente o arroja resultados engañosos por falta de capacidad/datos. | Media | Alto | Alta | Ambiente local desechable, límites y condición de parada; no ejecutar carga fuera de ese ambiente. | Registrar configuración y métricas; detener ante inestabilidad o contaminación del entorno. |
| R-08 | Regresión de UI o del recorrido completo escapa a pruebas API. | Media | Medio-alto | Media-alta | E2E con datos controlados, assertions y locators robustos. | Cinco journeys UI completan con evidencia de DOM y estado final. |

## 6. Enfoque por nivel y criterio de aceptación

Los conteos marcados como mínimos provienen del enunciado. El nivel unitario es complementario: el brief no fija un mínimo unitario.

| Nivel | Qué validar y por qué | Escenarios | Herramienta propuesta | Criterio de aceptación |
|---|---|---|---|---|
| Unitario | Lógica determinista pura, aislada de red, procesos y navegador; errores se localizan con rapidez. No hay actualmente módulos puros exportados ni runner. | Si se separan helpers sin cambiar comportamiento: límites de validación de noches (1/30 válidos; 0/31/no entero inválidos), rechazo de nombre vacío y conversión/mapeo de errores. No probar Express o Inventory real como “unitario”. | Node.js `node:test` + `node:assert/strict` (incluidos desde Node 20; sin añadir framework para esta capa). | Cada helper probado con casos límite y assertions; no se exige mínimo de casos ni cobertura porcentual del brief. Si requiere refactor productivo no justificado, no forzar extracción; cubrirlo en integración. |
| Integración | Interacción observable a través de HTTP entre Booking e Inventory reales; distingue comportamiento distribuido de contrato estructural. | **Mínimo 5:** (1) éxito; (2) habitación no disponible; (3) habitación inexistente; (4) datos inválidos antes de contactar Inventory; (5) Inventory inaccesible, 503 controlado y sin reserva confirmada. Concurrencia/doble intento es adicional recomendado por R-01. | `node:test` + `fetch` de Node; iniciar procesos reales con los scripts de servicio y consultar HTTP. Para probar “no contacta Inventory” en el caso inválido, usar un servidor local instrumentado solo para contar llamadas; los demás casos deben pasar por Inventory real. | Los cinco escenarios pasan con assertions sobre status, body, estado/listado de Booking y llamadas donde aplique. Datos aislados; no basta con imprimir logs. |
| Contrato | Compatibilidad entre Booking consumidor e Inventory proveedor: ruta/método, request, response, campos requeridos, status y error estable. No sustituye integración de negocio ni solo valida JSON parseable. | **Mínimo 5 verificaciones:** disponibilidad 200; habitación inexistente 404; habitación no disponible/conflicto 409; reserva Inventory exitosa 200; estructura estable del error del proveedor en respuestas 404/409. | Pact JS V3: consumer test con Booking real contra mock server Pact y provider verification de interacciones contra Inventory real. Es consumer-driven, deja contrato compartible en archivo y no requiere broker para este repositorio. | Las cinco verificaciones pasan; el proveedor real satisface status/header/body matching y el consumidor emite método/path/body esperados. El contrato de tipo incompatible debe fallar la verificación; CI dedicado corre `npm run test:contract`. |
| UI/E2E | Recorrido de negocio completo por navegador, Gateway y APIs; detecta errores de wiring, feedback y actualización que API aislada no cubre. | **Mínimo 5:** pantalla/listado; R103 no seleccionable; reserva válida y confirmación; formulario incompleto/ inválido con validación comprensible; habitación ya no disponible y reserva presente después del éxito. | Playwright, recomendado por soporte de browser automation y assertions web. Usar `getByRole`, `getByLabel` y texto visible; evitar XPath y sleeps fijos. Fixture local aísla los tres procesos en puertos disponibles por test. | `npm run test:e2e`: cinco escenarios PASS local; reserva confirmada y reflejada en la UI; validaciones nativas impiden requests inválidos. |
| Rendimiento | Latencia, tasa de error, volumen y estabilidad en endpoints representativos del flujo; distingue carga habitual y degradación controlada. | **Cuatro perfiles:** smoke 1 VU/1 min con dos reservas únicas; load hasta 20 VUs/8 min; stress hasta 60 VUs/9 min; spike hasta 40 VUs/3 min 40 s. Load/stress/spike sólo hacen consultas repetibles mientras no exista fixture/reset de inventario. | k6. Métricas por transacción, incluyendo `http_req_duration`, `http_req_failed`, `http_reqs`, `checks`, p90/p95 y checks de estado/negocio. | Smoke local PASS con checks funcionales y thresholds; load, stress y spike diseñados pero NOT RUN. p95 GET <800 ms y flujo de reserva <1500 ms provienen del enunciado; p90 es provisional. No declarar p95 de reserva bajo carga a partir de dos reservas smoke. |
| Resiliencia | Respuesta y recuperación ante indisponibilidad de la dependencia, sin provocar fallos fuera del stack desechable. El caso de Inventory inaccesible es obligatorio dentro de integración; suite independiente no es un mínimo explícito. | Detener/arrancar solo Inventory local: Booking responde 503 al intento y no confirma reserva; tras recuperación, llamada válida vuelve a funcionar. No afirmar comportamiento de timeout, retry o circuit breaker: no se observan configurados. | Harness Node.js `node:test` + `child_process` para gestionar procesos locales; no se requiere plataforma de chaos engineering. | Fallo y recuperación reproducibles, procesos detenidos al terminar, reserva ausente durante la falla y flujo correcto tras reinicio. Pruebas adicionales quedan fuera hasta aprobación. |
| Seguridad | Identificar el límite de alcance: no hay authn/authz ni requisito de seguridad dedicado. La validación funcional de inputs no equivale a una auditoría de seguridad. | Solo assertions funcionales de payloads inválidos dentro de integración; no pentest, fuzzing agresivo ni pruebas contra despliegue. | No se selecciona herramienta de pentest en esta fase. | No se declara seguridad validada. Si se solicita evaluación de seguridad, definir alcance y autorización por separado. |

### Limitación de datos para rendimiento de reservas

El inventario expone solo dos habitaciones disponibles al inicio, el estado es en memoria y no hay endpoint de reset/seed. Una carga repetida de reservas consume R101/R102; las solicitudes posteriores reciben conflicto y no representan reservas exitosas. **No se debe reportar ese resultado como throughput de reservas exitosas ni ocultar los conflictos.**

Se aplica por ahora la opción 1: se reservan R101 y R102 una sola vez en el smoke con procesos recién iniciados; load/stress/spike se centran en lecturas y no alteran el inventario. El p95 de reservas exitosas bajo carga y su gate siguen **OPEN QUESTION** hasta acordar fixture/reset sintético autorizado. No usar IDs/endpoints adicionales ni cambiar la aplicación para sortear la limitación.

## 7. Datos, ambiente, dependencias y aislamiento

- **Runtime:** Node.js 20 o superior (el proyecto declara `engines.node >=20`); npm. Ejecución observada en el ambiente de análisis: Node 26.13.1, npm 11.20.0.
- **Ambiente:** local, aislado y desechable; nunca producción ni servicios compartidos. Puertos de la aplicación: gateway 3000, Inventory 4001, Booking 4002. El arrancador actual fija esos puertos; las APIs y gateway individuales permiten variables de entorno para procesos separados.
- **Datos sintéticos:** fixture inicial R101/R102 disponibles y R103 no disponible; huéspedes falsos como `QA Usuario 01`. No incluir datos personales reales.
- **Reset:** reiniciar los procesos que mantienen inventario y reservas entre escenarios que mutan estado. No existe API de reset; no asumir que reiniciar solo Gateway reinicia datos. Serializar pruebas mutativas si comparten proceso.
- **Dependencias:** `package.json` declara Express, Pact JS 16.5.0 y Playwright Test como devDependencies; k6 CLI está instalado en el ambiente local (no como dependencia npm). Hay scripts para integración, contrato, UI/E2E y smoke de rendimiento.
- **Arranque base:** README documenta `npm install` y `npm start`; no hay comando de build o lint. El workflow deberá invocar scripts que existan y se verifiquen, no nombres inventados.
- **Paralelismo:** evitar que workers compartan los procesos y puertos con estado. Si se habilita paralelismo, cada worker requiere procesos/puertos independientes o fixtures y cleanup confiables.

## 8. Matriz de cobertura y evidencia

Los artefactos de integración ya están implementados; los demás destinos son propuestos. Los IDs REQ-01..REQ-08 están definidos en [assignment-analysis.md](../00-intake/assignment-analysis.md), y los riesgos en esta estrategia.

| Requisito | Riesgo | Nivel | Artefacto propuesto | Evidencia esperada |
|---|---|---|---|---|
| REQ-01 | R-01..R-08 | Estrategia/todos | `qa-deliverables/01-strategy/test-strategy.md` | Alcance, ≥5 riesgos con probabilidad/impacto/mitigación/prioridad, herramientas, ambientes, criterios, gates y métricas. |
| REQ-02 | R-01, R-02, R-03 | Integración | [booking-inventory.integration.test.js](../02-integration/tests/booking-inventory.integration.test.js), [integration-test-plan.md](../02-integration/integration-test-plan.md) | Cinco casos exigidos implementados; dos ejecuciones observadas con 5/5 PASS; concurrencia adicional recomendada aún no cubierta. |
| REQ-03 | R-04 | Contrato | `qa-deliverables/03-contract/pacts/`, `tests/booking-inventory.pact.test.js`, `.github/workflows/quality-pipeline.yml` | Pact V3: consumer request, seis interacciones verificadas contra proveedor real, mismatch negativo detectado; gate en el job `api-tests`. |
| REQ-04 | R-05, R-08 | UI/E2E | [reserva360.e2e.spec.js](../04-ui-e2e/tests/reserva360.e2e.spec.js), [ui-e2e-plan.md](../04-ui-e2e/ui-e2e-plan.md) | Cinco journeys PASS local con assertions verificables, procesos/datos aislados y trace/screenshot ante fallo; job `ui-test` configurado. |
| REQ-05 | R-01, R-03, R-07 | Rendimiento | [reserva360.js](../05-performance/reserva360.js), [performance-plan.md](../05-performance/performance-plan.md) | Cuatro perfiles configurados; smoke con resultados/summary real. Los demás perfiles NOT RUN; carga de reservas exitosas requiere fixture de datos autorizada. |
| REQ-06 | R-04, R-06, R-07 | CI/CD | `.github/workflows/` | Workflow para PR a `main` y push a `main`; gates sobre comandos reales y smoke k6; artifacts de reportes. |
| REQ-07 | R-06, R-08 | Documentación/entrega | `README.md`, `qa-deliverables/FINAL-REPORT.md`, presentación/demostración | Comandos reproducibles, evidence logs/reportes y estados veraces; no atribuir resultados no ejecutados. |
| REQ-08 | R-03, R-05, R-07 | Todos | Configuración de datos, fixtures, scripts y documentación | Node ≥20, puertos reales, datos sintéticos, aislamiento, aserciones, sin carga en producción ni lógica de negocio añadida. |

## 9. Entrada, salida, defectos y gates

### Entrada

- Node.js ≥20 disponible y dependencias instaladas desde lockfile una vez que exista.
- Servicios arrancan en puertos acordados y responden a sus health checks.
- Ambiente local aislado y libre de procesos previos que compartan puertos/estado.
- Inventario de interfaces acordado con el código fuente; decisión de validación de nombre documentada para cualquier assertion relativa a un carácter.
- Para pruebas de carga: límites del entorno y plan de parada definidos; target confirmado como local.

### Salida y quality gates propuestos

- Los mínimos de integración, contrato y UI del enunciado están satisfechos con assertions, no solo logs.
- Todos los escenarios requeridos pasan en el ambiente aislado; defectos bloqueantes/críticos sin resolver bloquean la aceptación.
- El smoke k6 valida checks funcionales y cumple los thresholds acordados; usar inicialmente los valores indicados en REQ-05, sujeto a baseline/confirmación.
- El workflow falla ante suite obligatoria fallida o threshold smoke incumplido y publica artifacts, incluso si hay fallo.
- Cada requisito tiene prueba/evidencia o estado explícito `NOT RUN`, `BLOCKED` o `OPEN QUESTION`.
- La suite de rendimiento incluye reporte y análisis reproducible; resultados no se presentan como capacidad productiva.

### Suspensión y reanudación

- Suspender carga si el target no se confirma local/aislado, si aumenta el riesgo de afectar otros servicios, si el stack pierde estabilidad o si los datos dejan de ser deterministas.
- Suspender una suite si un proceso requerido no está saludable, el puerto está ocupado, el reset falla o la evidencia apunta a datos compartidos.
- Reanudar solo después de confirmar el target, iniciar un stack limpio, restaurar fixtures y registrar la causa de la suspensión.

### Severidad y política de regresión

- **S1 Crítico:** pérdida/inconsistencia de reserva o riesgo de afectar producción/servicio compartido; bloquea ejecución y aceptación.
- **S2 Alto:** flujo esencial o dependencia falla, se confirma reserva incorrectamente, o gate obligatorio no detecta fallo; bloquea la aceptación hasta resolución o excepción documentada.
- **S3 Medio:** comportamiento secundario incorrecto o mensaje/estado confuso sin pérdida de integridad; registrar y priorizar antes de entrega.
- **S4 Bajo:** issue visual/documental menor sin impacto de flujo; registrar y corregir según capacidad.

Clasificación propuesta para triage; la prioridad del defecto la acuerdan QA y responsable del producto. Cada corrección debe ejecutar el caso que fallaba y las suites obligatorias afectadas. No reducir assertions ni thresholds para convertir fallos en PASS sin revisión y justificación registrada.

## 10. CI/CD propuesto

1. Trigger en pull request dirigido a `main` y en push/integración a `main`.
2. Checkout, setup de Node 20 o superior y `npm ci` cuando el lockfile esté versionado.
3. Validar sintaxis JavaScript en el job `build`; no existe un script de compilación o de pruebas unitarias en `package.json`.
4. Ejecutar integración y contratos en `api-tests`, y UI en `ui-test`, con los comandos reales del proyecto.
5. Levantar stack controlado y ejecutar smoke k6 con thresholds en el job `performance-smoke`.
6. Fallar los gates ante cualquier suite obligatoria fallida, assertion rota o threshold smoke incumplido.
7. Publicar logs/reportes/artifacts aun cuando un job falle, para diagnóstico.
8. Solicitar despliegue a Render al final, sólo en push a `main` después de pasar todos los jobs, mediante el secret `RENDER_DEPLOY_HOOK`.
8. Ejecutar load en main o programado y stress/spike/soak bajo demanda únicamente en entorno local de capacidad acordada. El despliegue es opcional, fuera del alcance inicial y requiere aprobación.

La estrategia no propone un nombre de script npm que todavía no existe ni afirma que haya un pipeline previo.

## 11. Métricas

- **Cobertura de requisitos:** requisitos con caso(s) y evidencia / total de requisitos aplicables; informar también `NOT RUN`, `BLOCKED` y `OPEN QUESTION`.
- **Cobertura de riesgo:** riesgos con al menos una verificación / riesgos priorizados; no confundir con cobertura de líneas.
- **Pass rate:** casos aprobados / casos ejecutados, separado por suite y ejecución; listar fallas y skips, no ocultarlos en el agregado.
- **Defectos escapados:** defectos detectados después de aceptar la entrega, clasificados por severidad y vinculados al requisito/riesgo omitido. No existe baseline histórico.
- **Rendimiento:** `http_req_duration` p50/p90/p95, `http_req_failed`, `http_reqs`, checks y conteo de respuestas por status, segmentados por consulta y reserva.
- **Confiabilidad:** transacciones confirmadas válidas / intentos válidos; errores funcionales por status; reservas confirmadas luego de fallo deben ser cero en los casos probados.
- **Ejecución CI:** porcentaje de workflows con gates obligatorios aprobados y tiempo de ejecución; artifacts disponibles para todas las ejecuciones.

No se fijan objetivos numéricos de cobertura de líneas o pass rate global distintos a los mínimos/thresholds del enunciado.

## 12. Supuestos y preguntas abiertas

### Supuestos

- Se usarán Node.js 20, herramientas sugeridas por el enunciado y un ambiente local aislado.
- El estado se restablece reiniciando los procesos; no se añade endpoint de reset ni lógica de negocio.
- La comparación de contratos refleja la implementación actual y los requisitos descritos, no una API futura.
- Los thresholds k6 de la guía son objetivos iniciales de laboratorio, no SLA de producción.

### Preguntas abiertas

1. **Datos de rendimiento de reserva:** ¿se autoriza fixture de prueba aislado para generar suficientes reservas sintéticas o se limitará la medición de reserva exitosa a smoke? Sin decisión, la medición de reserva bajo carga no será representativa.
2. **Validación del nombre:** ¿la longitud mínima esperada es dos caracteres (HTML) o basta con no vacío (API)? Hasta decisión, marcar prueba diferencial como diagnóstico, no como criterio de negocio.
3. **Carga segura:** ¿qué recursos de máquina, concurrencia máxima y duración se permiten para load/stress/spike o soak? Ajustar VU a esa capacidad.
4. **Contrato/versionado:** Pact JS 16.5.0 / Pact V3 está implementado; confirmar si el curso requiere publicar contratos a un Pact Broker. El repositorio conserva el pacto generado sin credenciales externas.
5. **Lockfile/CI:** `npm ci` pasó desde el lockfile con Pact y Playwright. k6 smoke pasó localmente; load/stress/spike y el pipeline completo requieren ejecución/control local adicional.
6. **Resiliencia adicional:** confirmar si el curso requiere suite más allá del caso Inventory no disponible ya exigido por integración.

## Estado actual

Las suites de integración (5/5), contratos Pact (3 tests, seis interacciones de proveedor) y UI/E2E (5/5) pasaron localmente; evidencias: [integration-test-plan.md](../02-integration/integration-test-plan.md), [contract-map.md](../03-contract/contract-map.md) y [ui-e2e-plan.md](../04-ui-e2e/ui-e2e-plan.md). El smoke k6 local pasó con 0% de errores y 100% de checks; el flujo de reserva sólo tiene dos muestras. Los perfiles load/stress/spike quedan NOT RUN; resultados en [performance-plan.md](../05-performance/performance-plan.md). El workflow completo está implementado y validado localmente; no se ha observado una ejecución remota de GitHub Actions ni se ha invocado el webhook de Render desde esta sesión.
