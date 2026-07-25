# Unidad 4 y 5 - Plan de implementación (Sesiones 31-35)

> Resultado esperado: el estudiante deja de asumir "un solo nodo con la verdad" y aprende a razonar sobre replicación, partición, consistencia, quórum, consenso, fallas parciales y recuperación de estado como decisiones con trade-offs, no como features gratis.

La Unidad 3 cerró coordinación distribuida con PC3 (Sesión 30): tiempo, causalidad, exclusión mutua, locks/leases, elección de líder y detectores de fallas, sin implementar consenso real. La Unidad 4 y la Unidad 5 parten de ese piso para responder la siguiente pregunta incómoda: si los datos de AURA (drones, órdenes, rutas, telemetría) viven en más de una copia, ¿qué garantiza el sistema, qué renuncia y cómo se recupera cuando algo falla?

Fuente de verdad académica: `docs/GESTION SID 2026 I.pdf`.

## Ruta oficial (sílabo)

| Sesión | Semana | Unidad | Tema | Evaluación |
|---|---|---|---|---|
| 31 | 16 | Unidad 4 | Replicación y partición de datos | Control corto |
| 32 | 16 | Unidad 4 | Modelos de consistencia: fuerte, eventual y causal | Evidencia: matriz de consistencia |
| 33 | 17 | Unidad 4 | CAP y PACELC. Quórums, primary-backup y leader-follower | Ficha de trade-offs |
| 34 | 17 | Unidad 4 | Introducción al consenso distribuido: intuición de Raft/Paxos | Evidencia: resumen técnico |
| 35 | 18 | Unidad 5 | Fallas parciales, resiliencia, recuperación y cierre integrador | Examen final / Trabajo integrador final |

Nota estructural: la Unidad 5 del sílabo oficial es una sola sesión (35) que empaqueta tres frentes a la vez (fallas parciales, resiliencia, recuperación) más el cierre integrador del curso. Este plan desagrega esa sesión en tres módulos de trabajo (Fases 3, 4 y 5) para que cada frente tenga entregable propio antes de fusionarse en el caso final de la Sesión 35, en vez de intentar cubrir los tres temas de golpe el último día.

## Fase 1 — Alineación y Definición de Requerimientos

Objetivo: antes de tocar código de replicación, fijar qué necesita AURA realmente y qué límites tiene el laboratorio, igual que se hizo en el backlog de Unidad 3.

Actividades:

1. Revisar el estado de cierre de PC3 (`docs/pc3-respuestas.md`) como línea base: qué garantías de coordinación ya existen (leases, líder, detectores de fallas) y qué falta cuando los datos están duplicados.
2. Levantar un inventario de datos por servicio y clasificar cada uno por criticidad de consistencia:

   | Dato | Servicio dueño | ¿Qué pasa si hay inconsistencia temporal? | Consistencia objetivo (borrador) |
   |---|---|---|---|
   | Estado de dron (posición, batería, disponibilidad) | `gestor-flota` | Asignaciones erróneas si dos nodos ven estados distintos | Fuerte o causal en la asignación; eventual aceptable en histórico |
   | Orden de entrega | `centro-logistica` | Duplicar o perder una entrega | Fuerte en creación/estado; con reconciliación tras partición |
   | Ruta planificada | `planificador-rutas` | Ruta obsoleta reutilizada | Causal (depende de estado de flota al momento del cálculo) |
   | Telemetría | `monitor-telemetria` | Datos atrasados o fuera de orden | Eventual; ya tolerado desde backpressure (Sesión 18) |

3. Definir requerimientos no funcionales explícitos (disponibilidad esperada, tolerancia a partición aceptada, presupuesto de staleness) por dominio de datos, reutilizando el lenguaje CAP/PACELC que se formalizará en la Sesión 33.
4. Redactar el criterio de "fuera de alcance" de las Unidades 4 y 5 (ver más abajo) para evitar que el laboratorio derive en montar un clúster real.
5. Entregable: `docs/unidad-4-5-alineacion.md` con el inventario de datos, la matriz de NFRs preliminar y el criterio de éxito del cierre integrador de la Sesión 35.

Criterio de avance de la fase: cada dato crítico de AURA tiene dueño, riesgo de inconsistencia identificado y una hipótesis de consistencia objetivo que las Fases 2-4 van a poner a prueba.

