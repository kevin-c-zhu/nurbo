// Saves the Relationships list to the student's account as they edit it. It
// has no React in it; app/account-data-provider.tsx uses it.
//
// Edits show right away and are saved together a moment after the last one.
// Each save says which version of the list it's based on. If the list was
// saved since (in another tab or on another device), the database refuses the
// save and sends the latest list; the edits waiting to be saved are applied
// again on top of it and saved, so neither place's changes are lost.
import { isRecord } from "./people";
import {
  isRelationshipList,
  readRelationships,
  type Relationship,
  type RelationshipList,
} from "./relationships";

// An edit to the list. It gets the latest list, like a setState updater, so it
// can be applied again on top of a newer one.
export type Change = (rows: Relationship[]) => Relationship[];

const SAVE_DELAY_MS = 600;
const RETRY_DELAY_MS = 5000;

function readError(data: unknown, fallback: string): string {
  return isRecord(data) && typeof data.error === "string" ? data.error : fallback;
}

export type SaverEvents = {
  onChange: (rows: Relationship[]) => void;
  // A save failed in a way that may pass, like being offline. It's retried.
  onRetrying: () => void;
  // A save worked after onRetrying.
  onRecovered: () => void;
  // A save was refused for good, like a list too big to save. The edits that
  // weren't saved are undone.
  onRefused: (message: string) => void;
};

export function createRelationshipSaver(initial: RelationshipList, events: SaverEvents) {
  // The list as the database last confirmed it, and the edits made since,
  // each with what to do once it's saved.
  let saved = initial;
  let pending: { change: Change; onSaved?: () => void }[] = [];
  let isSaving = false;
  let isRetrying = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const current = () => pending.reduce((rows, edit) => edit.change(rows), saved.rows);

  function saveIn(delay: number) {
    clearTimeout(timer);
    timer = setTimeout(() => void save(), delay);
  }

  async function save() {
    clearTimeout(timer);
    if (isSaving || pending.length === 0) return;
    isSaving = true;
    const sending = pending.length;
    const rows = current();
    // When to save again if edits are still waiting afterward.
    let nextDelay = SAVE_DELAY_MS;

    try {
      const response = await fetch("/api/relationships", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, version: saved.version }),
      });
      const data: unknown = await response.json().catch(() => null);

      if (response.ok && isRecord(data) && typeof data.version === "number") {
        saved = { rows, version: data.version };
        const done = pending.slice(0, sending);
        pending = pending.slice(sending);
        for (const edit of done) edit.onSaved?.();
        if (isRetrying) {
          isRetrying = false;
          events.onRecovered();
        }
      } else if (response.status === 409 && isRelationshipList(data)) {
        saved = { rows: readRelationships(data.rows), version: data.version };
        events.onChange(current());
        nextDelay = 0;
      } else if (response.status >= 500) {
        throw new Error("Server error");
      } else {
        pending = [];
        isRetrying = false;
        events.onChange(current());
        events.onRefused(readError(data, "Couldn't save your changes to Relationships."));
      }
    } catch {
      if (!isRetrying) {
        isRetrying = true;
        events.onRetrying();
      }
      nextDelay = RETRY_DELAY_MS;
    } finally {
      isSaving = false;
    }

    if (pending.length > 0) saveIn(nextDelay);
  }

  return {
    update(change: Change, onSaved?: () => void) {
      pending.push({ change, onSaved });
      events.onChange(current());
      saveIn(SAVE_DELAY_MS);
    },

    // Saves without waiting, like when the student leaves the tab.
    saveNow() {
      void save();
    },

    hasUnsavedChanges: () => isSaving || pending.length > 0,

    // Picks up changes made in another tab or on another device. It's skipped
    // while edits are waiting, since their save catches up with those anyway.
    async refresh() {
      if (isSaving || pending.length > 0) return;
      try {
        const response = await fetch("/api/relationships", { cache: "no-store" });
        const data: unknown = await response.json();
        // A save that finished while this loaded is newer than what it got.
        if (!response.ok || !isRelationshipList(data) || data.version <= saved.version) return;
        if (isSaving || pending.length > 0) return;
        saved = { rows: readRelationships(data.rows), version: data.version };
        events.onChange(current());
      } catch {
        // Offline; the next refresh will try again.
      }
    },
  };
}
