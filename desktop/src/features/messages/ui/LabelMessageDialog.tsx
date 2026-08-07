import { Tag as TagIcon } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { getLabels, type LabelInfo } from "@/shared/api/social";
import { LabelComposer } from "@/features/labels/ui/LabelComposer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

/**
 * NIP-32 labels on a single message, and a composer to add one.
 *
 * This is also the only reader for event-targeted labels: the profile tab
 * queries `#p`, so a label about a message had a write path and nowhere to be
 * seen. Publishing into a void is worse than not publishing.
 */
export type LabelMessageDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The message being labelled. */
  eventId: string;
  /** Channel to scope the label to, so it reaches channel-scoped subscribers. */
  channelId?: string | null;
  /** A short excerpt, so the dialog says which message this is. */
  preview?: string;
};

function whenLocal(createdAt: number): string {
  return new Date(createdAt * 1000).toLocaleString();
}

export function LabelMessageDialog({
  open,
  onOpenChange,
  eventId,
  channelId,
  preview,
}: LabelMessageDialogProps) {
  const [labels, setLabels] = React.useState<LabelInfo[]>([]);
  const [loading, setLoading] = React.useState(false);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    try {
      setLabels(await getLabels({ targetKind: "event", target: eventId }));
    } catch (e) {
      toast.error(`Could not load labels: ${String(e)}`);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  // Only fetch while open. Mounting one of these per message row and querying
  // the relay for every one of them would be a request storm for a dialog
  // nobody opened.
  React.useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="flex max-h-[85vh] max-w-xl flex-col">
        <DialogHeader>
          <DialogTitle>Label this message</DialogTitle>
          <DialogDescription>
            {preview ? `"${preview}"` : "A NIP-32 claim about this message."}
          </DialogDescription>
        </DialogHeader>

        <div className="-mr-2 space-y-4 overflow-y-auto pr-2">
          {labels.length > 0 ? (
            <ul className="divide-y rounded-2xl bg-muted/20">
              {labels.map((l) => (
                <li
                  className="flex items-center justify-between px-4 py-2.5"
                  key={l.id}
                >
                  <div className="flex min-w-0 items-center gap-2 text-sm">
                    <TagIcon className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    <span className="truncate font-medium">{l.value}</span>
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      ({l.namespace})
                    </span>
                  </div>
                  <span className="shrink-0 pl-3 text-xs text-muted-foreground">
                    {whenLocal(l.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {loading ? "Loading…" : "No labels on this message yet."}
            </p>
          )}

          <LabelComposer
            compact
            defaultChannelId={channelId ?? undefined}
            onPublished={() => void refresh()}
            target={{
              kind: "event",
              value: eventId,
              display: `${eventId.slice(0, 16)}…`,
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
