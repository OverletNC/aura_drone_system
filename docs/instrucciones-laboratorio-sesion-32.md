# Laboratorio Sesión 32 - Modelos de consistencia: fuerte, eventual y causal

> Resultado esperado: el estudiante puede explicar, con evidencia ejecutable, qué garantiza cada modelo de consistencia sobre el mismo dato de AURA, qué costo paga en latencia y disponibilidad, y por qué la consistencia causal se ubica entre la fuerte y la eventual.

La Sesión 32 abre la Unidad 4 (Consistencia, replicación y consenso) sobre el piso dejado por la Unidad 3: coordinación (líder, leases, detectores de fallas) sin todavía razonar sobre datos duplicados. Aquí el problema cambia: el estado de un dron (`gestor-flota`) vive replicado en un nodo primario y dos réplicas, y cada modelo de consistencia responde distinto a la pregunta "¿qué ve un lector después de una escritura?".

## Relación con la Unidad 3

Vector clocks (Sesión 24) permitieron comparar dos eventos y decidir si uno `happened-before` otro. Esta sesión reutiliza esa misma comparación (`compareVectors`) para el modo de consistencia causal: una réplica solo expone una escritura cuando su vector local ya domina la dependencia causal de esa escritura. No se reimplementa el comparador; se importa directamente desde `vector-clocks-lab.js`.

```text
strong-consistency: la escritura no se confirma hasta que todas las réplicas confirman; toda lectura ve el valor más reciente
eventual-consistency: la escritura se confirma de inmediato en el primario; las réplicas convergen después y pueden servir lecturas obsoletas
causal-consistency: una réplica retiene una escritura hasta comprobar (con vector clocks) que ya aplicó las escrituras de las que depende causalmente
```

## Preparación

Desde la raíz del proyecto:

```bash
cd services/monitor-telemetria
npm install
```

Validación rápida del laboratorio:

```bash
npm run lab:consistency-models -- --strong-consistency
```

Si se necesita revisar la estructura completa de la evidencia:

```bash
npm run lab:consistency-models -- --causal-consistency --json
```

No es necesario modificar código para esta sesión. La defensa debe apoyarse en la salida del laboratorio y en la comparación de vectores del modo causal.

## Resultado esperado

Al finalizar, el estudiante debe poder:

- explicar qué garantiza y qué cuesta la consistencia fuerte frente a un dato replicado de AURA;
- identificar la ventana de staleness que introduce la replicación asíncrona en consistencia eventual y su riesgo de negocio;
- explicar por qué consistencia causal retiene (buffer) una escritura hasta cumplir su dependencia causal;
- conectar el modo causal con la comparación de vectores vista en la Sesión 24;
- decidir, para un dato concreto de AURA, qué modelo de consistencia usar y por qué.

## Comandos

Desde `services/monitor-telemetria`:

```bash
npm run lab:consistency-models -- --strong-consistency
npm run lab:consistency-models -- --eventual-consistency
npm run lab:consistency-models -- --causal-consistency
```

También puede inspeccionarse como JSON:

```bash
npm run lab:consistency-models -- --causal-consistency --json
```

En la salida por defecto del modo `--causal-consistency`, revise la sección **Evidencia causal**: allí aparecen la dependencia causal, el vector de la réplica antes y después de ponerse al día, y la relación (`before`/`equal`) que decide si la escritura puede exponerse.

## Escenarios y modos del laboratorio

| Modo | Comando | Qué demuestra |
|---|---|---|
| Consistencia fuerte | `npm run lab:consistency-models -- --strong-consistency` | La escritura espera ack de todas las réplicas; ninguna lectura posterior es obsoleta. |
| Consistencia eventual | `npm run lab:consistency-models -- --eventual-consistency` | La escritura se confirma sin esperar réplicas; aparece una ventana de lectura obsoleta hasta la convergencia. |
| Consistencia causal | `npm run lab:consistency-models -- --causal-consistency` | Una réplica retiene una escritura hasta comprobar que ya aplicó la causa de la que depende. |

### Escenario 1 - Consistencia fuerte

Ejecute:

```bash
npm run lab:consistency-models -- --strong-consistency
```

Resultado esperado: `centro-logistica` reserva el dron `D-12` (`status=reserved`). El primario no confirma la escritura hasta recibir ack de `gestor-flota-replica-a` y `gestor-flota-replica-b`. Las lecturas posteriores en ambas réplicas devuelven el mismo valor recién escrito.

Interpretación: la consistencia fuerte elimina la ventana de inconsistencia, pero paga el costo con la latencia de la réplica más lenta y con disponibilidad: si una réplica no responde, la escritura no puede confirmarse de forma segura.

### Escenario 2 - Consistencia eventual

Ejecute:

```bash
npm run lab:consistency-models -- --eventual-consistency
```

