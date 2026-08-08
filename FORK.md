# buzz-plus — upstream Buzz, plus NIP-32 labels end to end

This fork tracks [`block/buzz`](https://github.com/block/buzz) `main` and adds one
capability the upstream relay does not have: **NIP-32 labels (kind:1985), from the
relay that accepts them to the UI that writes and reads them.**

Every feature is also open upstream as a focused branch. If any of them merge, they
disappear from this fork's diff on the next sync. Nothing here is a private detour —
it is the same commits, offered upstream and maintained downstream in the meantime.

## What it adds

| | branch | upstream |
|---|---|---|
| Relay accepts kind:1985 and advertises NIP-32 | `feat/nip32-labels` | [block/buzz#5127](https://github.com/block/buzz/pull/5127) · [#5126](https://github.com/block/buzz/issues/5126) |
| A reader for the local archive | `feat/local-archive-viewer` | not yet proposed |
| Publish a label (tauri command + composer UI) | `feat/label-composer` | depends on #5127 |
| A **Labels** tab on the profile panel | `feat/profile-labels` | depends on #5127 |
| **Label message…** in the message action menu | `feat/message-labels` | depends on #5127 |

`buzz-plus` is the integration branch: upstream `main` with all five merged.

## Why labels, and why here

NIP-32 is the general attestation primitive — `L` names a namespace, `l` carries the
value, and the target is a `p`/`e`/`a`/`r`/`t` tag. Accepting it is catching up rather
than innovating: most relays are kind-agnostic and already carry labels.

What is unusual is the other half. Buzz publishes a NIP-11 `self` — a relay identity
independent of its administrator — and implements NIP-43, which *requires* relay-signed
membership events to be signed by that `self` key. So Buzz already has an identity
**bound to its endpoint** and already signs with it.

Give that identity the ability to issue labels and a reader can verify *the relay at
this address made this claim*. That is strictly stronger than what a relay-signed event
alone gives you: live NIP-29 relays sign group metadata with a relay key but do not
publish `self`, so the most anyone can conclude there is "some key signed this".

## Running it

```bash
git clone -b buzz-plus <this fork> && cd buzz
. ./bin/activate-hermit
just ci            # the same gate upstream runs
```

The desktop app is built the usual way; the label surfaces are at **Settings → Local
archive** (viewer + composer), **any profile → Labels**, and **a message → ⋯ → Label
message…**.

A label needs a relay that accepts kind:1985 — this fork's relay, or any kind-agnostic
relay. Against stock Buzz the publish is refused with `restricted: unknown event kind`,
which is the gap #5127 closes.

## Keeping up with upstream

`buzz-plus` is merged from `origin/main` hourly by a timer that only interrupts when a
human is needed: silent when the merge is clean and still compiles, loud when it
conflicts or when a clean merge stops building. Two recurring collision points, both
append-only lists everyone adds to:

- `crates/buzz-relay/src/handlers/ingest.rs` — the kind import list
- `desktop/src-tauri/src/lib.rs` — the `mod` list and the `invoke_handler` list

Both resolve the same way: keep both sides, restore alphabetical order, let `cargo fmt`
handle the wrapping.

## Verification

Each branch passes `just ci` independently, and so does the merge. The relay change
carries unit tests plus an e2e test in `buzz-test-client` that was checked against stock
Buzz as a control — it fails there with `restricted: unknown event kind`, so it
discriminates rather than passing vacuously.
