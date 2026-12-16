"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, Mail, MessageSquarePlus } from "lucide-react";
import { api, parseApiError, type ActivityItem } from "@/lib/api";
import { PopoverSelect } from "@/components/ui/PopoverSelect";

export function ChatterPanel({
  resModel,
  resId,
  messages,
  onOrderNoteAdded,
}: {
  resModel: string;
  resId: string | number;
  messages?: Array<{
    id: number;
    channel: string;
    recipient: string | null;
    subject: string;
    body: string;
    created_at: string;
  }>;
  onOrderNoteAdded?: () => void;
}) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [noteBody, setNoteBody] = useState("");
  const [noteChannel, setNoteChannel] = useState<"note" | "email">("note");
  const [actType, setActType] = useState<"call" | "email" | "meeting" | "todo">("todo");
  const [actSummary, setActSummary] = useState("");
  const [actDue, setActDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const loadActivities = useCallback(async () => {
    try {
      const res = await api.listActivities(resModel, String(resId));
      setActivities(res.data || []);
    } catch {
      // silent if offline/unpermitted
    }
  }, [resModel, resId]);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities]);

  async function submitNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteBody.trim()) return;
    setBusy(true);
    setErr("");
    try {
      if (resModel === "crm.lead") {
        await api.addCrmLeadNote(Number(resId), { body: noteBody.trim(), channel: noteChannel });
      } else {
        await api.addOrderNote(String(resId), { body: noteBody.trim(), channel: noteChannel });
      }
      setNoteBody("");
      onOrderNoteAdded?.();
    } catch (error) {
      setErr(parseApiError(error, "Unable to log note"));
    } finally {
      setBusy(false);
    }
  }

  async function submitActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!actSummary.trim()) return;
    setBusy(true);
    setErr("");
    try {
      await api.createActivity({
        res_model: resModel,
        res_id: String(resId),
        activity_type: actType,
        summary: actSummary.trim(),
        due_date: actDue || undefined,
      });
      setActSummary("");
      setActDue("");
      await loadActivities();
    } catch (error) {
      setErr(parseApiError(error, "Unable to schedule activity"));
    } finally {
      setBusy(false);
    }
  }

  async function markDone(id: number) {
    setBusy(true);
    try {
      await api.completeActivity(id);
      await loadActivities();
    } catch (error) {
      setErr(parseApiError(error, "Unable to complete activity"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 pt-3 border-t border-[var(--border)]">
      {err && <div className="text-xs font-mono text-[var(--accent)]">[ERROR: {err}]</div>}

      {/* Scheduled Follow-up Activities */}
      <div className="space-y-2">
        <div className="label-tech flex items-center gap-1.5">
          <CalendarClock className="w-3.5 h-3.5 text-[var(--accent)]" />
          Scheduled Activities ({activities.length})
        </div>

        {activities.length > 0 && (
          <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {activities.map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-medium text-[var(--text-display)] truncate">
                    [{a.activity_type.toUpperCase()}] {a.summary}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--text-secondary)]">
                    {a.due_date ? `Due ${a.due_date}` : "No due date"} · {a.state.toUpperCase()}
                  </div>
                </div>
                {a.state === "open" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => markDone(a.id)}
                    className="nd-btn-secondary h-8 min-h-[32px] px-2.5 text-[10px] shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Done
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        <form onSubmit={submitActivity} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-3">
            <PopoverSelect
              value={actType}
              onChange={(v) => setActType(v as "call" | "email" | "meeting" | "todo")}
              options={[
                { value: "todo", label: "To-Do" },
                { value: "call", label: "Call" },
                { value: "email", label: "Email" },
                { value: "meeting", label: "Meeting" },
              ]}
            />
          </div>
          <input
            value={actSummary}
            onChange={(e) => setActSummary(e.target.value)}
            placeholder="Schedule next follow-up..."
            className="sm:col-span-5 h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs text-[var(--text-display)]"
          />
          <input
            type="date"
            value={actDue}
            onChange={(e) => setActDue(e.target.value)}
            className="sm:col-span-2 h-10 px-2 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs font-mono text-[var(--text-display)]"
          />
          <button
            type="submit"
            disabled={busy || !actSummary.trim()}
            className="sm:col-span-2 nd-btn-secondary h-10 justify-center text-[11px]"
          >
            Schedule
          </button>
        </form>
      </div>

      {/* Chatter Notes & Messages (when attached to sale.order or crm.lead) */}
      {(resModel === "sale.order" || resModel === "crm.lead") && (
        <div className="space-y-2 pt-2 border-t border-[var(--border)]">
          <div className="label-tech flex items-center gap-1.5">
            <MessageSquarePlus className="w-3.5 h-3.5" />
            Internal Chatter & Dispatch Log ({messages?.length || 0})
          </div>

          <form onSubmit={submitNote} className="space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNoteChannel("note")}
                className={`h-8 px-3 rounded-full text-[11px] font-mono uppercase ${
                  noteChannel === "note"
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border-visible)] text-[var(--text-secondary)]"
                }`}
              >
                Internal Note
              </button>
              <button
                type="button"
                onClick={() => setNoteChannel("email")}
                className={`h-8 px-3 rounded-full text-[11px] font-mono uppercase ${
                  noteChannel === "email"
                    ? "bg-[var(--surface-invert)] text-[var(--text-on-invert)]"
                    : "border border-[var(--border-visible)] text-[var(--text-secondary)]"
                }`}
              >
                <Mail className="w-3 h-3 inline mr-1" /> Message Customer
              </button>
            </div>
            <div className="flex gap-2">
              <input
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Write a log note or customer message..."
                className="flex-1 h-10 px-3 rounded-[8px] border border-[var(--border-visible)] bg-transparent text-xs text-[var(--text-display)]"
              />
              <button
                type="submit"
                disabled={busy || !noteBody.trim()}
                className="nd-btn-primary h-10 px-4 text-xs"
              >
                Post
              </button>
            </div>
          </form>

          {messages && messages.length > 0 && (
            <div className="divide-y divide-[var(--border)] border-y border-[var(--border)] max-h-56 overflow-y-auto">
              {messages.map((m) => (
                <div key={m.id} className="py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-secondary)]">
                    <span className="uppercase">{m.channel} · {m.subject}</span>
                    <span>{new Date(m.created_at).toLocaleString()}</span>
                  </div>
                  <div className="text-[var(--text-primary)] whitespace-pre-wrap">{m.body}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
