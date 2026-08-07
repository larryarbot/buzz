import { Tag as TagIcon } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { getLabels, type LabelInfo } from "@/shared/api/social";
import { LabelComposer } from "@/features/labels/ui/LabelComposer";
import { Button } from "@/shared/ui/button";

/**
 * NIP-32 labels about one pubkey, plus a composer to add another.
 *
 * Read and write sit together on purpose: a label is a claim someone made about
 * this person, and the useful question is almost always "what is already
 * claimed?" before "what do I want to claim?".
 */
export type ProfileLabelsViewProps = {
  /** The pubkey these labels are about. */
  pubkey: string;
  /** Display name for the subject, when known. */
  displayName?: string;
  /** Channel to scope new labels to, when opened from one. */
  defaultChannelId?: string;
};

function whenLocal(createdAt: number): string {
  return new Date(createdAt * 1000).toLocaleString();
}

function shortHex(s: string, n = 12): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

export function ProfileLabelsView({
  pubkey,
  displayName,
  defaultChannelId,
}: ProfileLabelsViewProps) {
  const [labels, setLabels] = React.useState<LabelInfo[]>([]);
  const [loading, setLoading] = React.useState(false);

  const refresh = React.useCallback(async () => {
    if (!pubkey) return;
    setLoading(true);
    try {
      setLabels(await getLabels({ targetKind: "pubkey", target: pubkey }));
    } catch (e) {
      // A relay that does not know kind:1985 answers this query with an empty
      // result rather than an error, so a failure here is a transport problem,
      // not "no labels".
      toast.error(`Could not load labels: ${String(e)}`);
    } finally {
      setLoading(false);
    }
  }, [pubkey]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">
            Labels about {displayName ?? shortHex(pubkey)}
          </h3>
          <Button
            disabled={loading}
            onClick={() => void refresh()}
            size="sm"
            variant="ghost"
          >
            {loading ? "Loading…" : "Refresh"}
          </Button>
        </div>

        {labels.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {loading
              ? "Loading…"
              : "No labels yet. Anyone can publish one; it carries the signer's key, not the relay's authority."}
          </p>
        ) : (
          <ul className="divide-y rounded-2xl bg-muted/20">
            {labels.map((l) => (
              <li
                className="flex items-center justify-between px-4 py-3"
                key={l.id}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <TagIcon className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    <span className="truncate">{l.value}</span>
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      ({l.namespace})
                    </span>
                  </div>
                  {/* The signer is the whole provenance of a label, so it is
                      shown on every row rather than hidden behind a hover. */}
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    by {shortHex(l.author, 16)}
                  </p>
                </div>
                <span className="shrink-0 pl-3 text-xs text-muted-foreground">
                  {whenLocal(l.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <LabelComposer
        defaultChannelId={defaultChannelId}
        onPublished={() => void refresh()}
        target={{
          kind: "pubkey",
          value: pubkey,
          display: displayName ?? shortHex(pubkey, 16),
        }}
      />
    </div>
  );
}