## Fase 2 — Módulo de Consistencia, Replicación y Consenso (Sesiones 31-34)

Cubre la Unidad 4 completa. Sigue la regla de trabajo del proyecto: decisión arquitectónica → contrato → prueba/escenario → implementación mínima → evidencia.

| Sesión | Tema | Laboratorio propuesto | Entregable | Aporte a AURA |
|---|---|---|---|---|
| 31 | Replicación y partición de datos | `lab:replication` en `monitor-telemetria` u otro servicio con estado (a decidir en Fase 1) | Simulación determinística de réplicas (líder + seguidores), partición de datos por criterio (p. ej. por zona de reparto) y tests. | Muestra por qué duplicar datos mejora disponibilidad pero introduce el problema de mantenerlos iguales. |
| 32 | Modelos de consistencia: fuerte, eventual y causal | `lab:consistency-models` | Escenarios comparando lectura fuerte, eventual y causal sobre el mismo dato (p. ej. estado de dron), con matriz de consistencia como evidencia formal. | Da vocabulario preciso para justificar qué consistencia usa cada dato de AURA, conectando con el inventario de la Fase 1. |
| 33 | CAP y PACELC. Quórums, primary-backup y leader-follower | `lab:quorum-replication` | Simulación de escritura con quórum (`W`/`R`), comparación primary-backup vs leader-follower ante partición, ficha de trade-offs. | Convierte CAP de slogan a decisión con números: cuántas réplicas deben responder para aceptar una escritura/lectura. |
| 34 | Introducción al consenso distribuido: intuición de Raft/Paxos | `lab:consensus-intuition` | Simulación conceptual acotada de elección de líder + replicación de log (sin implementar Raft/Paxos productivo), resumen técnico comparando ambos algoritmos. | Conecta la elección de líder de la Sesión 27 con el problema real que resuelve consenso: que todas las réplicas acuerden el mismo log de operaciones. |

Reutiliza infraestructura ya existente: los laboratorios de `leader-election-lab.js` y `vector-clocks-lab.js` (Unidad 3) son la base conceptual para 33 y 34; no se reconstruyen desde cero.

## Fase 3 — Módulo de Tolerancia a Fallas y Resiliencia

Primer frente de la Sesión 35, preparado con antelación en vez de comprimido al final.

Actividades:

1. Extender el catálogo de fallas parciales de PC02 (timeout, retry, backoff) y de PC3 (sospecha de líder, lease expirado) al escenario con réplicas: nodo seguidor caído, réplica lenta (straggler), partición de red entre líder y quórum, split-brain simulado.
2. Definir política de degradación explícita por dominio de datos (usando la matriz de la Fase 1): qué servicio sigue aceptando escrituras en modo degradado, cuál pasa a solo lectura, cuál rechaza y reencola.
3. Laboratorio: `lab:fault-injection` — inyecta fallas sobre la simulación de replicación/quórum de la Fase 2 y verifica que el sistema entra en el modo de degradación declarado, no en un estado indefinido.
4. Entregable: matriz de modos de falla → comportamiento esperado → evidencia de test, más una nota de qué se degrada y por qué (defendible, no solo "el sistema se cae con gracia").

## Fase 4 — Módulo de Recuperación y Gestión de Estado

Segundo frente de la Sesión 35.

Actividades:

1. Definir mecanismo de recuperación de estado tras partición/falla: reconciliación de réplicas divergentes, catch-up del seguidor que vuelve, y política de resolución de conflictos (last-write-wins, vector clock de la Unidad 3, o resolución manual) según el dominio de dato.
2. Introducir la idea de snapshot/checkpoint y log de operaciones (write-ahead) como mecanismo para que un nodo recuperado no reprocese todo el historial desde cero.
3. Laboratorio: `lab:state-recovery` — simula caída de un nodo, reincorporación, reconciliación de estado y verifica que no se duplican ni pierden operaciones de negocio (mismo estándar de idempotencia que `EntregaCompletada` en la Sesión 16).
4. Entregable: guía de reconciliación con casos (seguidor atrasado, split-brain resuelto, dato huérfano) y su resultado esperado.

## Fase 5 — Observabilidad, Monitoreo y Pruebas

