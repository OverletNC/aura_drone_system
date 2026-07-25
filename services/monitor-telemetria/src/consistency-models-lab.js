#!/usr/bin/env node

const { compareVectors } = require("./vector-clocks-lab");

const CONSISTENCY_MODES = ["strong-consistency", "eventual-consistency", "causal-consistency"];
const REPLICA_NODES = ["gestor-flota-primary", "gestor-flota-replica-a", "gestor-flota-replica-b"];

function createEvent(id, nodeId, type, tick, detail) {
  return { id, nodeId, type, tick, detail };
}

function simulateStrongConsistency() {
  const droneId = "D-12";
  const value = "reserved";

  const events = [
    createEvent("write-requested", "gestor-flota-primary", "write", 0, `centro-logistica solicita ${droneId}.status=${value}`),
    createEvent("ack-replica-a", "gestor-flota-replica-a", "ack", 1, "replica-a confirma la escritura"),
    createEvent("ack-replica-b", "gestor-flota-replica-b", "ack", 2, "replica-b confirma la escritura (más lenta)"),
    createEvent("write-confirmed", "gestor-flota-primary", "confirm", 2, "escritura confirmada solo tras recibir ack de todas las réplicas"),
    createEvent("read-replica-a", "gestor-flota-replica-a", "read", 3, `${droneId}.status=${value}`),
    createEvent("read-replica-b", "gestor-flota-replica-b", "read", 3, `${droneId}.status=${value}`)
  ];

  return {
    mode: "strong-consistency",
    description: "Escritura bloqueante que espera confirmación de todas las réplicas antes de responder; toda lectura posterior ve el valor recién escrito.",
    droneId,
    value,
    replicasRequired: REPLICA_NODES.length - 1,
    replicasAcked: 2,
    confirmationLatencyTicks: 2,
    reads: [
      { nodeId: "gestor-flota-replica-a", tick: 3, value, stale: false },
      { nodeId: "gestor-flota-replica-b", tick: 3, value, stale: false }
    ],
    events,
    interpretation: "El primario no confirma la escritura hasta que ambas réplicas acusan recibo; a cambio, cualquier lectura posterior en cualquier nodo devuelve el mismo valor recién escrito, sin ventana de inconsistencia."
  };
}

function simulateEventualConsistency() {
  const droneId = "D-12";
  const previousValue = 55;
  const newValue = 42;

  const events = [
    createEvent("write-requested", "gestor-flota-primary", "write", 0, `centro-logistica escribe ${droneId}.battery=${newValue}`),
    createEvent("write-confirmed", "gestor-flota-primary", "confirm", 0, "escritura confirmada de inmediato, sin esperar réplicas"),
    createEvent("propagate-replica-a", "gestor-flota-replica-a", "apply", 2, `replica-a aplica ${droneId}.battery=${newValue}`),
    createEvent("read-stale", "gestor-flota-replica-b", "read", 1, `${droneId}.battery=${previousValue} (aún no propagado)`),
    createEvent("propagate-replica-b", "gestor-flota-replica-b", "apply", 5, `replica-b aplica ${droneId}.battery=${newValue}`),
    createEvent("read-converged", "gestor-flota-replica-b", "read", 6, `${droneId}.battery=${newValue} (convergido)`)
  ];

  return {
    mode: "eventual-consistency",
    description: "Escritura confirmada de inmediato en el primario; las réplicas convergen de forma asíncrona y pueden servir lecturas obsoletas mientras tanto.",
    droneId,
    previousValue,
    newValue,
    writeConfirmationLatencyTicks: 0,
    staleWindowTicks: 5,
    convergedAtTick: 5,
    reads: [
      { nodeId: "gestor-flota-replica-b", tick: 1, value: previousValue, stale: true },
      { nodeId: "gestor-flota-replica-b", tick: 6, value: newValue, stale: false }
    ],
    events,
    interpretation: "replica-b devuelve el valor anterior mientras la propagación está en curso; solo después del tick 5 todas las réplicas convergen al mismo valor."
  };
}

