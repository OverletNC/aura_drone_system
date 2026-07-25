const test = require("node:test");
const assert = require("node:assert/strict");
const { listConsistencyModelsModes, runConsistencyModelsObservabilityLab } = require("../src/adapters/consistency-models-adapter");

const expectedModeIds = ["strong-consistency", "eventual-consistency", "causal-consistency"];

test("consistency models adapter exposes every supported Session 32 mode", () => {
  assert.deepEqual(listConsistencyModelsModes().map((mode) => mode.id), expectedModeIds);
});

test("consistency models adapter runs every listed mode through the structured envelope", () => {
  listConsistencyModelsModes().forEach((mode) => {
    const result = runConsistencyModelsObservabilityLab(mode.id);

    assert.equal(result.labId, "consistency-models");
    assert.equal(result.session, 32);
    assert.equal(result.mode, mode.id);
    assert.equal(typeof result.summary, "string");
    assert.ok(Array.isArray(result.observations));
    assert.ok(Array.isArray(result.timeline));
    assert.ok(Array.isArray(result.decisions));
    assert.ok(result.decisions.length > 0);
    assert.equal(typeof result.raw, "object");
    assert.equal(result.raw.mode, mode.id);
    assert.equal(typeof result.learning.objective, "string");
    assert.ok(Array.isArray(result.learning.keyMetrics));
    assert.ok(result.learning.keyMetrics.length > 0);
    assert.ok(Array.isArray(result.learning.checklist));
    assert.ok(result.learning.checklist.length >= 2);
    assert.equal(typeof result.learning.takeaway, "string");
  });
});

test("consistency models adapter exposes causal evidence reusing vector clocks comparison", () => {
  const causal = runConsistencyModelsObservabilityLab("causal-consistency");

  assert.equal(causal.evidence.relationBeforeCatchUp, "before");
  assert.notEqual(causal.evidence.relationAfterCatchUp, "before");
  assert.equal(causal.evidence.reusedFrom, "compareVectors (Sesión 24 - Vector clocks y causalidad)");
});

test("consistency models adapter rejects unsupported modes", () => {
  assert.throws(
    () => runConsistencyModelsObservabilityLab("linearizable"),
    (error) => error.statusCode === 400 && /not available/.test(error.message)
  );
});
