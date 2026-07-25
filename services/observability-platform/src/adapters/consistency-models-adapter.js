const { createConsistencyModelsLabResult } = require("../../../monitor-telemetria/src/consistency-models-lab");

const CONSISTENCY_MODELS_MODES = [
  {
    id: "strong-consistency",
    title: "Consistencia fuerte",
    description: "La escritura espera confirmación de todas las réplicas; toda lectura posterior ve el valor más reciente, al costo de latencia y disponibilidad."
  },
  {
    id: "eventual-consistency",
    title: "Consistencia eventual",
    description: "La escritura se confirma de inmediato en el primario; las réplicas convergen de forma asíncrona y pueden servir lecturas obsoletas mientras tanto."
  },
  {
    id: "causal-consistency",
    title: "Consistencia causal",
    description: "Una réplica retiene una escritura hasta comprobar, con vector clocks, que ya aplicó las escrituras de las que depende causalmente."
  }
];

function listConsistencyModelsModes() {
  return CONSISTENCY_MODELS_MODES;
}

function runConsistencyModelsObservabilityLab(mode = "strong-consistency") {
  if (!CONSISTENCY_MODELS_MODES.some((candidate) => candidate.id === mode)) {
    const error = new Error(`consistency-models mode '${mode}' is not available in the observability platform`);
    error.statusCode = 400;
    throw error;
  }

  return createConsistencyModelsLabResult({ mode });
}

module.exports = {
  listConsistencyModelsModes,
  runConsistencyModelsObservabilityLab
};