function simulateCausalConsistency() {
  const droneId = "D-12";
  const causalDependency = { "gestor-flota-primary": 2, "gestor-flota-replica-a": 0, "gestor-flota-replica-b": 0 };
  const replicaBBeforeCatchUp = { "gestor-flota-primary": 1, "gestor-flota-replica-a": 0, "gestor-flota-replica-b": 0 };
  const replicaBAfterCatchUp = { "gestor-flota-primary": 2, "gestor-flota-replica-a": 0, "gestor-flota-replica-b": 0 };
  const writeVector = { "gestor-flota-primary": 3, "gestor-flota-replica-a": 0, "gestor-flota-replica-b": 0 };

  const relationBeforeCatchUp = compareVectors(replicaBBeforeCatchUp, causalDependency);
  const relationAfterCatchUp = compareVectors(replicaBAfterCatchUp, causalDependency);

  const events = [
    createEvent("read-drone-available", "gestor-flota-replica-a", "read", 0, `centro-logistica observa ${droneId}.status=idle con vector ${JSON.stringify(causalDependency)}`),
    createEvent("write-mission-assigned", "gestor-flota-primary", "write", 1, `centro-logistica escribe ${droneId}.status=assigned dependiendo causalmente de la lectura anterior`),
    createEvent("buffer-replica-b", "gestor-flota-replica-b", "buffer", 2, `replica-b recibe la escritura, pero su vector ${JSON.stringify(replicaBBeforeCatchUp)} aún no domina la dependencia causal; queda en buffer`),
    createEvent("catch-up-replica-b", "gestor-flota-replica-b", "apply", 4, `replica-b aplica la escritura causal pendiente; su vector pasa a ${JSON.stringify(replicaBAfterCatchUp)}`),
    createEvent("expose-mission-assigned", "gestor-flota-replica-b", "read", 4, `${droneId}.status=assigned ya visible; la dependencia causal quedó satisfecha`)
  ];

  return {
    mode: "causal-consistency",
    description: "Una réplica retiene una escritura hasta confirmar que ya aplicó las escrituras de las que depende causalmente, evitando exponer un efecto antes que su causa.",
    droneId,
    causalDependency,
    replicaVector: { before: replicaBBeforeCatchUp, after: replicaBAfterCatchUp },
    writeVector,
    relation: { before: relationBeforeCatchUp, after: relationAfterCatchUp },
    bufferedTicks: 2,
    events,
    interpretation: "Mientras el vector de replica-b no domine la dependencia causal, la escritura permanece en buffer; en cuanto lo domina, se expone de forma segura."
  };
}

function createTimeline(events) {
  return events.map((event) => ({
    id: event.id,
    label: event.detail,
    nodeId: event.nodeId,
    time: `tick=${event.tick}`,
    decision: event.type,
    detail: event.detail
  }));
}

function createDecision(id, title, decision, recommendation) {
  return { id, title, decision, recommendation };
}

function createMetrics(raw) {
  if (raw.mode === "strong-consistency") {
    return {
      droneId: raw.droneId,
      replicasRequired: raw.replicasRequired,
      replicasAcked: raw.replicasAcked,
      confirmationLatencyTicks: raw.confirmationLatencyTicks,
      staleReadsObserved: raw.reads.filter((read) => read.stale).length,
      readAfterWriteConsistent: raw.reads.every((read) => !read.stale)
    };
  }

  if (raw.mode === "eventual-consistency") {
    return {
      droneId: raw.droneId,
      writeConfirmationLatencyTicks: raw.writeConfirmationLatencyTicks,
      staleWindowTicks: raw.staleWindowTicks,
      convergedAtTick: raw.convergedAtTick,
      staleReadsObserved: raw.reads.filter((read) => read.stale).length
    };
  }

  return {
    droneId: raw.droneId,
    bufferedTicks: raw.bufferedTicks,
    causalDependencySatisfiedBeforeCatchUp: raw.relation.before !== "before",
    causalDependencySatisfiedAfterCatchUp: raw.relation.after !== "before"
  };
}

function createObservations(raw) {
  if (raw.mode === "strong-consistency") {
    return [
      "El primario espera el ack de todas las réplicas antes de confirmar; no hay ventana en la que una lectura pueda ver un valor obsoleto.",
      "Ese mismo bloqueo es el costo: si una réplica no responde, la escritura no puede confirmarse de forma segura y el sistema pierde disponibilidad."
    ];
  }

  if (raw.mode === "eventual-consistency") {
    return [
      "El primario confirma la escritura sin esperar a las réplicas; la latencia percibida por el cliente baja, pero aparece una ventana de lecturas obsoletas.",
      "Si centro-logistica decide una asignación de misión usando una lectura obsoleta de batería, puede despachar un dron con menos carga real de la asumida."
    ];
  }

  return [
    "La réplica compara su vector local contra la dependencia causal de la escritura entrante antes de exponerla a lecturas.",
    "Retener (buffer) la escritura hasta cumplir la dependencia evita mostrar un efecto (MissionAssigned) antes que su causa (DroneAvailable observado)."
  ];
}

