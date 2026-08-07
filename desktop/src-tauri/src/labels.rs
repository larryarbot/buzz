//! NIP-32 label builders (kind:1985).
//!
//! Separate from [`crate::events`] because that module sits at the repo's
//! 1000-line ceiling; the size ratchet in `desktop/scripts/check-file-sizes.mjs`
//! refuses to let it grow. Labels being their own module is the better shape
//! anyway — they are a general attestation primitive rather than another chat
//! operation, and they are the one kind whose tag layout a reader must be able
//! to trust exactly.

use nostr::{Event, EventBuilder, EventId, Kind};
use serde::Serialize;
use uuid::Uuid;

use buzz_core_pkg::kind::KIND_LABEL;

use crate::events::{check_content, check_pubkey, tag};

/// A label flattened for display: the `L`/`l` pair lifted out of the tags.
///
/// The UI should not have to re-derive NIP-32 tag semantics — in particular
/// that `l`'s third element is the namespace mark, not a second value.
#[derive(Debug, Serialize)]
pub struct LabelInfo {
    pub id: String,
    /// Who signed the label. The claim is only ever as good as this key.
    pub author: String,
    pub created_at: u64,
    pub namespace: String,
    pub value: String,
}

/// Flatten kind:1985 events into [`LabelInfo`], dropping any that are not
/// actually labels.
///
/// A kind:1985 event with no `l` tag is malformed under NIP-32 and is skipped
/// rather than rendered as an empty row — showing a blank claim would imply
/// something was said when nothing was.
pub fn labels_from_events(events: &[Event]) -> Vec<LabelInfo> {
    events
        .iter()
        .filter(|e| e.kind.as_u16() as u32 == KIND_LABEL)
        .filter_map(|e| {
            let l = e
                .tags
                .iter()
                .map(|t| t.clone().to_vec())
                .find(|t| t.first().map(String::as_str) == Some("l"))?;
            let value = l.get(1)?.clone();
            if value.is_empty() {
                return None;
            }
            // Prefer the mark on the `l` tag: NIP-32 requires it to match an `L`
            // in the same event, and it is unambiguous even when several
            // namespaces are present.
            let namespace = l.get(2).cloned().unwrap_or_else(|| {
                e.tags
                    .iter()
                    .map(|t| t.clone().to_vec())
                    .find(|t| t.first().map(String::as_str) == Some("L"))
                    .and_then(|t| t.get(1).cloned())
                    .unwrap_or_default()
            });
            Some(LabelInfo {
                id: e.id.to_hex(),
                author: e.pubkey.to_hex(),
                created_at: e.created_at.as_secs(),
                namespace,
                value,
            })
        })
        .collect()
}

/// What a label is about.
///
/// NIP-32 targets an event, a pubkey, an address, a relay, or a topic — the tag
/// name is the only difference. An event id and a pubkey are both 64 hex
/// characters, so the caller states which it means rather than the builder
/// guessing from the shape of a string and silently labelling the wrong thing.
pub enum LabelTarget {
    Event(EventId),
    Pubkey(String),
}

/// Kind 1985 — a NIP-32 label.
///
/// `L` names the namespace and `l` carries the value, marked with that
/// namespace. NIP-32: "If using an `L` tag, `l` tags MUST include a mark
/// matching an `L` tag value in the same event" — so both are written here
/// together and cannot drift apart at a call site.
///
/// `channel_id` adds the `#h` scope. It is optional because a label may be
/// community-global, but note that a channel-scoped subscription will not match
/// a label published without it: the relay accepts the event and the client
/// simply never sees it, which reads as the relay silently dropping the write.
pub fn build_label(
    target: &LabelTarget,
    namespace: &str,
    value: &str,
    channel_id: Option<Uuid>,
    content: &str,
) -> Result<EventBuilder, String> {
    check_content(content)?;
    if namespace.trim().is_empty() {
        return Err("label namespace must not be empty".into());
    }
    if value.trim().is_empty() {
        return Err("label value must not be empty".into());
    }

    let mut tags = vec![
        tag(vec!["L", namespace])?,
        tag(vec!["l", value, namespace])?,
    ];
    match target {
        LabelTarget::Event(id) => tags.push(tag(vec!["e", &id.to_hex()])?),
        LabelTarget::Pubkey(pk) => {
            // Fail here rather than letting the relay refuse a signed event: a
            // rejection comes back generic, with no clue which field was wrong.
            check_pubkey(pk)?;
            tags.push(tag(vec!["p", &pk.to_ascii_lowercase()])?);
        }
    }
    if let Some(channel) = channel_id {
        tags.push(tag(vec!["h", &channel.to_string()])?);
    }
    Ok(EventBuilder::new(Kind::Custom(KIND_LABEL as u16), content).tags(tags))
}

#[cfg(test)]
mod tests {
    use super::*;
    use nostr::Keys;

    const ALICE_HEX: &str = "79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798";

    fn tags_of(b: EventBuilder) -> Vec<Vec<String>> {
        b.sign_with_keys(&Keys::generate())
            .expect("sign")
            .tags
            .iter()
            .map(|t| t.clone().to_vec())
            .collect()
    }

    fn alice() -> LabelTarget {
        LabelTarget::Pubkey(ALICE_HEX.to_string())
    }

