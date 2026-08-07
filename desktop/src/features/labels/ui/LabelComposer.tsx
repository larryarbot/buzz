import { Tag as TagIcon } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { publishLabel, type LabelTargetKind } from "@/shared/api/social";
import { useChannelsQuery } from "@/features/channels/hooks";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import {
  SettingsOptionGroup,
  SettingsOptionRow,
} from "@/features/settings/ui/SettingsOptionGroup";
import { SettingsSectionHeader } from "@/features/settings/ui/SettingsSectionHeader";

/**
 * Compose and publish a NIP-32 label (kind:1985).
 *
 * Deliberately standalone with the subject passed in, so the same form can hang
 * off a message context menu, a profile, or a settings page without the publish
 * logic being rewritten per surface. Where it is mounted is a product decision;
 * this component is not.
 *
 * `target` fixes what the label is about when the caller already knows it (a
 * message, a person). Left undefined, the form asks — which is what a
 * settings-page mount wants.
 */
export type LabelComposerProps = {
  /** Fixed subject. Omit to let the user type one. */
  target?: { kind: LabelTargetKind; value: string; display?: string };
  /** Pre-selected channel for the `#h` scope. */
  defaultChannelId?: string;
  /** Suggested namespaces, most-likely first. */
  namespaceSuggestions?: string[];
  /** Drop the section header — for dialogs, which already have a title and
   *  cannot spare the vertical space. */
  compact?: boolean;
  onPublished?: (eventId: string) => void;
};

const DEFAULT_NAMESPACES = ["org.n2n.receipt"];

/** A pubkey and an event id are both 64 hex chars, so the shape can be checked
 *  but never the *kind* — which is exactly why the caller states it. */
function looksLikeHex64(v: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(v.trim());
}

export function LabelComposer({
  target,
  defaultChannelId,
  namespaceSuggestions = DEFAULT_NAMESPACES,
  onPublished,
  compact = false,
}: LabelComposerProps) {
  const { data: channels } = useChannelsQuery();
  const [targetKind, setTargetKind] = React.useState<LabelTargetKind>(
    target?.kind ?? "pubkey",
  );
  const [targetValue, setTargetValue] = React.useState(target?.value ?? "");
  const [namespace, setNamespace] = React.useState(
    namespaceSuggestions[0] ?? "",
  );
  const [value, setValue] = React.useState("");
  const [channelId, setChannelId] = React.useState(defaultChannelId ?? "");
  const [publishing, setPublishing] = React.useState(false);

  // A fixed subject can arrive after first render (menu opens, then the row
  // resolves). Without this the form would keep the stale one.
  React.useEffect(() => {
    if (!target) return;
    setTargetKind(target.kind);
    setTargetValue(target.value);
  }, [target]);

  const fixedTarget = target !== undefined;
  const trimmedTarget = targetValue.trim();
  const canPublish =
    !publishing &&
    namespace.trim().length > 0 &&
    value.trim().length > 0 &&
    looksLikeHex64(trimmedTarget);

  async function onPublish() {
    setPublishing(true);
    try {
      const result = await publishLabel({
        targetKind,
        target: trimmedTarget,
        namespace: namespace.trim(),
        value: value.trim(),
        channelId: channelId || null,
      });
      if (!result.accepted) {
        // The relay's own words. A refusal is usually one of two things — the
        // relay does not know kind:1985, or the signer may not write to this
        // channel — and its message is what distinguishes them.
        toast.error(`Relay rejected the label: ${result.message}`);
        return;
      }
      toast.success(`Published ${value.trim()} (${namespace.trim()})`);
      setValue("");
      onPublished?.(result.eventId);
    } catch (e) {
      toast.error(`Could not publish label: ${e}`);
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div>
      {compact ? null : (
        <SettingsSectionHeader
          title="Publish a label"
          description="NIP-32 (kind:1985). A namespaced claim about an event or a person, signed by you."
        />
      )}
      <SettingsOptionGroup>
        <SettingsOptionRow>
          <div className="min-w-0 flex-1">
            <label className="text-sm font-medium" htmlFor="label-subject">
              Subject
            </label>
            <p className="text-sm font-normal text-muted-foreground">
              {fixedTarget
                ? `Labelling this ${targetKind}.`
                : "What this label is about. An event id and a pubkey look identical, so pick which one."}
            </p>
          </div>
          {fixedTarget ? (
            <span className="font-mono text-xs text-muted-foreground">
              {target?.display ?? `${trimmedTarget.slice(0, 16)}\u2026`}
            </span>
          ) : (
            <div className="flex items-center gap-2">
              <select
                aria-label="Target kind"
                className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                value={targetKind}
                onChange={(e) =>
                  setTargetKind(e.target.value as LabelTargetKind)
                }
              >
                <option value="pubkey">pubkey</option>
                <option value="event">event</option>
              </select>
              <Input
                id="label-subject"
                aria-label="Target id"
                placeholder="64-character hex"
                className="w-[22rem] border-input font-mono text-xs"
                value={targetValue}
                onChange={(e) => setTargetValue(e.target.value)}
              />
            </div>
          )}
        </SettingsOptionRow>

        <SettingsOptionRow>
          <div className="min-w-0 flex-1">
            <label className="text-sm font-medium" htmlFor="label-namespace">
              Namespace
            </label>
            <p className="text-sm font-normal text-muted-foreground">
              The <code>L</code> tag. Reverse-domain notation keeps values
              unambiguous across publishers.
            </p>
          </div>
          <Input
            id="label-namespace"
            aria-label="Namespace"
            list="label-namespace-suggestions"
            className="w-[18rem] border-input font-mono text-xs"
            value={namespace}
            onChange={(e) => setNamespace(e.target.value)}
          />
          <datalist id="label-namespace-suggestions">
            {namespaceSuggestions.map((ns) => (
              <option key={ns} value={ns} />
            ))}
          </datalist>
        </SettingsOptionRow>

        <SettingsOptionRow>
          <div className="min-w-0 flex-1">
            <label className="text-sm font-medium" htmlFor="label-value">
              Value
            </label>
            <p className="text-sm font-normal text-muted-foreground">
              The <code>l</code> tag — the claim itself, e.g. completed.
            </p>
          </div>
          <Input
            id="label-value"
            aria-label="Label value"
            className="w-[18rem] border-input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </SettingsOptionRow>

        <SettingsOptionRow>
          <div className="min-w-0 flex-1">
            <label className="text-sm font-medium" htmlFor="label-channel">
              Channel
            </label>
            <p className="text-sm font-normal text-muted-foreground">
              Adds the <code>#h</code> scope. Without one the label is
              community-global and will not reach a channel-scoped archive
              subscription.
            </p>
          </div>
          <select
            id="label-channel"
            aria-label="Channel"
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
          >
            <option value="">(community-global)</option>
            {(channels ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </SettingsOptionRow>

        <SettingsOptionRow>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-normal text-muted-foreground">
              {canPublish
                ? ""
                : "Needs a 64-character hex subject, a namespace, and a value."}
            </p>
          </div>
          <Button onClick={onPublish} disabled={!canPublish}>
            <TagIcon className="mr-2 h-4 w-4" />
            {publishing ? "Publishing\u2026" : "Publish label"}
          </Button>
        </SettingsOptionRow>
      </SettingsOptionGroup>
    </div>
  );
}
