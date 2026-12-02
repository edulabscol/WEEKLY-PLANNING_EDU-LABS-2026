# Resumen de cobertura

| Grupo | Archivos | Líneas | Funciones | Ramas |
|---|---:|---:|---:|---:|
| Global (servidor + compartido) | 39 |  98.2 % |  96.2 % |  90.4 % |
| Lógica de negocio (rules, weeks, validation, services) | 10 |  99.4 % |  99.0 % |  93.2 % |
| Repositorios y base de datos | 15 |  99.3 % |  95.6 % |  91.0 % |
| Cliente PostgreSQL nativo | 5 |  95.2 % |  90.4 % |  89.1 % |
| Capa HTTP | 7 |  95.6 % |  98.8 % |  82.8 % |

| Archivo | Líneas | Funciones | Ramas |
|---|---:|---:|---:|
| src/server/app.ts |  94.6 % | 100.0 % |  81.9 % |
| src/server/config.ts | 100.0 % | 100.0 % |  96.3 % |
| src/server/db/connect.ts | 100.0 % | 100.0 % | 100.0 % |
| src/server/db/database.ts |  96.0 % |  93.8 % |  92.6 % |
| src/server/db/describe.ts | 100.0 % | 100.0 % | 100.0 % |
| src/server/db/errors.ts | 100.0 % | 100.0 % | 100.0 % |
| src/server/db/migrations.ts | 100.0 % | 100.0 % |  50.0 % |
| src/server/db/pg/auth.ts | 100.0 % | 100.0 % |  87.5 % |
| src/server/db/pg/connection.ts |  94.7 % |  86.7 % |  84.2 % |
| src/server/db/pg/messages.ts | 100.0 % |  96.8 % |  94.2 % |
| src/server/db/pg/pool.ts |  85.0 % |  81.3 % |  89.4 % |
| src/server/db/pg/types.ts | 100.0 % | 100.0 % |  97.0 % |
| src/server/db/postgres.ts |  96.7 % |  78.9 % |  94.6 % |
| src/server/db/seed.ts | 100.0 % | 100.0 % |  83.3 % |
| src/server/db/sql.ts | 100.0 % | 100.0 % |  90.5 % |
| src/server/db/sqlite.ts | 100.0 % |  96.2 % |  96.6 % |
| src/server/http/errors.ts | 100.0 % | 100.0 % | 100.0 % |
| src/server/http/rate-limit.ts | 100.0 % |  85.7 % | 100.0 % |
| src/server/http/router.ts | 100.0 % | 100.0 % |  94.1 % |
| src/server/http/static.ts |  81.3 % | 100.0 % |  81.5 % |
| src/server/http/util.ts |  93.5 % | 100.0 % |  78.3 % |
| src/server/logger.ts | 100.0 % |  87.5 % | 100.0 % |
| src/server/repositories/clients.ts |  96.9 % |  88.9 % |  93.8 % |
| src/server/repositories/misc.ts | 100.0 % | 100.0 % |  90.0 % |
| src/server/repositories/sessions.ts | 100.0 % | 100.0 % |  91.7 % |
| src/server/repositories/tasks.ts |  99.4 % |  96.7 % |  91.9 % |
| src/server/repositories/timers.ts | 100.0 % | 100.0 % | 100.0 % |
| src/server/repositories/users.ts | 100.0 % | 100.0 % |  80.0 % |
| src/server/routes/api.ts | 100.0 % | 100.0 % |  80.2 % |
| src/server/services/admin.ts | 100.0 % | 100.0 % |  78.7 % |
| src/server/services/auth.ts |  97.2 % | 100.0 % |  94.4 % |
| src/server/services/clients.ts | 100.0 % | 100.0 % |  88.0 % |
| src/server/services/context.ts | 100.0 % |  85.7 % | 100.0 % |
| src/server/services/passwords.ts | 100.0 % | 100.0 % |  90.9 % |
| src/server/services/planner.ts |  98.9 % |  98.0 % |  92.9 % |
| src/shared/constants.ts | 100.0 % | 100.0 % | 100.0 % |
| src/shared/rules.ts | 100.0 % | 100.0 % |  95.7 % |
| src/shared/validation.ts |  99.2 % | 100.0 % |  97.6 % |
| src/shared/weeks.ts | 100.0 % | 100.0 % |  89.6 % |

Motor de pruebas: PostgreSQL · Generado: 2026-11-24T21:10:28.068Z · Fuente: coverage/lcov.info (V8, node --experimental-test-coverage)
