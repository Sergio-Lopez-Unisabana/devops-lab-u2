const express = require('express');
const client = require('prom-client');

const app = express();

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total de peticiones HTTP recibidas',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

app.use(express.json());
app.disable('x-powered-by');

/**
 * Middleware para contabilizar las peticiones HTTP finalizadas.
 */
app.use((req, res, next) => {
  res.on('finish', () => {
    const route = req.route ? req.route.path : 'unmatched';
    httpRequestsTotal.inc({
      method: req.method,
      route,
      status_code: String(res.statusCode),
    });
  });
  next();
});

/**
 * Endpoint raíz: mensaje de bienvenida.
 */
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Bienvenido al laboratorio CI/CD con Node.js, Express y Docker',
  });
});

/**
 * Endpoint de salud usado por contenedores y balanceadores.
 */
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'UP' });
});

/**
 * Endpoint de métricas en formato Prometheus.
 */
app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.status(200).end(await register.metrics());
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Error al recopilar las métricas de Prometheus',
    });
  }
});

/**
 * 404 en formato JSON para rutas desconocidas.
 */
app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: `Ruta no encontrada: ${req.method} ${req.originalUrl}`,
  });
});

module.exports = app;
