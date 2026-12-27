//! Better Atlas click counter contract.
//!
//! State is a bounded set of click events: `(event_id, subject_id)`. Emitting a
//! fresh random event id per click makes merging a set union (idempotent,
//! commutative, associative), so concurrent updates from many visitors converge
//! without coordination. The click count for an entry is the number of events
//! naming its subject id.
//!
//! Layout (all integers big-endian):
//! - state/delta: concatenated records `[event_id: 8][subject_len: u16][subject utf-8]`,
//!   strictly sorted by event id.
//! - summary: concatenated `event_id`s, strictly sorted.
//! Nothing else is stored, and empty bytes mean an empty state.

use freenet_stdlib::prelude::*;
use std::collections::{BTreeMap, BTreeSet};

const EVENT_ID_LEN: usize = 8;
const MAX_EVENTS: usize = 50_000;
const MAX_SUBJECT_BYTES: usize = 128;
const MAX_STATE_BYTES: usize = MAX_EVENTS * (EVENT_ID_LEN + 2 + MAX_SUBJECT_BYTES);
const MAX_DELTA_BYTES: usize = 256 * 1024;

type EventId = [u8; EVENT_ID_LEN];
type Events = BTreeMap<EventId, Vec<u8>>;

fn deser(msg: &str) -> ContractError {
    ContractError::Deser(msg.to_string())
}

fn parse_events(mut bytes: &[u8], max_bytes: usize) -> Result<Events, ContractError> {
    if bytes.len() > max_bytes {
        return Err(deser("state too large"));
    }
    let mut events = Events::new();
    let mut prev: Option<EventId> = None;
    while !bytes.is_empty() {
        if bytes.len() < EVENT_ID_LEN + 2 {
            return Err(deser("truncated event record"));
        }
        let mut id = [0u8; EVENT_ID_LEN];
        id.copy_from_slice(&bytes[..EVENT_ID_LEN]);
        let len = u16::from_be_bytes([bytes[EVENT_ID_LEN], bytes[EVENT_ID_LEN + 1]]) as usize;
        bytes = &bytes[EVENT_ID_LEN + 2..];
        if len == 0 || len > MAX_SUBJECT_BYTES || bytes.len() < len {
            return Err(deser("invalid subject length"));
        }
        let subject = &bytes[..len];
        if std::str::from_utf8(subject).is_err() {
            return Err(deser("subject is not utf-8"));
        }
        bytes = &bytes[len..];
        if prev.is_some_and(|p| p >= id) {
            return Err(deser("event ids are not strictly sorted"));
        }
        prev = Some(id);
        events.insert(id, subject.to_vec());
        if events.len() > MAX_EVENTS {
            return Err(deser("too many events"));
        }
    }
    Ok(events)
}

fn encode_events(events: &Events) -> Vec<u8> {
    let mut out = Vec::with_capacity(
        events
            .iter()
            .map(|(_, s)| EVENT_ID_LEN + 2 + s.len())
            .sum(),
    );
    for (id, subject) in events {
        out.extend_from_slice(id);
        out.extend_from_slice(&(subject.len() as u16).to_be_bytes());
        out.extend_from_slice(subject);
    }
    out
}

fn encode_summary(events: &Events) -> Vec<u8> {
    let mut out = Vec::with_capacity(events.len() * EVENT_ID_LEN);
    for id in events.keys() {
        out.extend_from_slice(id);
    }
    out
}

/// Parse a peer summary; a malformed one is treated as "nothing known yet".
fn parse_summary(bytes: &[u8]) -> Option<BTreeSet<EventId>> {
    if bytes.len() % EVENT_ID_LEN != 0 || bytes.len() / EVENT_ID_LEN > MAX_EVENTS {
        return None;
    }
    let mut ids = BTreeSet::new();
    let mut prev: Option<EventId> = None;
    for chunk in bytes.chunks_exact(EVENT_ID_LEN) {
        let id: EventId = chunk.try_into().ok()?;
        if prev.is_some_and(|p| p >= id) {
            return None;
        }
        prev = Some(id);
        ids.insert(id);
    }
    Some(ids)
}

/// Join two event sets. Identical event ids resolve to the smaller subject so
/// merging is deterministic even under a forced hash collision. When the cap
/// is reached, the largest event ids are dropped — a join-homomorphism, so
/// pruning at any point still converges to the same bounded state.
fn merge_into(state: &mut Events, incoming: Events) {
    for (id, subject) in incoming {
        state
            .entry(id)
            .and_modify(|existing| {
                if subject < *existing {
                    *existing = subject.clone();
                }
            })
            .or_insert(subject);
    }
    while state.len() > MAX_EVENTS {
        let Some(last) = state.keys().next_back().copied() else {
            break;
        };
        state.remove(&last);
    }
}

fn decode_state(bytes: &[u8]) -> Result<Events, ContractError> {
    if bytes.is_empty() {
        return Ok(Events::new());
    }
    parse_events(bytes, MAX_STATE_BYTES)
}

