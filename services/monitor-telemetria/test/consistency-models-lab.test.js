const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const {
  createConsistencyModelsLabResult,
  parseArgs,
  runConsistencyModelsLab,
  simulateCausalConsistency,
  simulateEventualConsistency,
  simulateStrongConsistency
} = require("../src/consistency-models-lab");

const labPath = path.join(__dirname, "..", "src", "consistency-models-lab.js");

test("strong consistency blocks confirmation until every replica acks and reads never go stale", () => {
  const result = simulateStrongConsistency();

  assert.equal(result.mode, "strong-consistency");
  assert.equal(result.replicasAcked, result.replicasRequired);
  assert.equal(result.confirmationLatencyTicks, 2);
  assert.ok(result.reads.every((read) => read.stale === false));
});

test("eventual consistency confirms immediately and exposes a stale read before convergence", () => {
  const result = simulateEventualConsistency();

  assert.equal(result.mode, "eventual-consistency");
  assert.equal(result.writeConfirmationLatencyTicks, 0);
  assert.equal(result.staleWindowTicks, 5);
  assert.equal(result.reads[0].stale, true);
  assert.equal(result.reads[0].value, result.previousValue);
  assert.equal(result.reads[1].stale, false);
  assert.equal(result.reads[1].value, result.newValue);
});

test("causal consistency buffers a write until the replica vector dominates the causal dependency", () => {
  const result = simulateCausalConsistency();

  assert.equal(result.mode, "causal-consistency");
  assert.equal(result.relation.before, "before");
  assert.notEqual(result.relation.after, "before");
  assert.deepEqual(result.replicaVector.after, result.causalDependency);
});

test("structured result exposes summary, observations, decisions, metrics, timeline and learning", () => {
  const result = createConsistencyModelsLabResult({ mode: "causal-consistency" });

  assert.equal(result.labId, "consistency-models");
  assert.equal(result.session, 32);
  assert.equal(result.mode, "causal-consistency");
  assert.equal(typeof result.summary, "string");
  assert.ok(Array.isArray(result.observations));
  assert.ok(Array.isArray(result.decisions));
  assert.equal(result.metrics.causalDependencySatisfiedBeforeCatchUp, false);
  assert.equal(result.metrics.causalDependencySatisfiedAfterCatchUp, true);
  assert.equal(result.timeline.length, result.raw.events.length);
  assert.equal(typeof result.learning.objective, "string");
  assert.ok(result.learning.checklist.length >= 2);
  assert.equal(result.evidence.relationBeforeCatchUp, "before");
  assert.equal(result.evidence.reusedFrom, "compareVectors (Sesión 24 - Vector clocks y causalidad)");
});

test("strong and eventual modes do not expose causal evidence", () => {
  assert.equal(createConsistencyModelsLabResult({ mode: "strong-consistency" }).evidence, undefined);
  assert.equal(createConsistencyModelsLabResult({ mode: "eventual-consistency" }).evidence, undefined);
});

test("runConsistencyModelsLab supports the three Session 32 modes", () => {
  ["strong-consistency", "eventual-consistency", "causal-consistency"].forEach((mode) => {
    const result = runConsistencyModelsLab({ mode });

    assert.equal(result.mode, mode);
  });
});

test("parseArgs supports flags, positional modes, json and timeline", () => {
  assert.deepEqual(parseArgs(["--strong-consistency"]), { mode: "strong-consistency" });
  assert.deepEqual(parseArgs(["--eventual-consistency"]), { mode: "eventual-consistency" });
  assert.deepEqual(parseArgs(["--causal-consistency"]), { mode: "causal-consistency" });
  assert.deepEqual(parseArgs(["eventual-consistency"]), { mode: "eventual-consistency" });
  assert.deepEqual(parseArgs(["--mode", "causal-consistency"]), { mode: "causal-consistency" });
  assert.deepEqual(parseArgs(["--mode=strong-consistency", "--json", "--timeline"]), { mode: "strong-consistency", json: true, timeline: true });
});

test("CLI prints JSON structured result", () => {
  const output = execFileSync(process.execPath, [labPath, "--eventual-consistency", "--json"], { encoding: "utf8" });
  const payload = JSON.parse(output);

  assert.equal(payload.labId, "consistency-models");
  assert.equal(payload.mode, "eventual-consistency");
  assert.equal(payload.metrics.staleWindowTicks, 5);
});

test("CLI default causal-consistency report includes concrete vector evidence", () => {
  const output = execFileSync(process.execPath, [labPath, "--causal-consistency"], { encoding: "utf8" });

  assert.match(output, /Evidencia causal/);
  assert.match(output, /Dependencia causal: \{"gestor-flota-primary":2,"gestor-flota-replica-a":0,"gestor-flota-replica-b":0\}/);
  assert.match(output, /relación: before/);
  assert.match(output, /Reutiliza: compareVectors \(Sesión 24 - Vector clocks y causalidad\)/);
});

test("unsupported mode throws a helpful error", () => {
  assert.throws(
    () => runConsistencyModelsLab({ mode: "linearizable" }),
    /not supported.*strong-consistency, eventual-consistency, causal-consistency/
  );
});
