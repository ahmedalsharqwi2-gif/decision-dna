/**
 * Decision-to-decision dependency graph helpers.
 * Used for impact analysis (downstream closure) and cycle detection.
 * Both provably terminate on cyclic input (visited guards).
 */

/** Returns the cycle path if `startId` can reach itself, else null. */
export function detectCycle(startId: string, edges: Map<string, string[]>): string[] | null {
  const visited = new Set<string>();
  const stack: string[] = [];
  const inStack = new Set<string>();

  const dfs = (node: string): string[] | null => {
    visited.add(node);
    stack.push(node);
    inStack.add(node);
    for (const next of edges.get(node) ?? []) {
      if (!visited.has(next)) {
        const found = dfs(next);
        if (found) return found;
      } else if (inStack.has(next)) {
        return [...stack.slice(stack.indexOf(next)), next];
      }
    }
    stack.pop();
    inStack.delete(node);
    return null;
  };

  return dfs(startId);
}

/** Throws with the cycle path if adding the graph has any cycle reachable from changedId. */
export function assertAcyclic(changedId: string, edges: Map<string, string[]>): void {
  const cycle = detectCycle(changedId, edges);
  if (cycle) {
    throw new Error(`Cyclic decision dependency detected: ${cycle.join(' -> ')}`);
  }
}

/**
 * All decisions downstream of `startId` (decisions that depend on it,
 * directly or transitively). `dependents` maps decision id -> ids of
 * decisions that depend on it (reverse edges).
 */
export function collectDownstream(startId: string, dependents: Map<string, string[]>): Set<string> {
  const out = new Set<string>();
  const queue = [startId];
  while (queue.length > 0) {
    const current = queue.pop()!;
    for (const next of dependents.get(current) ?? []) {
      if (!out.has(next)) {
        out.add(next);
        queue.push(next);
      }
    }
  }
  out.delete(startId);
  return out;
}