    /// Per NIP-32: "If using an `L` tag, `l` tags MUST include a mark matching
    /// an `L` tag value in the same event." The builder is the only place that
    /// can guarantee the two agree.
    #[test]
    fn label_marks_the_l_tag_with_its_namespace() {
        const NS: &str = "org.n2n.receipt";
        let tags = tags_of(build_label(&alice(), NS, "completed", None, "").expect("valid label"));
        let l = tags
            .iter()
            .find(|t| t.first().map(String::as_str) == Some("l"))
            .expect("l tag present");
        assert_eq!(
            l,
            &vec!["l".to_string(), "completed".to_string(), NS.to_string()],
            "the `l` tag must carry the namespace as its mark, not just the value"
        );
    }

    /// An event id and a pubkey are both 64 hex characters. If these produced
    /// the same tag, a label meant for a person would silently attach to an
    /// event — undetectable by reading the published event.
    #[test]
    fn label_target_kind_decides_the_tag_name() {
        let by_pubkey = tags_of(build_label(&alice(), "ns", "v", None, "").unwrap());
        let names: Vec<&str> = by_pubkey
            .iter()
            .filter_map(|t| t.first().map(String::as_str))
            .collect();
        assert!(names.contains(&"p"), "pubkey target must emit a `p` tag");
        assert!(
            !names.contains(&"e"),
            "pubkey target must NOT emit an `e` tag"
        );

        let id = EventId::from_hex(ALICE_HEX).unwrap();
        let by_event = tags_of(build_label(&LabelTarget::Event(id), "ns", "v", None, "").unwrap());
        let names: Vec<&str> = by_event
            .iter()
            .filter_map(|t| t.first().map(String::as_str))
            .collect();
        assert!(names.contains(&"e"), "event target must emit an `e` tag");
        assert!(
            !names.contains(&"p"),
            "event target must NOT emit a `p` tag"
        );
    }

    #[test]
    fn label_scopes_to_a_channel_only_when_asked() {
        let channel = Uuid::new_v4();
        let scoped = tags_of(build_label(&alice(), "ns", "v", Some(channel), "").unwrap());
        let h: Vec<&Vec<String>> = scoped
            .iter()
            .filter(|t| t.first().map(String::as_str) == Some("h"))
            .collect();
        assert_eq!(h, vec![&vec!["h".to_string(), channel.to_string()]]);

        // Without a channel there must be no `h` at all. An empty or
        // placeholder `h` would be accepted by the relay and then match no
        // subscription, which presents as the relay silently dropping it.
        let global = tags_of(build_label(&alice(), "ns", "v", None, "").unwrap());
        assert!(
            !global
                .iter()
                .any(|t| t.first().map(String::as_str) == Some("h")),
            "a community-global label must carry no `h` tag"
        );
    }

    #[test]
    fn label_rejects_bad_input_before_signing() {
        assert!(
            build_label(&alice(), "", "v", None, "").is_err(),
            "empty namespace"
        );
        assert!(
            build_label(&alice(), "ns", "", None, "").is_err(),
            "empty value"
        );
        assert!(
            build_label(&alice(), "  ", "v", None, "").is_err(),
            "blank namespace"
        );
        assert!(
            build_label(&alice(), "ns", "  ", None, "").is_err(),
            "blank value"
        );
        assert!(
            build_label(&LabelTarget::Pubkey("abc".into()), "ns", "v", None, "").is_err(),
            "short pubkey"
        );
        assert!(
            build_label(&LabelTarget::Pubkey("z".repeat(64)), "ns", "v", None, "").is_err(),
            "non-hex pubkey"
        );
    }

    fn signed(tags: Vec<Vec<&str>>) -> Event {
        let mut b = EventBuilder::new(Kind::Custom(KIND_LABEL as u16), "");
        for t in tags {
            b = b.tag(nostr::Tag::parse(t).expect("tag"));
        }
        b.sign_with_keys(&Keys::generate()).expect("sign")
    }

    /// The namespace comes from the mark on the `l` tag, not from whichever `L`
    /// happens to be first. With several namespaces present those differ, and
    /// picking the wrong one misattributes the claim to another vocabulary.
    #[test]
    fn flattening_prefers_the_mark_on_the_l_tag() {
        let ev = signed(vec![
            vec!["L", "com.example.other"],
            vec!["L", "org.n2n.receipt"],
            vec!["l", "completed", "org.n2n.receipt"],
            vec!["p", ALICE_HEX],
        ]);
        let out = labels_from_events(&[ev]);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].value, "completed");
        assert_eq!(
            out[0].namespace, "org.n2n.receipt",
            "must use the l-tag mark, not the first L tag"
        );
    }

    /// Falls back to `L` only when the mark is absent — NIP-32 allows a bare `l`.
    #[test]
    fn flattening_falls_back_to_the_l_uppercase_tag() {
        let ev = signed(vec![
            vec!["L", "org.n2n.receipt"],
            vec!["l", "completed"],
            vec!["p", ALICE_HEX],
        ]);
        let out = labels_from_events(&[ev]);
        assert_eq!(out[0].namespace, "org.n2n.receipt");
    }

    /// A kind:1985 with no usable `l` is malformed. Skipping beats rendering a
    /// blank row, which would imply a claim was made when none was.
    #[test]
    fn flattening_drops_labels_with_no_value() {
        let no_l = signed(vec![vec!["L", "ns"], vec!["p", ALICE_HEX]]);
        let empty = signed(vec![vec!["l", ""], vec!["p", ALICE_HEX]]);
        assert!(labels_from_events(&[no_l, empty]).is_empty());
    }
}