Resultado esperado: `centro-logistica` actualiza la batería del dron `D-12` a 42. El primario confirma de inmediato. `gestor-flota-replica-b` todavía responde el valor anterior (55) mientras la propagación está en curso, y solo converge al nuevo valor después de 5 ticks.

Interpretación: consistencia eventual gana latencia y disponibilidad, pero exige declarar y tolerar una ventana de staleness. Si `centro-logistica` decidiera una asignación con la lectura obsoleta, podría despachar un dron con menos batería real de la asumida.

### Escenario 3 - Consistencia causal

Ejecute:

```bash
npm run lab:consistency-models -- --causal-consistency
```

Resultado esperado: `centro-logistica` observa `D-12.status=idle` en `gestor-flota-replica-a` y, a partir de esa lectura, escribe `D-12.status=assigned` en el primario. Cuando esa escritura llega a `gestor-flota-replica-b`, su vector todavía no domina la dependencia causal (`compareVectors` devuelve `before`), así que la escritura queda en buffer. Al ponerse al día, el vector de la réplica domina la dependencia y la escritura se expone.

Interpretación: consistencia causal no exige ver todo el historial (como la fuerte) ni acepta cualquier orden de llegada (como la eventual); exige ver la causa antes que el efecto.

## Cómo interpretar la evidencia

| Evidencia | Cómo leerla | Defensa esperada |
|---|---|---|
| `replicasRequired` / `replicasAcked` | Cantidad de réplicas que deben confirmar antes de dar la escritura por válida. | En consistencia fuerte ambos valores coinciden siempre; si no coinciden, la escritura no debería confirmarse. |
| `staleWindowTicks` | Tiempo entre la confirmación en el primario y la convergencia de todas las réplicas. | Es el presupuesto de staleness que el negocio está aceptando implícitamente al usar consistencia eventual. |
| `relationBeforeCatchUp` / `relationAfterCatchUp` | Relación entre el vector de la réplica y la dependencia causal, antes y después de aplicar la escritura pendiente. | `before` significa que la réplica todavía no puede exponer la escritura; cualquier otra relación indica que ya puede. |
| `bufferedTicks` | Tiempo que la réplica retiene la escritura en buffer. | Es el costo de causal consistency: menor que esperar a todas las réplicas, mayor que no esperar nada. |

Regla práctica:

```text
strong: confirmar solo tras ack de todas las réplicas -> cero lecturas obsoletas, mayor latencia/menor disponibilidad
eventual: confirmar de inmediato -> baja latencia, ventana de staleness explícita y tolerada
causal: exponer solo si vector local domina la dependencia causal -> ordena causa/efecto sin exigir historial completo
```

## Preguntas de defensa

1. ¿Por qué la consistencia fuerte no puede confirmar una escritura si una réplica no responde?
2. ¿Qué significa la ventana de staleness en consistencia eventual y qué riesgo de negocio introduce en AURA?
3. ¿Qué relación de `compareVectors` indica que una réplica todavía no puede exponer una escritura causal?
4. ¿Por qué consistencia causal reutiliza la comparación de vectores de la Sesión 24 en vez de reimplementarla?
5. Para el estado de un dron durante la asignación de una misión, ¿qué modelo de consistencia recomendaría y por qué?
6. Para la telemetría de un dron, ¿qué modelo de consistencia recomendaría y por qué?
7. ¿Qué diferencia hay entre "detectar" una ventana de staleness y "resolverla"?

## Advertencias conceptuales

- Ningún modo de este laboratorio implementa una base de datos replicada real; todo es una simulación determinística en memoria.
- Consistencia causal no es lo mismo que causalidad completa entre todos los eventos del sistema: aquí se limita a la dependencia explícita adjunta a una escritura.
- Un modelo de consistencia no reemplaza políticas de negocio: decide qué ve un lector, no qué decisión debe tomar el sistema con ese dato.
- Esta sesión no introduce CAP, PACELC, quórums ni consenso; esos temas se formalizan en las Sesiones 33 y 34.

## Observabilidad

La plataforma educativa expone el laboratorio `consistency-models` como Sesión 32:

```bash
cd services/observability-platform
npm start
```

Luego abre `http://localhost:8010` y ejecuta los tres modos disponibles. La interfaz muestra resumen, observaciones, métricas, línea de tiempo, contrato de aprendizaje y JSON crudo.

## Cierre conceptual

Consistencia fuerte, eventual y causal no son "mejor" o "peor" en abstracto: son tres puntos distintos en el mismo trade-off entre qué tan actualizado debe verse un dato y cuánta latencia/disponibilidad está dispuesto a pagar el sistema por eso. El cierre de la defensa debe dejar clara esta frase: **el modelo de consistencia es una decisión por dato, no una propiedad global del sistema**. La Sesión 33 toma esta base para formalizar esa decisión con CAP, PACELC y quórums.
