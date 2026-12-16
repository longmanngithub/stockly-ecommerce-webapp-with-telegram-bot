import { describe, expect, it } from "vitest";
import {
  reconcilePendingMoves,
  reorderColumnIds,
  resolveKanbanColumns,
} from "./kanbanState";

interface DemoCard {
  id: number;
  title: string;
}

describe("kanbanState deep module", () => {
  const baseColumns = [
    {
      key: "new",
      items: [
        { id: 1, title: "A" },
        { id: 2, title: "B" },
      ] as DemoCard[],
    },
    {
      key: "qualified",
      items: [{ id: 3, title: "C" }] as DemoCard[],
    },
  ];

  it("applies optimistic cross-stage moves immediately before server refresh", () => {
    const resolved = resolveKanbanColumns(
      baseColumns,
      { qualified: ["1", "3"] },
      { "1": { fromColKey: "new", targetColKey: "qualified" } }
    );

    expect(resolved[0].items.map((i) => i.id)).toEqual([2]);
    expect(resolved[1].items.map((i) => i.id)).toEqual([1, 3]);
  });

  it("reorders cards cleanly within a stage", () => {
    const nextIds = reorderColumnIds(baseColumns[0].items, "2", 0);
    expect(nextIds).toEqual(["2", "1"]);

    const resolved = resolveKanbanColumns(baseColumns, { new: nextIds }, {});
    expect(resolved[0].items.map((i) => i.id)).toEqual([2, 1]);
  });

  it("reconciles pending moves once server columns reflect the new stage", () => {
    const serverUpdated = [
      { key: "new", items: [{ id: 2, title: "B" }] },
      {
        key: "qualified",
        items: [
          { id: 3, title: "C" },
          { id: 1, title: "A" },
        ],
      },
    ];

    const pending = {
      "1": { fromColKey: "new", targetColKey: "qualified" },
      "2": { fromColKey: "new", targetColKey: "qualified" },
    };

    const reconciled = reconcilePendingMoves(serverUpdated, pending);
    expect(reconciled).toEqual({
      "2": { fromColKey: "new", targetColKey: "qualified" },
    });
  });
});
