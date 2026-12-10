# Proyecto final — QA Automation y Estrategias de Testing Modernas

**Estrategia integral de aseguramiento de calidad para Reserva360**

## Contexto del sistema
Reserva360 es una aplicación web para consultar disponibilidad de habitaciones y registrar reservas hoteleras. La solución proporcionada incluye una interfaz de usuario y dos servicios REST independientes: Inventory API, responsable de habitaciones y disponibilidad, y Booking API, responsable de registrar reservas. Booking API se comunica con Inventory API para verificar y actualizar la disponibilidad antes de confirmar una reserva.
 
El equipo recibirá el código fuente de una aplicación funcional. El desarrollo de funcionalidades de negocio no es el objetivo principal del proyecto. El reto consiste en diseñar, automatizar y ejecutar una estrategia integral de calidad que permita evaluar el comportamiento de la solución en distintos niveles.

## Arquitectura
La aplicación entregada contiene los siguientes componentes:
 
| Componente         | Responsabilidad                                                | Puerto local |
|--------------------|----------------------------------------------------------------|--------------|
| Frontend + Gateway | Interfaz web y enrutamiento de solicitudes del navegador       | 3000         |
| Inventory API      | Consulta habitaciones, disponibilidad y reserva una habitación | 4001         |
| Booking API        | Valida y registra reservas; consume Inventory API              | 4002         |
 
Flujo principal: el usuario consulta habitaciones en la interfaz; al confirmar una reserva, el frontend llama a Booking API; Booking API valida los datos, consulta la disponibilidad en Inventory API y solicita la reserva de la habitación. Si el inventario confirma la operación, Booking API registra la reserva.
 
Datos iniciales: R101 y R102 disponibles; R103 no disponible. Los datos se mantienen en memoria y se restablecen al reiniciar la aplicación.

## Requisitos de calidad y testing
### Estrategia de pruebas basada en riesgos.
Elaborar un documento de estrategia de pruebas que incluya, como mínimo: 
- Descripción del sistema, arquitectura, alcance y elementos fuera de alcance. 
- Análisis de riesgos priorizados (mínimo 5), con probabilidad, impacto, mitigación y nivel de prioridad. 
- Enfoque por nivel: integración, contrato, UI y rendimiento; justificar qué se prueba en cada nivel. 
- Herramientas seleccionadas y justificación técnica. 
- Ambientes, configuración, datos de prueba y estrategia de aislamiento/restablecimiento de datos. 
- Criterios de entrada, salida, suspensión y reanudación. 
- Quality Gates propuestos y métricas de calidad.

### Integration testing: [mínimo requerido por el enunciado; se había planteado al menos cinco].
mplementar al menos cinco pruebas automatizadas que validen la colaboración entre Booking API e Inventory API. Deben cubrir comportamientos diferentes, no solo variaciones de datos.
- Reserva exitosa: Booking API consulta inventario y confirma una habitación disponible.
- Habitación no disponible: la reserva se rechaza y se conserva el error funcional esperado.
- Habitación inexistente: se propaga el resultado de no encontrado de forma controlada.
- Datos inválidos: Booking API rechaza la solicitud sin invocar innecesariamente el flujo de inventario.
- Fallo de Inventory API: Booking API responde de forma controlada y no crea una reserva confirmada. 
Se valorará incluir un caso adicional de concurrencia o doble intento de reserva, y verificar que no se creen reservas inconsistentes.

### Contract testing: contratos entre las APIs/servicios que realmente se comunican.
Crear al menos cinco verificaciones de contrato entre Booking API (consumidor) e Inventory API (proveedor). Utilizar Pact, OpenAPI/JSON Schema u otra herramienta justificada. Los contratos deben verificar método, ruta, parámetros, estructura de request/response, códigos HTTP y campos obligatorios.
- Contrato de consulta de disponibilidad exitosa (200). 
- Contrato de habitación inexistente (404 y estructura de error). 
- Contrato de habitación no disponible o conflicto al reservar (409). 
- Contrato de solicitud de reserva de inventario exitosa (200). 
- Contrato de respuesta de error del proveedor y su estructura estable. 
Los contratos deben ejecutarse como parte del pipeline. No se considerará suficiente validar únicamente que el endpoint devuelve algún JSON.

### UI/E2E: flujos de negocio principales.
Automatizar al menos cinco escenarios end-to-end sobre la interfaz web. Se recomienda Playwright, Cypress o Selenium.
- La pantalla carga y presenta las habitaciones disponibles.
- La habitación no disponible no puede seleccionarse para una nueva reserva.
- Un usuario completa una reserva válida y recibe confirmación.
- Una solicitud inválida o incompleta muestra validación comprensible.
- Después de confirmar una reserva, la habitación deja de aparecer como disponible y la reserva se muestra en el listado. 
Las pruebas deben utilizar aserciones verificables, selectores mantenibles y datos controlados. Evitar esperas fijas innecesarias.

