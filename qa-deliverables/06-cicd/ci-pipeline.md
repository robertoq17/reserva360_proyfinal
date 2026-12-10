# CI/CD pipeline — Reserva360

## Ejecución y quality gates

`.github/workflows/quality-pipeline.yml` se ejecuta en cada pull request dirigido a `main` y en cada push a `main`. Usa Node.js 20, `npm ci` con el `package-lock.json` del repositorio y separa los controles en jobs de Ubuntu:

1. `build`: instalación y `npm run build` para validar sintaxis JavaScript.
2. `api-tests`: `npm run test:integration` y `npm run test:contract`.
3. `ui-test`: instalación de Chromium y `npm run test:e2e -- --reporter=html,list`.
4. `performance-smoke`: inicio del stack local, espera de `GET /api/health` y `npm run test:performance:ci` (perfil de 15 segundos).
5. `deploy`: último job; solicita despliegue a Render sólo en push a `main` y si build, API, UI y smoke finalizaron correctamente.

Los jobs `api-tests` y `ui-test` esperan al job `build` y se ejecutan en paralelo. `performance-smoke` comienza sólo después de que build, API y UI hayan pasado. El pipeline falla ante un error de instalación, sintaxis, pruebas, readiness o ante un threshold incumplido por el perfil k6 `ci-smoke`. El perfil de CI dura 15 segundos, usa 1 VU y conserva los mismos checks y thresholds del smoke local; sus dos reservas mutan sólo el stack loopback efímero del job y se descartan con el runner. La limpieza del stack tiene un límite de espera antes de forzar la terminación. CI no ejecuta perfiles `load`, `stress` ni `spike`.

## Build y pruebas unitarias

`npm run build` recorre el código de la aplicación, las suites JavaScript y la configuración Playwright, y ejecuta `node --check` en cada archivo. Como esta aplicación Node.js no usa bundler ni transpilador, el comando valida el build pero no genera archivos compilados. No hay suite unitaria declarada, así que no se agrega un job `unit-test` vacío ni se presenta la integración como prueba unitaria. Cuando se agregue compilación real o pruebas unitarias, se conectarán en sus jobs respectivos.

## Resultados y artefactos

El workflow publica el log de integración, el log Pact y, cuando se generan, el reporte HTML de Playwright, trazas/resultados de navegador, contratos Pact y resumen JSON de k6. La carga se intenta incluso si falla un gate para conservar la evidencia disponible.

## Validación observada y limitaciones

- El YAML del workflow se parseó correctamente; la validación de whitespace de Git no reportó errores.
- En el entorno local Node.js v26.13.1: integración 5/5, contrato 3/3, UI/E2E 5/5 y smoke k6 aprobado. El smoke completó 126/126 requests sin fallos, 252/252 checks y todos los thresholds.
- `npm run test:performance:ci` también pasó localmente en 15 s: 36/36 requests, 72/72 checks, 2/2 reservas y todos los thresholds. No se ha observado una ejecución remota del workflow.
- No se ha observado una ejecución remota de GitHub Actions. El workflow configura Node.js 20, pero la ejecución local de las suites se hizo con Node.js 26.
- No se ejecutan pruebas unitarias inexistentes; `npm run build` sólo valida sintaxis y no produce un bundle.
- El job Render sólo se activa en push a `main` después de que todos los jobs requeridos pasen. El secret `RENDER_DEPLOY_HOOK` se debe configurar en **Settings → Secrets and variables → Actions**; no se guarda su valor en el repositorio ni se muestra el cuerpo/respuesta del webhook en logs.

## Requisitos de configuración

- Secrets: `RENDER_DEPLOY_HOOK` (URL privada del deploy hook de Render).
- Variables de repositorio: ninguna.
- Environment de GitHub: ninguno requerido/configurado por el workflow.
- Permisos del workflow: sólo `contents: read`.

## Ejecución local equivalente

Desde la raíz del proyecto, con Node.js 20 o superior:

```bash
npm ci
npm run build
npm run test:integration
npm run test:contract
npx playwright install chromium
npm run test:e2e -- --reporter=html,list
```

Para el smoke de rendimiento, k6 debe estar instalado; en una terminal:

```bash
npm start
```

En otra terminal, ejecutar el comando real del proyecto:

```bash
npm run test:performance
```

El smoke reserva R101 y R102 en memoria. Reiniciar `npm start` antes de repetirlo. La ejecución local de CI no publica artefactos; éstos se descargan desde la sección **Artifacts** de una ejecución de GitHub Actions.

El deploy no se ejecuta localmente. En GitHub, sólo un push a `main` que supere los gates solicitará el despliegue a Render mediante `RENDER_DEPLOY_HOOK`.
