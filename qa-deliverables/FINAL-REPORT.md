# Informe final de auditoría QA — Reserva360

## Evaluación general: READY WITH GAPS

La entrega contiene pruebas de integración, contrato, UI/E2E y rendimiento; los comandos locales revisados pasaron. Además, la ejecución remota más reciente del workflow completó con éxito los jobs de build-validation, API, UI/E2E, performance smoke y deploy, y publicó artefactos de API, UI y rendimiento. No se encontró una suite unitaria independiente, por lo que no se presenta como ejecutada ni se inventa un job unitario.

La evidencia es suficiente para confirmar los gates existentes, pero quedan brechas de calidad y documentación antes de considerar la entrega plenamente trazable: el job llamado `build` sólo valida sintaxis y omite el JavaScript de `public/`; el test negativo Pact acepta errores demasiado amplios; los documentos no reflejan el estado actual; y el JSON de k6 presenta estados de threshold ambiguos frente a la salida PASS. Tampoco se probó la concurrencia de reservas ni se ejecutaron los perfiles k6 de mayor duración.

## Cobertura de requisitos

| Requisito | Evaluación | Evidencia y límite |
|---|---|---|
| REQ-01 — Estrategia basada en riesgos | Parcial | La estrategia contiene riesgos priorizados y niveles de prueba; hay contradicciones con el workflow y la matriz aún conserva estados previos. Ver [test-strategy.md](01-strategy/test-strategy.md#L46) y [traceability-matrix.md](00-intake/traceability-matrix.md#L7). |
| REQ-02 — Integración Booking–Inventory | Cumplido | Cinco escenarios con assertions sobre servicios HTTP reales y casos explícitos de validación/fallo; 5/5 PASS local. El job remoto de API también pasó. Ver [booking-inventory.integration.test.js](02-integration/tests/booking-inventory.integration.test.js#L159). |
| REQ-03 — Contratos | Cumplido con observación | Pact ejecuta generación, verificación del provider y un caso negativo; la suite local (3 tests) y el job remoto pasaron. La aserción del caso negativo no identifica con precisión la causa del error. Ver [booking-inventory.pact.test.js](03-contract/tests/booking-inventory.pact.test.js#L328). |
| REQ-04 — UI/E2E | Cumplido con mejora recomendada | Cinco journeys Playwright pasaron local y remotamente. La prueba de validación sólo requiere que el mensaje nativo no esté vacío, no que sea específico o comprensible. Ver [reserva360.e2e.spec.js](04-ui-e2e/tests/reserva360.e2e.spec.js#L48). |
| REQ-05 — Rendimiento | Parcial | Smoke y `ci-smoke` están configurados con thresholds; el smoke corto pasó local y en CI. `load`, `stress` y `spike` están configurados, pero no se ejecutaron. No hay evidencia de capacidad sostenida de reservas exitosas. Ver [reserva360.js](05-performance/reserva360.js#L25) y [performance-plan.md](05-performance/performance-plan.md). |
| REQ-06 — CI/CD | Cumplido para la ejecución observada | La ejecución remota #5 terminó en éxito en todos los jobs, incluido deploy, y publicó tres artefactos. El job de deploy sólo confirma que Render aceptó la solicitud; no prueba la salud posterior del servicio. No hay job unitario porque no existe script de unit tests. Ver [quality-pipeline.yml](../.github/workflows/quality-pipeline.yml#L19). |
| REQ-07 — Entrega reproducible | Parcial | Este informe completa el artefacto solicitado. La presentación/demostración continúa pendiente según la matriz; hay además información obsoleta en planes y estados. Ver [traceability-matrix.md](00-intake/traceability-matrix.md#L13). |
| REQ-08 — Ejecución segura y estable | Parcial | El smoke CI es acotado y la configuración de k6 restringe destinos no locales salvo autorización explícita. Sigue pendiente validar la concurrencia y acordar fixture/baseline para carga de reservas. Ver [reserva360.js](05-performance/reserva360.js#L1) y [test-strategy.md](01-strategy/test-strategy.md#L95). |

## Hallazgos priorizados

### F-01 — Media: el job `build` no produce un build y deja fuera el frontend

`npm run build` invoca `scripts/build.js`, que ejecuta `node --check` sobre archivos JavaScript seleccionados. No genera artefactos de compilación y la lista de directorios no incluye `public/`, donde reside el frontend. El job pasó, pero ese resultado sólo demuestra la sintaxis de los archivos incluidos, no un build completo de la aplicación.

**Corrección recomendada:** documentar claramente el gate como validación sintáctica e incluir `public/` en la validación; sólo llamarlo build de compilación si el proyecto adopta un proceso real que genere/valide artefactos.

Referencias: [package.json](../package.json#L8), [build.js](../scripts/build.js#L7), [quality-pipeline.yml](../.github/workflows/quality-pipeline.yml#L19).

### F-02 — Media: PACT-03 puede pasar por un error ajeno al mismatch esperado

El caso verifica que ocurrió un error y que su mensaje contiene `fail`, `mismatch` o `error`. Un fallo de infraestructura u otra causa con esas palabras podría satisfacer la prueba aunque el provider no hubiera rechazado el contrato por la incompatibilidad boolean/string.

**Corrección recomendada:** comprobar el resultado estructurado del verificador y que identifique la interacción/campo `available` y el tipo esperado/recibido, manteniendo el caso negativo aislado.

Referencia: [booking-inventory.pact.test.js](03-contract/tests/booking-inventory.pact.test.js#L361).

### F-03 — Media: documentación y matriz de trazabilidad desactualizadas

La matriz todavía dice que REQ-06 espera ejecución remota y que REQ-07 está pendiente; la ejecución #5 ya terminó con éxito y este informe ya existe. También presenta REQ-01/REQ-08 como pendientes. El plan UI afirma que la suite no se ejecuta en CI, y el plan de estrategia dice que no hay build y que el despliegue automático está fuera del alcance, aunque el workflow incluye ambos gates. El plan de diagnóstico conserva el estado “NOT RUN” junto a resultados posteriores.

**Corrección recomendada:** actualizar estados y decisiones en una pasada coherente, distinguir el snapshot inicial de la situación actual y dejar load/stress/spike y la presentación como pendientes.

Referencias: [traceability-matrix.md](00-intake/traceability-matrix.md#L7), [ui-e2e-plan.md](04-ui-e2e/ui-e2e-plan.md#L41), [test-strategy.md](01-strategy/test-strategy.md#L51), [diagnostic-and-delegation-plan.md](00-intake/diagnostic-and-delegation-plan.md#L139).

### F-04 — Media: el resumen JSON de k6 no es evidencia inequívoca de thresholds aprobados

En `smoke-summary.json`, las entradas de `thresholds` aparecen como `false` (por ejemplo, duración de reserva y lista de habitaciones), mientras que las ejecuciones observadas terminaron con código 0 y la salida de consola marcó los thresholds como aprobados. No se debe interpretar el JSON como PASS ni FAIL sin resolver esta discrepancia del formato/exportador. El artefacto de rendimiento de CI fue publicado, pero no se inspeccionó su contenido ZIP en esta auditoría.

**Corrección recomendada:** confirmar la semántica del formato exacto de k6 instalado en CI; regenerar y validar el resumen contra el estado real del proceso, y publicar un resultado legible que no convierta aprobaciones en valores ambiguos.

Referencia: [smoke-summary.json](05-performance/smoke-summary.json#L88).

### F-05 — Media, riesgo recomendado: no se prueba el doble intento concurrente de reserva

No hay un escenario que intente reservar simultáneamente la misma habitación y confirme que como máximo una reserva quede confirmada y el inventario permanezca consistente. El enunciado lo recomienda como caso adicional, no como mínimo obligatorio.

**Corrección recomendada:** añadir el caso sólo con estado de prueba aislado/resettable y aserciones sobre resultado de ambas solicitudes, inventario y reservas; no asumir el comportamiento actual del handler.

Referencias: [enunciado-proyecto-final.md](../docs/enunciado-proyecto-final.md#L41), [integration-test-plan.md](02-integration/integration-test-plan.md#L21).

### F-06 — Baja: el mensaje de validación UI sólo se comprueba como no vacío

La prueba verifica que el navegador produce un mensaje nativo, pero no comprueba que el control y el mensaje expliquen qué debe corregir el usuario. Esto limita la regresión de usabilidad, aunque no invalida el bloqueo del envío.

**Corrección recomendada:** verificar el atributo de accesibilidad/estado y el mensaje esperado si la aplicación ofrece uno estable y localizado; de otro modo, documentar que se valida la restricción HTML nativa.

Referencia: [reserva360.e2e.spec.js](04-ui-e2e/tests/reserva360.e2e.spec.js#L64).

## Duplicaciones y cobertura

- No se identificó duplicación dañina. Integración, Pact y UI recorren algunos flujos funcionales coincidentes, pero validan límites distintos: comportamiento HTTP entre servicios, compatibilidad del contrato y experiencia de usuario.
- El perfil `ci-smoke` repite deliberadamente el flujo del smoke corto para limitar la duración en CI; no sustituye load, stress o spike.
- No existe suite unitaria ni script `test:unit`; no se reporta como prueba ejecutada ni como requisito cubierto por integración.
- El test de booking exitoso sólo puede consumir el inventario sintético disponible; el plan reconoce que una prueba de carga sostenida de reservas necesita fixture/reset autorizado.

## Evidencia de ejecución

### Comandos locales observados

| Comando / prueba | Resultado |
|---|---|
| `npm run build` | **PASS** — validación sintáctica reportada para 10 archivos; no es compilación y omite `public/`. |
| `npm run test:integration` | **PASS** — 5/5 escenarios. |
| `npm run test:contract` | **PASS** — 3 tests; el mismatch negativo esperado fue rechazado. |
| `npm run test:e2e -- --reporter=html,list` | **PASS** — 5/5 pruebas Playwright. |
| k6 `ci-smoke` con export de resumen temporal | **PASS** — salida de ejecución aprobada; se observó discrepancia entre la salida y los booleanos del resumen. |
| `git diff --check` | **PASS** — sin errores de whitespace en el worktree revisado. |
| k6 `load`, `stress`, `spike` | **NOT RUN** — sólo están configurados; no se atribuyen resultados. |
| Unit tests independientes | **NOT RUN / no aplicable** — no hay script ni suite unitaria en `package.json`. |

Node local observado: v26.13.1. El workflow configura Node 20; la ejecución remota terminó con éxito, pero esta auditoría no comparó diferencias de comportamiento entre ambas versiones.

### Ejecución remota y artefactos

Se consultó en modo lectura el workflow [Reserva360 quality gates — run #5](https://github.com/robertoq17/reserva360_proyfinal/actions/runs/48540698659), commit `78713d54e8972bba383914dd8fd40c39715ca6e1`, en `main`. Resultado: **success**. Los cinco jobs reportados fueron Build validation, API integration and contract tests, UI/E2E tests, Performance smoke test y Deploy to Render. Se publicaron tres artefactos: `reserva360-api-test-evidence`, `reserva360-ui-test-evidence` y `reserva360-performance-evidence`.

El job de deploy ejecutó la solicitud a Render y terminó en éxito; el workflow sólo considera éxito una respuesta HTTP 2xx. **No se ejecutó un deploy durante esta auditoría** y no se verificó la disponibilidad/versión desplegada del servicio después de esa solicitud. La configuración no declara un GitHub Environment con aprobación manual; si se requiere revisión humana, debe configurarse y probarse en los ajustes del repositorio.

## Preguntas y gates humanos pendientes

1. ¿Se exige aprobación manual antes de cada solicitud de deploy a Render, o basta el gate automático de `main`?
2. ¿Qué fixture/reset sintético se autoriza para probar concurrencia y carga de reservas sin contaminar datos?
3. ¿Qué baseline y capacidad del entorno se usarán para decidir si ejecutar load/stress/spike y aceptar sus thresholds?
4. ¿Quién actualizará/validará el contenido descargable de los artefactos k6 y la presentación/demostración final?

## Lista priorizada de correcciones

1. **P1:** hacer verificable el resultado de thresholds k6 en el JSON y en los artefactos del workflow.
2. **P1:** acotar PACT-03 al mismatch esperado para impedir falsos positivos por errores ajenos.
3. **P1:** reconciliar la matriz de trazabilidad, estrategia, plan UI y diagnóstico con el workflow y la ejecución remota observada.
4. **P2:** clarificar el alcance del job `build`; incluir `public/` en validación sintáctica o definir un build real si se requieren artefactos compilados.
5. **P2:** diseñar y ejecutar el test recomendado de doble reserva concurrente con fixture/reset autorizado.
6. **P2:** confirmar el requisito de aprobación del deploy y añadir un gate de GitHub Environment si corresponde; agregar comprobación de salud post-deploy si el entorno ofrece endpoint/criterio documentado.
7. **P3:** reforzar la aserción de validación UI y completar las ejecuciones documentadas de rendimiento de larga duración sólo en un entorno autorizado y con límites acordados.
