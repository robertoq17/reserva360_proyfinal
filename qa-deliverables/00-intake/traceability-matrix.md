# Matriz inicial de trazabilidad — Reserva360

Esta matriz desglosa los requisitos del enunciado y establece el trabajo requerido. Los artefactos indicados son destinos propuestos para la fase de implementación; **pendiente** significa que todavía no existe evidencia automatizada.

| Req. | Riesgo / impacto | Nivel | Responsable especializado | Artefacto propuesto | Evidencia de aceptación | Dependencia | Estado |
|---|---|---|---|---|---|---|---|
| REQ-01 | Fallos de reserva o de servicio no priorizados ni prevenidos; impacto alto. | Estrategia / todos | `qa-test-strategy` | `qa-deliverables/01-strategy/test-strategy.md` | Alcance, ≥5 riesgos con probabilidad/impacto/mitigación/prioridad, niveles justificados, herramientas, ambientes/datos, criterios y métricas/gates. | Baseline y contratos reales documentados en este intake. | Pendiente |
| REQ-02 | Booking e Inventory divergen o una falla deja una reserva confirmada; impacto alto. | Integración API | `qa-integration-testing` | `qa-deliverables/02-integration/tests/booking-inventory.integration.test.js`; `qa-deliverables/02-integration/integration-test-plan.md`; `npm run test:integration` | 5 escenarios con assertions; dos ejecuciones observadas con 5/5 PASS. Tres escenarios usan ambos servicios reales; los casos de no invocación y fallo usan fixtures locales explícitos. | Inventario de interfaces y estrategia disponibles. | Completado |
| REQ-03 | Cambios incompatibles de ruta, payload, status o error; impacto alto. | Contrato API | `qa-contract-testing` | `qa-deliverables/03-contract/pacts/`, `qa-deliverables/03-contract/tests/booking-inventory.pact.test.js`, `qa-deliverables/03-contract/contract-map.md`, `.github/workflows/quality-pipeline.yml` | Pact V3 con 6 interacciones verificadas contra Inventory real; consumer requests comprobados; ejemplo de mismatch incompatible detectado. Comando `npm run test:contract`. | Job `api-tests`; artifacts aun ante fallo. | Completado local; pendiente ejecución GitHub |
| REQ-04 | Usuarios no pueden descubrir disponibilidad o completar una reserva correctamente; impacto alto. | UI/E2E | `qa-ui-e2e-playwright` | `qa-deliverables/04-ui-e2e/tests/reserva360.e2e.spec.js`; fixture; `playwright.config.js`; `qa-deliverables/04-ui-e2e/ui-e2e-plan.md`; `npm run test:e2e` | 5 journeys ejecutados: carga/listado, no selección R103, reserva y actualización, campos obligatorios, límite de noches. Locators accesibles, datos aislados y sin sleeps fijos. | Gateway, Booking e Inventory arrancados localmente por fixture; job `ui-test`. | Completado local; pendiente ejecución GitHub |
| REQ-05 | Degradación, errores o saturación no detectados; impacto alto. | Rendimiento | `qa-performance-k6` | `qa-deliverables/05-performance/reserva360.js`; `qa-deliverables/05-performance/performance-plan.md`; `smoke-summary.json`; `npm run test:performance` | Perfiles smoke/load/stress/spike, p90/p95, error rate y checks definidos; smoke ejecutado sólo local; carga exitosa sostenida limitada por dos habitaciones disponibles. | Obtener baseline en el hardware y acordar datos/fixture autorizados antes de load de reservas exitosas. | Smoke PASS local; load/stress/spike NOT RUN |
| REQ-06 | Cambios defectuosos llegan a `main` o gates no ejecutan lo que existe; impacto alto. | CI/CD | `qa-cicd-pipeline` | `.github/workflows/quality-pipeline.yml`, `qa-deliverables/06-cicd/ci-pipeline.md` | Jobs de build-validación, API, UI y smoke k6 en PR→main y push a main; deploy Render tras gates en push a main; artifacts por job. No hay suite unitaria/build, por lo que no se declara un job unitario falso. | Secret `RENDER_DEPLOY_HOOK` requerido para el job final. | Implementado; pendiente ejecución GitHub |
| REQ-07 | Entrega sin instrucciones, evidencia o demostración reproducible; impacto medio-alto. | Documentación / entrega | Orquestador y especialistas | `README.md`, `qa-deliverables/FINAL-REPORT.md`, presentación/demostración pendiente | Instrucciones y comandos reales; resultados con estado PASS/FAIL/NOT RUN/BLOCKED; informe final y checklist humano. | Suites y ejecuciones reales; evidencia disponible. | Pendiente |
| REQ-08 | Pruebas inestables, datos contaminados o carga dañina; impacto alto. | Todos | Todos los especialistas | Aplicable a todos los artefactos y workflows | Node ≥20; puertos correctos; datos sintéticos; aislamiento por reinicio/instancia; no producción; assertions; sin nuevas funciones de negocio; trazabilidad y límites de carga documentados. | Respeta el diseño existente; requiere ambiente aislado antes de ejecutar rendimiento. | Pendiente |

## Dependencias de implementación

1. Intake y baseline (este documento) → Test Strategy y decisión de límites/ambiente.
2. Interfaces de código de Inventory y Booking (registradas en [assignment-analysis.md](./assignment-analysis.md)) → pruebas de integración y contrato.
3. Arranque local y estrategia de aislamiento → pruebas UI y rendimiento.
4. Suites y scripts ejecutables → workflow CI/CD.
5. Ejecuciones y reportes observados → informe final y revisión de entregables.

La suite de integración y la de contrato pueden desarrollarse en paralelo después de acordar el inventario de interfaces. La implementación UI depende de las rutas reales del gateway y de un stack local controlado. La suite k6 y CI dependen de comandos y thresholds ya definidos/verificados. La revisión final debe reconciliar los resultados reales con esta matriz.

## Fuera de alcance explícito

- Cambios de lógica de negocio en la aplicación.
- Carga contra servicios compartidos o productivos.
- Despliegue/publicación sin ambiente y aprobación expresos.
- Suite de resiliencia independiente: el fallo de Inventory sí es un caso obligatorio de integración; una suite adicional no aparece como requisito explícito en el enunciado.