### Performance: k6, perfil de carga y umbrales.
Desarrollar una suite k6 con al menos cuatro escenarios diferenciados. Las pruebas deben ejercitar endpoints representativos del flujo de consulta y reserva. No ejecutar pruebas de carga destructivas contra servicios compartidos o productivos.
 
| Escenario    | Carga sugerida                    | Duración                    | Propósito                                             |
|--------------|-----------------------------------|-----------------------------|-------------------------------------------------------|
| Smoke        | 1 VU                              | 1 minuto                    | Comprobar que el escenario y los endpoints funcionan. |
| Load         | Ramp-up hasta 20 VUs              | 5–8 minutos                 | Evaluar carga esperada y estabilidad.                 |
| Stress       | Incrementos hasta 40–60 VUs       | 8–10 minutos                | Identificar el punto de degradación y límites.        |
| Spike o Soak | Pico a 40 VUs o 10 VUs sostenidos | 3–5 min spike / 15 min soak | Observar reacción a picos o degradación acumulativa.  |
 
Los valores de VUs son una referencia académica inicial y deben ajustarse según el equipo y la capacidad del ambiente. Cada equipo debe declarar sus supuestos y justificar la carga seleccionada.
 
Definir thresholds explícitos. Como punto de partida para el escenario de carga: http_req_failed < 1%; p95 de respuestas GET < 800 ms; p95 del flujo de reserva < 1500 ms. Los umbrales son objetivos de laboratorio, no una garantía de capacidad productiva. Explicar cualquier incumplimiento y diferenciar errores funcionales, saturación y limitaciones del entorno.
 
Entregar scripts k6, resultados, gráficas o resumen de métricas, thresholds, análisis de cuellos de botella y recomendaciones. Incluir al menos http_req_duration, http_req_failed, http_reqs y checks; se recomienda medir por separado consultas y creación de reservas.

### CI/CD: pipeline automatizado con quality gates.
Implementar un pipeline automatizado, preferentemente con GitHub Actions, que se ejecute al realizar pull request hacia main y al integrar cambios en main. Como mínimo debe incluir: 
- Checkout del repositorio y configuración de Node.js. 
- Instalación reproducible de dependencias y validación/build de la aplicación. 
- Ejecución de pruebas de integración. 
- Verificación de contratos consumidor/proveedor. 
- Ejecución de pruebas UI. 
- Quality Gates: el pipeline debe fallar si una suite obligatoria falla o si no se cumplen los thresholds definidos para el smoke de rendimiento. 
- Publicación de reportes y evidencias como artifacts del workflow. 
- Despliegue opcional a un ambiente de demostración, únicamente después de superar los controles. 
No es obligatorio ejecutar Stress, Spike o Soak en cada pull request. Se recomienda ejecutar smoke en PR, load en main o ejecución programada, y stress/soak bajo demanda.

## Entregables
- Repositorio Git con la aplicación base y todo el código de pruebas.
- Documento Test Strategy. 
- Suites automatizadas de integración, contrato y UI. 
- Scripts k6 y reporte de resultados con análisis. 
- Workflow(s) CI/CD y evidencia de ejecuciones exitosas y fallidas. 
- README con instrucciones para instalar, ejecutar pruebas y reproducir resultados. 
- Presentación o demostración técnica del proyecto.

## Restricciones y evaluación
- La documentación técnica y los endpoints están descritos en el `README.md` incluido en el repositorio.
- No se aceptan pruebas que solo impriman mensajes sin validar resultados mediante aserciones.
- No desarrolles funcionalidades de negocio nuevas. El objetivo es la estrategia de calidad, no modificar la aplicación.
- Usa Node.js 20 o superior. Puertos: Frontend 3000, Inventory API 4001, Booking API 4002.
- Los datos están en memoria y se restablecen al reiniciar. Aísla los datos entre pruebas.
  Datos iniciales: R101 y R102 disponibles; R103 no disponible.
- No ejecutes pruebas de carga destructivas ni uses datos reales o producción.
- Toda prueba debe validar con aserciones. No se aceptan pruebas que solo impriman mensajes.
- Evita esperas fijas en UI. Usa selectores mantenibles y datos controlados.
- Declara y justifica cualquier herramienta distinta de las sugeridas.
- Mantén trazabilidad entre riesgos, casos de prueba, resultados y Quality Gates.