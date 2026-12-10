# Plan de pruebas UI/E2E — Reserva360

## Alcance y observaciones de la UI

La aplicación es una sola página servida por Gateway. Presenta disponibilidad, un formulario de reserva y un listado de reservas. Los campos accesibles son “Nombre del huésped”, “Habitación” y “Noches”; el feedback de envío usa `role=status`. Los datos son en memoria y se reinician al iniciar los procesos.

La suite cubre journeys de navegador a través de Gateway, Booking e Inventory. No duplica validación detallada de endpoints ni contratos ya cubiertos en sus suites. No se requiere Page Object Model: el recorrido se limita a una página con controles simples y locators accesibles.

## Matriz de journeys

| ID | Escenario | Tipo | Resultado esperado |
|---|---|---|---|
| UI-01 | Abrir inicio y consultar las habitaciones | Positivo | Gateway muestra servicios operativos, tres habitaciones y sus nombres. |
| UI-02 | Revisar habitación no disponible | Negativo/regla de negocio | R103 se muestra no disponible y no existe como opción seleccionable. |
| UI-03 | Registrar una reserva válida | Positivo | Booking responde 201; la UI anuncia confirmación, lista al huésped y actualiza R101 a no disponible y no seleccionable. |
| UI-04 | Enviar formulario sin huésped ni habitación | Negativo/validación | La validación HTML nativa identifica/focaliza el primer campo obligatorio y no envía POST de reserva. |
| UI-05 | Enviar más de 30 noches | Negativo/límite | El campo fuera de rango queda inválido/focalizado y no se envía POST de reserva. |

## Selectores, aislamiento y evidencia

- Usa `getByRole`, `getByLabel`, locators por `article` con texto visible y opciones semánticas; no utiliza XPath.
- La fixture inicia Inventory, Booking y Gateway en puertos locales disponibles para cada test, espera health checks y termina los procesos al cerrar el contexto.
- Cada escenario recibe un inventario y listado Booking nuevos; no depende del orden ni de reservas persistidas entre casos.
- No se utiliza `waitForTimeout`. Los waits se basan en navegación, respuesta de reserva y estado visible/constraint validation.
- Chromium headless; screenshot y trace se retienen en caso de fallo.

## Ejecución

```powershell
npm ci
npx playwright install chromium
npm run test:e2e
```

La fixture levanta las tres aplicaciones; no hace falta ejecutar `npm start` en otra terminal. Los resultados Playwright se guardan en `test-results/` (ignorado por Git).

## Resultados

- Inspección manual del navegador local: la página cargó, presentó el estado operativo, las tres habitaciones y controles etiquetados.
- `npm run test:e2e`: **PASS (5/5)** con Chromium headless; todos los procesos iniciados por fixture finalizaron al terminar cada escenario.
- CI todavía no ejecuta la suite UI; su integración al pipeline queda pendiente.