Frente transversal: no es un tema nuevo aislado, sino la instrumentación que hace defendibles las Fases 2-4 y prepara el cierre integrador de la Sesión 35.

Actividades:

1. Extender `observability-platform` (cockpit ya usado en Unidad 3) con los nuevos laboratorios: réplica/partición, consistencia, quórum, consenso, inyección de fallas y recuperación de estado, siguiendo el mismo patrón de modo observable que `lamport-ordering`, `leader-election`, etc.
2. Definir métricas nuevas a exponer: lag de replicación, réplicas vivas/caídas, resultado de quórum (aceptado/rechazado), tiempo de reconciliación tras partición, eventos de degradación activados.
3. Suite de pruebas ejecutable por servicio (`npm test`) para cada laboratorio nuevo, siguiendo el estándar de test determinístico ya usado en Unidad 3 (sin sleeps reales, sin dependencias de red externas).
4. Preparar la plantilla de postmortem para el caso final de la Sesión 35 (qué falló, qué garantía se sostuvo, qué se degradó, qué se recuperó y cómo, qué se haría distinto), reutilizando evidencia de Fases 2-4 igual que la Sesión 29 reutilizó evidencia de Sesiones 21-28 para PC3.
5. Entregable: smoke test actualizado (`observability-platform/scripts/smoke.js` o equivalente) que cubra los laboratorios nuevos, y plantilla de postmortem lista para la Sesión 35.

## Fuera de alcance inmediato

- No desplegar una base de datos replicada real ni un clúster multi-nodo productivo; todo se simula de forma determinística en Node.js, como en Unidad 3.
- No implementar Raft/Paxos productivo, ni librerías de consenso (etcd, ZooKeeper, Consul); la Sesión 34 entrega intuición y comparación, no una librería de consenso funcional.
- No prometer disponibilidad ni durabilidad reales fuera de la simulación: las métricas son evidencia educativa, no SLA.
- No mezclar el módulo de tolerancia a fallas (Fase 3) con el de recuperación de estado (Fase 4) en un único laboratorio monolítico; deben quedar separables para poder evaluarlos y defenderlos por separado antes de integrarse en el caso final.
- No convertir la Fase 5 en una plataforma de observabilidad productiva (sin Prometheus/Grafana reales); se mantiene el cockpit educativo ya usado en Unidad 3.
- La Sesión 35 es cierre integrador y examen final: no se introducen conceptos nuevos ese día, solo se aplican los de las Fases 2-4 a un caso nuevo, igual que PC3 aplicó Sesiones 21-28.

## Evidencia (a implementar)

| Fase / Sesión | Evidencia planificada |
|---|---|
| Fase 1 | `docs/unidad-4-5-alineacion.md` (pendiente). |
| 31 | `lab:replication`, tests y `docs/instrucciones-laboratorio-sesion-31.md` (pendiente). |
| 32 | `services/monitor-telemetria/src/consistency-models-lab.js`, `services/monitor-telemetria/test/consistency-models-lab.test.js`, `services/observability-platform/src/adapters/consistency-models-adapter.js`, `docs/instrucciones-laboratorio-sesion-32.md`, script `lab:consistency-models`, modo observable `consistency-models`. Implementado. |
| 33 | `lab:quorum-replication`, tests, ficha de trade-offs y `docs/instrucciones-laboratorio-sesion-33.md` (pendiente). |
| 34 | `lab:consensus-intuition`, tests, resumen técnico y `docs/instrucciones-laboratorio-sesion-34.md` (pendiente). |
| Fase 3 | `lab:fault-injection`, matriz de modos de falla y tests (pendiente). |
| Fase 4 | `lab:state-recovery`, guía de reconciliación y tests (pendiente). |
| Fase 5 | Actualización de `observability-platform` (labs + smoke test) y plantilla de postmortem (pendiente). |
| 35 | `docs/instrucciones-laboratorio-sesion-35.md`, entrega final integradora (pendiente). |

## Próximo paso

Ejecutar la Fase 1 (alineación) antes de abrir la Sesión 31: cerrar el inventario de datos y la matriz de NFR preliminar en `docs/unidad-4-5-alineacion.md`. Con esa base, la Sesión 31 puede empezar directamente por la decisión arquitectónica de replicación en vez de improvisarla en el momento, igual que la Unidad 3 dejó el criterio de avance definido antes de la Sesión 21.