function createDecisions(raw) {
  if (raw.mode === "strong-consistency") {
    return [
      createDecision("quorum-write", "Escritura con confirmación total", "esperar-ack-de-todas-las-replicas", "Use consistencia fuerte solo en datos donde una lectura obsoleta sea inaceptable, como el estado de asignación de un dron."),
      createDecision("availability-tradeoff", "Costo de disponibilidad", "bloquear-si-falta-un-ack", "Documente que una réplica caída bloquea la escritura; no confirme parcialmente para no romper la garantía.")
    ];
  }

  if (raw.mode === "eventual-consistency") {
    return [
      createDecision("async-replication", "Replicación asíncrona", "confirmar-en-el-primario-y-propagar-despues", "Use consistencia eventual en datos tolerantes a staleness, como telemetría o histórico."),
      createDecision("stale-read-window", "Ventana de lectura obsoleta", "declarar-presupuesto-de-staleness", "Defina cuántos ticks/segundos de staleness son aceptables para cada dato antes de usar este modelo.")
    ];
  }

  return [
    createDecision("causal-buffering", "Buffer por dependencia causal", "retener-hasta-cumplir-dependencia", "Reutilice comparación de vectores (Sesión 24) para decidir si una réplica puede exponer una escritura."),
    createDecision("writes-follow-reads", "Writes-follow-reads", "propagar-dependencia-del-cliente", "Adjunte a cada escritura el vector que el cliente había observado antes de escribir.")
  ];
}

function createEvidence(raw) {
  if (raw.mode !== "causal-consistency") {
    return null;
  }

  return {
    causalDependency: raw.causalDependency,
    replicaVectorBeforeCatchUp: raw.replicaVector.before,
    replicaVectorAfterCatchUp: raw.replicaVector.after,
    relationBeforeCatchUp: raw.relation.before,
    relationAfterCatchUp: raw.relation.after,
    bufferedWrite: "gestor-flota-replica-b retuvo MissionAssigned hasta dominar la dependencia causal",
    reusedFrom: "compareVectors (Sesión 24 - Vector clocks y causalidad)"
  };
}

function createLearning(raw, metrics) {
  if (raw.mode === "strong-consistency") {
    return {
      objective: "Reconocer el costo de latencia/disponibilidad que paga la consistencia fuerte a cambio de lecturas siempre actualizadas.",
      keyMetrics: [
        { label: "Réplicas requeridas", value: metrics.replicasRequired, unit: "réplicas", meaning: "Cantidad de acks que debe esperar el primario antes de confirmar." },
        { label: "Latencia de confirmación", value: metrics.confirmationLatencyTicks, unit: "ticks", meaning: "Tiempo hasta que la réplica más lenta confirma." }
      ],
      checklist: ["Explique por qué la escritura no se confirma hasta el ack de la réplica más lenta.", "Explique qué pasa si una réplica no responde nunca."],
      takeaway: "Consistencia fuerte no es gratis: paga con latencia y con menor disponibilidad ante fallas parciales."
    };
  }

  if (raw.mode === "eventual-consistency") {
    return {
      objective: "Medir la ventana de staleness que introduce la replicación asíncrona y su riesgo de negocio en AURA.",
      keyMetrics: [
        { label: "Ventana de staleness", value: metrics.staleWindowTicks, unit: "ticks", meaning: "Tiempo entre la confirmación y la convergencia de todas las réplicas." },
        { label: "Lecturas obsoletas detectadas", value: metrics.staleReadsObserved, unit: "lecturas", meaning: "Lecturas que devolvieron un valor anterior al último escrito." }
      ],
      checklist: ["Identifique el tick en el que cada réplica converge.", "Explique el riesgo de negocio de decidir con una lectura obsoleta."],
      takeaway: "Consistencia eventual gana latencia y disponibilidad, pero exige declarar y tolerar una ventana de staleness explícita."
    };
  }

  return {
    objective: "Usar la comparación de vectores de la Sesión 24 para garantizar que ninguna réplica exponga un efecto antes que su causa.",
    keyMetrics: [
      { label: "Ticks en buffer", value: metrics.bufferedTicks, unit: "ticks", meaning: "Tiempo que la réplica retiene la escritura hasta cumplir la dependencia causal." },
      { label: "Dependencia satisfecha tras catch-up", value: metrics.causalDependencySatisfiedAfterCatchUp ? "sí" : "no", unit: "estado", meaning: "Indica si el vector de la réplica ya domina la dependencia causal." }
    ],
    checklist: ["Compare el vector de la réplica contra la dependencia causal antes y después del catch-up.", "Explique por qué 'before' significa que la réplica todavía no puede exponer la escritura."],
    takeaway: "Consistencia causal se ubica entre fuerte y eventual: no exige ver todo el historial, pero sí exige ver la causa antes que el efecto."
  };
}

