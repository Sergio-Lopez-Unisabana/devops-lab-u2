# Monitoreo con Prometheus y Grafana — ci-cd-lab

## Arquitectura del stack
- **ci-cd-lab (Node.js 18 / puerto 3000)**: expone métricas en `GET /metrics` mediante `prom-client` (métricas de proceso/event loop y contador `http_requests_total`).
- **Prometheus (puerto 9090)**: realiza scrape cada `5s` a `http://ci-cd-lab:3000/metrics` (configuración en `monitoring/prometheus.yml`).
- **Grafana (puerto 3001)**: consume Prometheus (`http://prometheus:9090`) usando el dashboard versionado en `monitoring/grafana/dashboard.json`.

Los tres servicios se levantan con `docker compose up -d --build` y comparten la red `monitoring`.

## Métricas monitoreadas
- `process_cpu_seconds_total`: consumo de CPU del proceso Node.js.
- `process_resident_memory_bytes`: uso de memoria residente (RSS).
- `nodejs_eventloop_lag_seconds`: latencia del event loop.
- `http_requests_total`: total de peticiones HTTP segmentadas por `method`, `route` y `status_code`.

## Dashboard
El dashboard **ci-cd-lab - Monitoreo** tiene tres paneles:

| Panel | Consulta PromQL |
|---|---|
| CPU del proceso | `rate(process_cpu_seconds_total{job="ci-cd-lab"}[1m])` |
| Memoria residente (bytes) | `process_resident_memory_bytes{job="ci-cd-lab"}` |
| Peticiones HTTP por ruta y código | `sum by (route, status_code) (http_requests_total{job="ci-cd-lab"})` |

Para cargarlo: en Grafana, **Dashboards → New → Import**, subir `monitoring/grafana/dashboard.json` y elegir el data source Prometheus.

## Evidencias
- Dashboard de Grafana con datos: ![Grafana](images/05_grafana_dashboard.png)
- Target `ci-cd-lab:3000` en estado UP en Prometheus: ![Prometheus targets](images/06_prometheus_targets.png)

## Reflexión sobre eficiencia operativa
Con observabilidad en tiempo real dejamos de enterarnos de las fallas por los usuarios: un pico de respuestas 4xx/5xx o un salto de CPU aparece en el dashboard en segundos, lo que reduce el MTTR porque el equipo sabe de inmediato qué ruta y qué recurso están fallando. Seguir la tendencia de CPU, memoria y latencia del event loop permite detectar cuellos de botella (por ejemplo, una fuga de memoria) antes de que tumben el servicio. Además, estas mismas métricas son la evidencia para decidir cuándo escalar las réplicas en Kubernetes o ajustar los `requests`/`limits` del Deployment, en lugar de dimensionar a ojo.
