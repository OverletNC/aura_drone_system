class FleetManager {
  constructor() {
    this.assignments = new Map();
    this.latestFenceByDrone = new Map();
    this.currentLeaderEpoch = 7;
  }

  assignDroneIfAvailable({ droneId, missionId, actor, nowMs, lease, fence, leader }) {
    if (this.isLeaderStale(leader)) {
      return {
        decision: 'rejected',
        reason: 'stale-leader',
        detail: `leader epoch ${leader.epoch} < current epoch ${this.currentLeaderEpoch}`,
        actor,
        missionId,
      };
    }

    if (this.isLeaseExpired(lease, nowMs)) {
      const deadline = lease.acquiredAtMs + lease.ttlMs;
      return {
        decision: 'rejected',
        reason: 'lease-expired',
        detail: `lease deadline ${deadline}ms < nowMs ${nowMs}ms`,
        actor,
        missionId,
      };
    }

    if (this.isFenceStale(droneId, fence)) {
      return {
        decision: 'rejected',
        reason: 'stale-fence',
        detail: `fence ${fence} < latest accepted fence ${this.latestFenceByDrone.get(droneId)}`,
        actor,
        missionId,
      };
    }

    if (this.assignments.has(droneId)) {
      return {
        decision: 'rejected',
        reason: 'already-assigned',
        detail: `${droneId} already assigned to ${this.assignments.get(droneId).missionId}`,
        actor,
        missionId,
      };
    }

    this.assignments.set(droneId, { missionId, actor, fence, acceptedAtMs: nowMs });
    this.latestFenceByDrone.set(droneId, fence);

    return {
      decision: 'accepted',
      missionId,
      fence,
      actor,
      acceptedAtMs: nowMs,
    };
  }

  isLeaseExpired(lease, nowMs) {
    return nowMs > lease.acquiredAtMs + lease.ttlMs;
  }

  isFenceStale(droneId, fence) {
    const latest = this.latestFenceByDrone.get(droneId);
    if (latest === undefined) return false;
    return fence < latest;
  }

  isLeaderStale(leader) {
    return leader.epoch < this.currentLeaderEpoch;
  }
}

function runScenario() {
  const fleetManager = new FleetManager();

  const lc2 = fleetManager.assignDroneIfAvailable({
    droneId: 'Drone-Alpha-1',
    missionId: 'M-2002',
    actor: 'LC2',
    nowMs: 4600,
    lease: {
      lockKey: 'lock:drone:Alpha',
      owner: 'LC2',
      acquiredAtMs: 4500,
      ttlMs: 3000,
    },
    fence: 22,
    leader: { id: 'RP4', epoch: 7 },
  });

  const lc1Old = fleetManager.assignDroneIfAvailable({
    droneId: 'Drone-Alpha-1',
    missionId: 'M-2001',
    actor: 'LC1-old',
    nowMs: 7600,
    lease: {
      lockKey: 'lock:drone:Alpha',
      owner: 'LC1',
      acquiredAtMs: 0,
      ttlMs: 3000,
    },
    fence: 21,
    leader: { id: 'RP4', epoch: 7 },
  });

  const rp5OldLeader = fleetManager.assignDroneIfAvailable({
    droneId: 'Drone-Alpha-1',
    missionId: 'M-2003',
    actor: 'RP5-old-leader',
    nowMs: 8000,
    lease: {
      lockKey: 'lock:drone:Alpha',
      owner: 'RP5',
      acquiredAtMs: 0,
      ttlMs: 3000,
    },
    fence: 20,
    leader: { id: 'RP5', epoch: 6 },
  });

  return {
    lc2,
    lc1Old,
    rp5OldLeader,
    assignments: Array.from(fleetManager.assignments.entries()),
    limitations: [
      'El tiempo es simulado (nowMs), no real: no hay red, ni Redis, ni persistencia.',
      'El fencing token no es generado por un servidor central; en producción lo emitiría etcd o Redis con INCR atómico.',
      'currentLeaderEpoch está hardcodeado: en producción viene del coordinador de consenso.',
      'No hay renovación de lease, expiración asíncrona ni detección de heartbeat.',
      'La doble asignación se previene solo en memoria del proceso; no es distribuida.',
    ],
  };
}

console.log(JSON.stringify(runScenario(), null, 2));