function runConsistencyModelsLab(options = {}) {
  const mode = options.mode ?? "strong-consistency";
  if (mode === "strong-consistency") {
    return simulateStrongConsistency();
  }
  if (mode === "eventual-consistency") {
    return simulateEventualConsistency();
  }
  if (mode === "causal-consistency") {
    return simulateCausalConsistency();
  }

  throw new Error(`consistency models mode '${mode}' is not supported. Use one of: ${CONSISTENCY_MODES.join(", ")}`);
}

function createConsistencyModelsLabResult(options = {}) {
  const raw = runConsistencyModelsLab(options);
  const metrics = createMetrics(raw);
  const decisions = createDecisions(raw);
  const evidence = createEvidence(raw);

  const result = {
    labId: "consistency-models",
    session: 32,
    mode: raw.mode,
    title: "Sesión 32: Modelos de consistencia: fuerte, eventual y causal",
    summary: raw.interpretation,
    inputs: { mode: raw.mode },
    metrics,
    observations: createObservations(raw),
    decisions,
    timeline: createTimeline(raw.events),
    learning: createLearning(raw, metrics),
    recommendations: decisions.map((decision) => decision.recommendation),
    raw
  };

  if (evidence) {
    result.evidence = evidence;
  }

  return result;
}

function parseArgs(argv) {
  const options = { mode: "strong-consistency" };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--strong-consistency") {
      options.mode = "strong-consistency";
    } else if (arg === "--eventual-consistency") {
      options.mode = "eventual-consistency";
    } else if (arg === "--causal-consistency") {
      options.mode = "causal-consistency";
    } else if (arg === "--json") {
      options.json = true;
    } else if (arg === "--timeline") {
      options.timeline = true;
    } else if (arg === "--mode") {
      options.mode = argv[index + 1];
      index += 1;
    } else if (arg.startsWith("--mode=")) {
      options.mode = arg.split("=")[1];
    } else if (!arg.startsWith("--")) {
      options.mode = arg;
    }
  }

  return options;
}

function printTimeline(result) {
  console.log("Línea de tiempo Modelos de consistencia");
  result.timeline.forEach((entry) => {
    console.log(`- ${entry.label} (node=${entry.nodeId}, ${entry.time})`);
  });
}

function printReport(report) {
  console.log(`Laboratorio de Modelos de consistencia: ${report.mode}`);
  console.log(`Resumen: ${report.summary}`);
  report.observations.forEach((observation) => console.log(`- ${observation}`));
  console.log("Métricas");
  Object.entries(report.metrics).forEach(([key, value]) => console.log(`- ${key}: ${value}`));
  console.log("Decisiones");
  report.decisions.forEach((decision) => console.log(`- ${decision.title}: ${decision.decision}. ${decision.recommendation}`));
  if (report.evidence) {
    console.log("Evidencia causal");
    console.log(`- Dependencia causal: ${JSON.stringify(report.evidence.causalDependency)}`);
    console.log(`- Vector de replica-b antes: ${JSON.stringify(report.evidence.replicaVectorBeforeCatchUp)} (relación: ${report.evidence.relationBeforeCatchUp})`);
    console.log(`- Vector de replica-b después: ${JSON.stringify(report.evidence.replicaVectorAfterCatchUp)} (relación: ${report.evidence.relationAfterCatchUp})`);
    console.log(`- ${report.evidence.bufferedWrite}`);
    console.log(`- Reutiliza: ${report.evidence.reusedFrom}`);
  }
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const result = createConsistencyModelsLabResult(options);
  if (options.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  if (options.timeline) {
    printTimeline(result);
    return;
  }

  printReport(result);
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  createConsistencyModelsLabResult,
  parseArgs,
  runConsistencyModelsLab,
  simulateCausalConsistency,
  simulateEventualConsistency,
  simulateStrongConsistency
};
