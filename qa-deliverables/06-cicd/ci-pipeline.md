# CI/CD pipeline — Reserva360

## Ejecución y quality gates

`.github/workflows/quality-pipeline.yml` se ejecuta en cada pull request dirigido a `main` y en cada push a `main`. Usa Node.js 20, `npm ci` con el `package-lock.json` del repositorio y ejecuta los controles secuencialmente en un runner Ubuntu aislado:

1. Validación sintáctica del JavaScript de la aplicación y las suites.
2. `npm run test:integration`.
3. `npm run test:contract`.
4. Instalación de Chromium y `npm run test:e2e -- --reporter=html,list`.
5. Inicio del stack local, espera de `GET /api/health` y `npm run test:performance`.

El pipeline falla ante un error de instalación, sintaxis, pruebas, readiness o ante un threshold incumplido por el perfil k6 `smoke`. El smoke dura un minuto y ejerce sólo el stack loopback efímero del job; las dos reservas de prueba modifican datos en memoria, que se descartan con el runner. No ejecuta perfiles `load`, `stress` ni `spike`.

## Build y pruebas unitarias

`package.json` no define un script `build`, el proyecto Node.js no tiene un paso de compilación y no hay suite unitaria declarada. Por eso el workflow valida sintaxis JavaScript como comprobación estática, sin inventar scripts ni presentar la integración como prueba unitaria. Cuando se agreguen un build real o pruebas unitarias, se deben conectar usando sus comandos implementados.

## Resultados y artefactos

El workflow publica el log de integración, el log Pact y, cuando se generan, el reporte HTML de Playwright, trazas/resultados de navegador, contratos Pact y resumen JSON de k6. La carga se intenta incluso si falla un gate para conservar la evidencia disponible.

## Validación observada y limitaciones

- El YAML del workflow se parseó correctamente; la validación de whitespace de Git no reportó errores.
- En el entorno local Node.js v26.13.1: integración 5/5, contrato 3/3, UI/E2E 5/5 y smoke k6 aprobado. El smoke completó 126/126 requests sin fallos, 252/252 checks y todos los thresholds.
- No se ha observado una ejecución remota de GitHub Actions. El workflow configura Node.js 20, pero la ejecución local de las suites se hizo con Node.js 26.
- No se ejecutan pruebas unitarias ni un build inexistentes; ver la sección anterior.

## Requisitos de configuración

- Secrets: ninguno.
- Variables de repositorio: ninguna.
- Despliegue: no configurado.
- Permisos del workflow: sólo `contents: read`.

## Ejecución local equivalente

Desde la raíz del proyecto, con Node.js 20 o superior:

```bash
npm ci
npm run test:integration
npm run test:contract
npx playwright install chromium
npm run test:e2e -- --reporter=html,list
```

Para validar sintaxis, ejecutar el paso `Validate JavaScript syntax` del workflow. Para el smoke de rendimiento, k6 debe estar instalado; en una terminal:

```bash
npm start
```

En otra terminal, ejecutar el comando real del proyecto:

```bash
npm run test:performance
```

El smoke reserva R101 y R102 en memoria. Reiniciar `npm start` antes de repetirlo. La ejecución local de CI no publica artefactos; éstos se descargan desde la sección **Artifacts** de una ejecución de GitHub Actions.