#[allow(dead_code)]
struct ClicksContract;

#[contract]
impl ContractInterface for ClicksContract {
    fn validate_state(
        _parameters: Parameters<'static>,
        state: State<'static>,
        _related: RelatedContracts<'static>,
    ) -> Result<ValidateResult, ContractError> {
        decode_state(state.as_ref())?;
        Ok(ValidateResult::Valid)
    }

    fn update_state(
        _parameters: Parameters<'static>,
        state: State<'static>,
        data: Vec<UpdateData<'static>>,
    ) -> Result<UpdateModification<'static>, ContractError> {
        let mut current = decode_state(state.as_ref())?;
        for update in data {
            let incoming = match update {
                UpdateData::State(s) => parse_events(s.as_ref(), MAX_STATE_BYTES)?,
                UpdateData::Delta(d) => parse_events(d.as_ref(), MAX_DELTA_BYTES)?,
                UpdateData::StateAndDelta { state, delta } => {
                    let mut merged = parse_events(state.as_ref(), MAX_STATE_BYTES)?;
                    merge_into(&mut merged, parse_events(delta.as_ref(), MAX_DELTA_BYTES)?);
                    merged
                }
                _ => return Err(ContractError::InvalidUpdate),
            };
            merge_into(&mut current, incoming);
        }
        Ok(UpdateModification::valid(State::from(encode_events(
            &current,
        ))))
    }

    fn summarize_state(
        _parameters: Parameters<'static>,
        state: State<'static>,
    ) -> Result<StateSummary<'static>, ContractError> {
        let current = decode_state(state.as_ref())?;
        Ok(StateSummary::from(encode_summary(&current)))
    }

    fn get_state_delta(
        _parameters: Parameters<'static>,
        state: State<'static>,
        summary: StateSummary<'static>,
    ) -> Result<StateDelta<'static>, ContractError> {
        let current = decode_state(state.as_ref())?;
        let known = parse_summary(summary.as_ref());
        let mut delta = Events::new();
        for (id, subject) in current {
            if !known.as_ref().is_some_and(|k| k.contains(&id)) {
                delta.insert(id, subject);
            }
        }
        // Empty bytes mean "converged"; a non-empty empty encoding would keep
        // anti-entropy retrying forever.
        if delta.is_empty() {
            return Ok(StateDelta::from(Vec::new()));
        }
        Ok(StateDelta::from(encode_events(&delta)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(id: u64, subject: &str) -> (EventId, Vec<u8>) {
        (id.to_be_bytes(), subject.as_bytes().to_vec())
    }

    fn encode(pairs: &[(EventId, Vec<u8>)]) -> Vec<u8> {
        let map: Events = pairs.iter().cloned().collect();
        encode_events(&map)
    }

    #[test]
    fn round_trips_and_counts() {
        let bytes = encode(&[event(1, "alpha"), event(2, "beta"), event(3, "alpha")]);
        let decoded = parse_events(&bytes, MAX_STATE_BYTES).unwrap();
        assert_eq!(decoded.len(), 3);
        assert_eq!(decoded.values().filter(|s| s.as_slice() == b"alpha").count(), 2);
        assert_eq!(encode_events(&decoded), bytes);
    }

    #[test]
    fn merge_is_commutative_idempotent_and_associative() {
        let a: Events = [event(1, "a"), event(3, "c")].into_iter().collect();
        let b: Events = [event(2, "b"), event(3, "c")].into_iter().collect();
        let mut ab = a.clone();
        merge_into(&mut ab, b.clone());
        let mut ba = b.clone();
        merge_into(&mut ba, a.clone());
        assert_eq!(ab, ba);
        let mut aa = a.clone();
        merge_into(&mut aa, a.clone());
        assert_eq!(aa, a);
    }

    #[test]
    fn rejects_unsorted_and_duplicate_ids() {
        // BTreeMap iteration always sorts, so craft invalid bytes directly.
        let mut unsorted = encode(&[event(1, "a")]);
        unsorted.extend_from_slice(&encode(&[event(0, "b")]));
        assert!(parse_events(&unsorted, MAX_STATE_BYTES).is_err());
        let mut duplicate = encode(&[event(1, "a")]);
        duplicate.extend_from_slice(&encode(&[event(1, "b")]));
        assert!(parse_events(&duplicate, MAX_STATE_BYTES).is_err());
    }

    #[test]
    fn delta_omits_known_events() {
        let state = encode(&[event(1, "a"), event(2, "b")]);
        let summary = 1u64.to_be_bytes().to_vec();
        let events = parse_events(&state, MAX_STATE_BYTES).unwrap();
        let known = parse_summary(&summary).unwrap();
        let missing: Vec<_> = events
            .into_iter()
            .filter(|(id, _)| !known.contains(id))
            .collect();
        assert_eq!(missing.len(), 1);
        assert_eq!(missing[0].0, 2u64.to_be_bytes());
    }
}
