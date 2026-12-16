export interface KanbanColumnLike<T extends { id: number | string }> {
  key: string;
  items: T[];
}

export interface PendingMove {
  fromColKey: string;
  targetColKey: string;
}

export type OrderMap = Record<string, string[]>;
export type PendingMoveMap = Record<string, PendingMove>;

/**
 * Pure deep-module state resolver for Kanban boards.
 * Applies optimistic cross-stage moves first (0ms perceived latency), then
 * applies persisted per-stage card ordering.
 */
export function resolveKanbanColumns<
  T extends { id: number | string },
  C extends KanbanColumnLike<T>,
>(columns: C[], orderMap: OrderMap, pendingMoves: PendingMoveMap): C[] {
  const pendingIds = Object.keys(pendingMoves);

  // 1. Apply optimistic cross-stage moves
  let workingCols: C[] = columns;
  if (pendingIds.length > 0) {
    const movedItemsByTarget = new Map<string, T[]>();
    const movedIdSet = new Set<string>();

    for (const col of columns) {
      for (const item of col.items) {
        const idStr = String(item.id);
        const move = pendingMoves[idStr];
        if (move && move.targetColKey !== col.key) {
          movedIdSet.add(idStr);
          const list = movedItemsByTarget.get(move.targetColKey) ?? [];
          list.push(item);
          movedItemsByTarget.set(move.targetColKey, list);
        }
      }
    }

    if (movedIdSet.size > 0) {
      workingCols = columns.map((col) => {
        const incoming = movedItemsByTarget.get(col.key);
        const filtered = col.items.filter((it) => !movedIdSet.has(String(it.id)));
        if (!incoming && filtered.length === col.items.length) return col;
        return {
          ...col,
          items: incoming ? [...filtered, ...incoming] : filtered,
        };
      });
    }
  }

  // 2. Apply saved per-stage card order
  return workingCols.map((col) => {
    const savedOrder = orderMap[col.key];
    if (!savedOrder || savedOrder.length === 0) return col;
    const rank = new Map<string, number>();
    savedOrder.forEach((id, idx) => rank.set(id, idx));
    const sorted = [...col.items].sort((a, b) => {
      const ra = rank.get(String(a.id));
      const rb = rank.get(String(b.id));
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return 0;
    });
    return { ...col, items: sorted };
  });
}

/**
 * Drops any pending optimistic moves that the server-authoritative columns
 * have already reflected.
 */
export function reconcilePendingMoves<
  T extends { id: number | string },
  C extends KanbanColumnLike<T>,
>(columns: C[], pendingMoves: PendingMoveMap): PendingMoveMap {
  const keys = Object.keys(pendingMoves);
  if (keys.length === 0) return pendingMoves;

  const actualColById = new Map<string, string>();
  for (const col of columns) {
    for (const item of col.items) {
      actualColById.set(String(item.id), col.key);
    }
  }

  let changed = false;
  const next: PendingMoveMap = {};
  for (const id of keys) {
    const move = pendingMoves[id];
    const actualCol = actualColById.get(id);
    // Clear once the item has arrived in targetColKey or disappeared from the board
    if (!actualCol || actualCol === move.targetColKey) {
      changed = true;
    } else {
      next[id] = move;
    }
  }
  return changed ? next : pendingMoves;
}

/**
 * Inserts `movingId` at `targetIndex` within a column's item IDs (clamped to bounds).
 */
export function reorderColumnIds<T extends { id: number | string }>(
  items: T[],
  movingId: string,
  targetIndex: number
): string[] {
  const baseIds = items.map((it) => String(it.id)).filter((id) => id !== movingId);
  const clamped = Math.max(0, Math.min(targetIndex, baseIds.length));
  baseIds.splice(clamped, 0, movingId);
  return baseIds;
}
