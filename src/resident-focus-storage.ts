/** Separate cache for validated positions, never a source of approved journeys. */
import type { CampaignRecord } from "./campaign.ts";

const MAX_CHARS = 256 * 1024;
type FocusReceipt = { tick: number; campaignId: string; seed: string; foundation: string; walks: readonly unknown[] };
type StoragePort = Pick<Storage, "getItem" | "setItem">;
type FocusSaveRead = { kind: "empty" } | { kind: "found"; receipt: FocusReceipt } | { kind: "invalid"; reason: string };

export function residentFocusStorageKey(campaign: CampaignRecord, foundation: string): string {
  return `advisor/resident-focus/v2/${foundation}/${campaign.id}`;
}

function checksum(text: string): string {
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
  return (sum >>> 0).toString(16).padStart(8, "0");
}

export function focusCheckpointStore(storage: StoragePort, campaign: CampaignRecord, foundation: string) {
  const key = residentFocusStorageKey(campaign, foundation);
  const bound = (r: Partial<FocusReceipt> | null): r is FocusReceipt =>
    !!r && r.campaignId === campaign.id && r.seed === campaign.seed && r.foundation === foundation &&
    typeof r.tick === "number" && Number.isSafeInteger(r.tick) && r.tick >= 0 && Array.isArray(r.walks);
  let baseline: string | null | undefined;
  let lastTick = -1;
  let empty = true;
  return {
    load(): FocusSaveRead {
      try {
        const raw = storage.getItem(key);
        if (raw === null) { baseline = null; return { kind: "empty" }; }
        if (raw.length > MAX_CHARS) throw new RangeError();
        const frame = JSON.parse(raw);
        if (!frame || typeof frame.payload !== "string" || frame.sum !== checksum(frame.payload))
          throw new RangeError();
        const receipt: Partial<FocusReceipt> | null = JSON.parse(frame.payload);
        if (!bound(receipt)) throw new RangeError();
        baseline = raw; lastTick = receipt.tick; empty = receipt.walks.length === 0;
        return { kind: "found", receipt };
      } catch {
        baseline = undefined;
        return { kind: "invalid", reason: "Saved movement could not be read or verified." };
      }
    },
    // A single key write is atomic. Re-read both before and after it; the host
    // must also hold the per-campaign Web Lock for the entire writable session.
    save(receipt: FocusReceipt): "saved" | "unchanged" | "refused" {
      if (baseline === undefined || !bound(receipt) || receipt.tick < lastTick) return "refused";
      try {
        if (storage.getItem(key) !== baseline) { baseline = undefined; return "refused"; }
        if (!receipt.walks.length && empty) return "unchanged";
        const payload = JSON.stringify(receipt);
        const raw = JSON.stringify({ payload, sum: checksum(payload) });
        if (raw === baseline) return "unchanged";
        if (raw.length > MAX_CHARS) return "refused";
        storage.setItem(key, raw);
        if (storage.getItem(key) !== raw) { baseline = undefined; return "refused"; }
        baseline = raw; lastTick = receipt.tick; empty = receipt.walks.length === 0;
        return "saved";
      } catch { return "refused"; }
    },
  };
}
