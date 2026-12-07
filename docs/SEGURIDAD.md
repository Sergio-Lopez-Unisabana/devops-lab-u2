# Informe de Seguridad y Análisis Estático (DevSecOps)

**Autores:** Sergio Luis López Atencio, Natalia Rodríguez  
**Proyecto:** `devops-lab-u2` (`ci-cd-lab`)

---

## 1. Herramientas DevSecOps integradas

El flujo de Integración Continua incorpora controles automáticos de seguridad estática (**SAST**) y de composición de dependencias (**SCA**) sobre la base de Node.js 18 y Express:

| Herramienta | Tipo | Propósito y configuración en el repositorio |
|---|---|---|
| **SonarQube / SonarCloud** | **SAST** (Análisis estático de código) | Evalúa calidad, *code smells*, bugs y vulnerabilidades en `app.js` y `server.js` apoyándose en las pruebas en `tests/` y el reporte LCOV (`coverage/lcov.info`). Configurado en [`sonar-project.properties`](../sonar-project.properties) con `sonar.projectKey=Sergio-Lopez-Unisabana_devops-lab-u2` y ejecutado mediante `SonarSource/sonarcloud-github-action@master` cuando existe `SONAR_TOKEN`. |
| **`npm audit --omit=dev`** | **SCA** (Auditoría de dependencias) | Inspecciona el árbol de dependencias de producción definido en `package-lock.json` frente a los avisos de seguridad del registro de npm. Se ejecuta en cada corrida del job `security` con `continue-on-error: true` para dejar el reporte visible en el log de Actions sin bloquear el flujo ante alertas menores o dependencias transitivas sin parche dentro del rango actual. |
| **Snyk** | **SCA** (Análisis de dependencias y vulnerabilidades) | Complementa a `npm audit` escaneando `package.json` mediante `snyk/actions/node@master` con la base de vulnerabilidades y rutas de remediación de Snyk. Su ejecución está condicionada a la presencia de `SNYK_TOKEN` para no romper el pipeline mientras el token se habilita en el repositorio. |

### Integración en GitHub Actions (`.github/workflows/ci.yml`)

El workflow define el job `security` dependiente del job `test` (`needs: test`). En él se ejecutan secuencialmente:

1. `actions/checkout@v4` con `fetch-depth: 0` (historial completo requerido por SonarCloud para metadatos de *blame*).
2. `actions/setup-node@v4` con Node.js 18 y caché de `npm`, seguido de `npm ci`.
3. `npm audit --omit=dev` (con `continue-on-error: true`).
4. Escaneo con **Snyk** (`snyk/actions/node@master`, `--file=package.json`, `continue-on-error: true`), condicionado a `env.SNYK_TOKEN != ''`.
5. Generación de cobertura (`npx jest --coverage --detectOpenHandles --forceExit`) y análisis en **SonarCloud** (`SonarSource/sonarcloud-github-action@master`), condicionados a `env.SONAR_TOKEN != ''`.

> **Nota técnica:** GitHub Actions no permite referenciar el contexto `secrets.*` directamente dentro de una expresión `if:` de un paso ni leer variables definidas en el `env:` del mismo paso desde su propia condición `if:`. Por ello, `SNYK_TOKEN` y `SONAR_TOKEN` se mapean en el bloque `env:` a nivel del job `security` y se evalúan mediante `env.SNYK_TOKEN != ''` y `env.SONAR_TOKEN != ''`.

---

## 2. Resultados locales de `npm audit --omit=dev`

Al ejecutar localmente el comando:

```bash
npm audit --omit=dev
```

Se detectaron **4 vulnerabilidades** en dependencias de producción (**3 `high`**, **1 `moderate`**):

| Paquete | Tipo | Rango vulnerable | Severidad | Advisories / Hallazgos | Remediación sugerida |
|---|---|---|---|---|---|
| `express` | Directa (`4.21.2`) | `4.0.0-rc1 - 4.22.2 \|\| 5.0.0-alpha.1 - 5.0.1` | **High** | Afectado por vulnerabilidades en sus dependencias `body-parser`, `path-to-regexp` y `qs` | Actualizar a `express@4.22.3` (`npm audit fix --force`, fuera del rango fijado en `package.json`) |
| `body-parser` | Transitiva (vía `express`) | `<=1.20.8 \|\| 2.0.0-beta.1 - 2.0.2` | **High** | `GHSA-v422-hmwv-36x6` (DoS cuando un `limit` inválido deshabilita silenciosamente el límite de tamaño), `GHSA-27r3-jxmh-p828` (DoS vía bytes residuales tras cuerpo comprimido) y dependencia en versiones vulnerables de `qs` | Actualizar `express` a `4.22.3` |
| `path-to-regexp` | Transitiva (vía `express`) | `<0.1.13` | **High** | `GHSA-37ch-88jc-xwx2` (ReDoS — *Regular Expression Denial of Service* mediante múltiples parámetros de ruta) | Actualizar `express` a `4.22.3` |
| `qs` | Transitiva (vía `express` / `body-parser`) | `<=6.16.0` | **Moderate** | `GHSA-w7fw-mjwx-w883`, `GHSA-6rw7-vpxm-498p` (bypass de `arrayLimit` en parseo), `GHSA-q8mj-m7cp-5q26`, `GHSA-4mjr-xmp4-gh2g`, `GHSA-6pq8-jhm2-2vcw` (escenarios de DoS y `TypeError` en `qs.stringify` / manejo de `isBuffer`) | Actualizar `express` a `4.22.3` |

---

## 3. Recomendaciones concretas de mejora

1. **Actualización planificada y bloqueo estricto de versiones (`npm ci` y `package-lock.json`):**  
   Mantener `npm ci` en CI/Docker para garantizar instalaciones reproducibles a partir de `package-lock.json`, planificar la actualización controlada de `express` (`4.21.2` → `4.22.3`) validada por la suite `npm test` para remediar las 4 vulnerabilidades actuales, y habilitar **Dependabot** para recibir alertas y Pull Requests automáticos de parches de seguridad.

2. **Endurecimiento del contenedor y superficie de ejecución (`Dockerfile` y Kubernetes):**  
   Conservar la ejecución sin privilegios ya configurada con `USER node` (uid `1000`) en [`Dockerfile`](../Dockerfile) y `runAsNonRoot: true` / `allowPrivilegeEscalation: false` en [`k8s/deployment.yaml`](../k8s/deployment.yaml), fortaleciéndola con `readOnlyRootFilesystem: true`, `capabilities.drop: ["ALL"]`, fijado de la imagen base por *digest* SHA-256 (o migración a la versión LTS vigente de Node) y escaneo de la imagen (p. ej. Trivy) antes del push a Docker Hub.

3. **Habilitación de `SNYK_TOKEN` y `SONAR_TOKEN` como Quality Gate obligatorio en Pull Requests:**  
   Configurar ambos secretos en *Settings → Secrets and variables → Actions* del repositorio en GitHub, retirar `continue-on-error: true` para hallazgos `high` o `critical` una vez saneadas las dependencias, y activar *Branch Protection Rules* sobre `main` exigiendo la aprobación de los checks `test`, `security` y el *Quality Gate* de SonarCloud antes de fusionar cambios.
