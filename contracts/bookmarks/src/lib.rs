//! Per-user Better Atlas bookmarks. The parameters are the owner's 32-byte
//! Ed25519 public key; the state is one owner-signed envelope. Merging keeps
//! the valid envelope with the highest version (ties broken by state bytes),
//! so updates are commutative, associative and idempotent.

use ed25519_dalek::{Signature, VerifyingKey};
use freenet_stdlib::prelude::*;
use serde::{Deserialize, Serialize};

const MAX_ITEMS: usize = 5000;
const MAX_ID_BYTES: usize = 256;
const SUMMARY_TAG: &[u8] = b"better-atlas-bookmarks-v1";

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct SavedItem {
    pub id: String,
    pub saved_at: u64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct Payload {
    pub version: u64,
    pub owner: String,
    pub items: Vec<SavedItem>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
struct StateFile {
    pub version: u64,
    pub owner: String,
    pub items: Vec<SavedItem>,
    pub signature: String,
}

fn parse_owner(parameters: &[u8]) -> Result<[u8; 32], ContractError> {
    parameters
        .try_into()
        .map_err(|_| ContractError::InvalidState)
}

/// Parse and fully verify a canonical signed state. Any non-canonical encoding,
/// malformed item list, wrong owner or bad signature is rejected.
fn verify_state(parameters: &[u8], bytes: &[u8]) -> Result<StateFile, ContractError> {
    let owner_bytes = parse_owner(parameters)?;
    let state: StateFile =
        serde_json::from_slice(bytes).map_err(|_| ContractError::InvalidState)?;
    if serde_json::to_vec(&state).map_err(|_| ContractError::InvalidState)? != bytes {
        return Err(ContractError::InvalidState);
    }
    if state.version == 0 || state.owner != hex::encode(owner_bytes) {
        return Err(ContractError::InvalidState);
    }
    if state.items.len() > MAX_ITEMS {
        return Err(ContractError::InvalidState);
    }
    for (i, item) in state.items.iter().enumerate() {
        if item.id.is_empty() || item.id.len() > MAX_ID_BYTES {
            return Err(ContractError::InvalidState);
        }
        if i > 0 && state.items[i - 1].id >= item.id {
            return Err(ContractError::InvalidState);
        }
    }
    let sig_raw = hex::decode(&state.signature).map_err(|_| ContractError::InvalidState)?;
    let sig_bytes: [u8; 64] = sig_raw
        .try_into()
        .map_err(|_| ContractError::InvalidState)?;
    if hex::encode(sig_bytes) != state.signature {
        return Err(ContractError::InvalidState);
    }
    let payload = serde_json::to_vec(&Payload {
        version: state.version,
        owner: state.owner.clone(),
        items: state.items.clone(),
    })
    .map_err(|_| ContractError::InvalidState)?;
    let verifying = VerifyingKey::from_bytes(&owner_bytes).map_err(|_| ContractError::InvalidState)?;
    verifying
        .verify_strict(&payload, &Signature::from_bytes(&sig_bytes))
        .map_err(|_| ContractError::InvalidState)?;
    Ok(state)
}

fn summary_of(bytes: &[u8]) -> Result<Vec<u8>, ContractError> {
    let parsed: StateFile =
        serde_json::from_slice(bytes).map_err(|_| ContractError::InvalidState)?;
    let sig = hex::decode(&parsed.signature).map_err(|_| ContractError::InvalidState)?;
    let mut summary = Vec::with_capacity(SUMMARY_TAG.len() + 8 + 16);
    summary.extend_from_slice(SUMMARY_TAG);
    summary.extend_from_slice(&parsed.version.to_be_bytes());
    summary.extend_from_slice(&sig[..16.min(sig.len())]);
    Ok(summary)
}

struct Best {
    raw: Vec<u8>,
    version: u64,
}

impl Best {
    fn consider(&mut self, parameters: &[u8], candidate: &[u8]) {
        let Ok(state) = verify_state(parameters, candidate) else {
            return;
        };
        let better = state.version > self.version
            || (state.version == self.version && candidate > self.raw.as_slice());
        if better {
            self.version = state.version;
            self.raw = candidate.to_vec();
        }
    }
}

struct Bookmarks;

#[contract(update_validates)]
impl ContractInterface for Bookmarks {
    fn validate_state(
        parameters: Parameters<'static>,
        state: State<'static>,
        _related: RelatedContracts<'static>,
    ) -> Result<ValidateResult, ContractError> {
        Ok(match verify_state(parameters.as_ref(), state.as_ref()) {
            Ok(_) => ValidateResult::Valid,
            Err(_) => ValidateResult::Invalid,
        })
    }

    fn update_state(
        parameters: Parameters<'static>,
        state: State<'static>,
        data: Vec<UpdateData<'static>>,
    ) -> Result<UpdateModification<'static>, ContractError> {
        let current = verify_state(parameters.as_ref(), state.as_ref())
            .map_err(|_| ContractError::InvalidState)?;
        let mut best = Best {
            raw: state.as_ref().to_vec(),
            version: current.version,
        };
        for update in data {
            match update {
                UpdateData::State(s) => best.consider(parameters.as_ref(), s.as_ref()),
                UpdateData::Delta(s) => best.consider(parameters.as_ref(), s.as_ref()),
                UpdateData::StateAndDelta { state, delta } => {
                    best.consider(parameters.as_ref(), state.as_ref());
                    best.consider(parameters.as_ref(), delta.as_ref());
                }
                _ => {}
            }
        }
        Ok(UpdateModification::valid(best.raw.into()))
    }

    fn summarize_state(
        _parameters: Parameters<'static>,
        state: State<'static>,
    ) -> Result<StateSummary<'static>, ContractError> {
        Ok(summary_of(state.as_ref())?.into())
    }

    fn get_state_delta(
        _parameters: Parameters<'static>,
        state: State<'static>,
        summary: StateSummary<'static>,
    ) -> Result<StateDelta<'static>, ContractError> {
        if summary.as_ref() == summary_of(state.as_ref())?.as_slice() {
            return Ok(Vec::new().into());
        }
        Ok(StateDelta::from(state.as_ref().to_vec()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    const SEED: [u8; 32] = [7u8; 32];

    fn owner() -> ([u8; 32], SigningKey) {
        let key = SigningKey::from_bytes(&SEED);
        (key.verifying_key().to_bytes(), key)
    }

    fn signed(version: u64, mut items: Vec<SavedItem>) -> Vec<u8> {
        let (pk, key) = owner();
        items.sort_by(|a, b| a.id.cmp(&b.id));
        let payload = serde_json::to_vec(&Payload {
            version,
            owner: hex::encode(pk),
            items: items.clone(),
        })
        .unwrap();
        let sig = key.sign(&payload);
        serde_json::to_vec(&StateFile {
            version,
            owner: hex::encode(pk),
            items,
            signature: hex::encode(sig.to_bytes()),
        })
        .unwrap()
    }

    fn params() -> Parameters<'static> {
        owner().0.to_vec().into()
    }

    fn item(id: &str, saved_at: u64) -> SavedItem {
        SavedItem {
            id: id.into(),
            saved_at,
        }
    }

    #[test]
    fn validates_signed_state_and_rejects_tampering() {
        let state = signed(1, vec![item("b", 2), item("a", 1)]);
        assert_eq!(
            Bookmarks::validate_state(params(), state.clone().into(), RelatedContracts::new())
                .unwrap(),
            ValidateResult::Valid
        );
        let mut tampered = state.clone();
        tampered[10] = if tampered[10] == b'1' { b'2' } else { b'1' };
        assert_eq!(
            Bookmarks::validate_state(params(), tampered.into(), RelatedContracts::new())
                .unwrap(),
            ValidateResult::Invalid
        );
        let other = SigningKey::from_bytes(&[8u8; 32]).verifying_key().to_bytes();
        assert_eq!(
            Bookmarks::validate_state(other.to_vec().into(), state.into(), RelatedContracts::new())
                .unwrap(),
            ValidateResult::Invalid
        );
    }

    #[test]
    fn rejects_unsorted_and_duplicate_items() {
        let (pk, key) = owner();
        let items = vec![item("b", 1), item("a", 1)];
        let payload = serde_json::to_vec(&Payload {
            version: 1,
            owner: hex::encode(pk),
            items: items.clone(),
        })
        .unwrap();
        let sig = key.sign(&payload).to_bytes();
        let state = serde_json::to_vec(&StateFile {
            version: 1,
            owner: hex::encode(pk),
            items,
            signature: hex::encode(sig),
        })
        .unwrap();
        assert_eq!(
            Bookmarks::validate_state(params(), state.into(), RelatedContracts::new()).unwrap(),
            ValidateResult::Invalid
        );
        let dup = vec![item("a", 1), item("a", 2)];
        let payload = serde_json::to_vec(&Payload {
            version: 1,
            owner: hex::encode(pk),
            items: dup.clone(),
        })
        .unwrap();
        let sig = key.sign(&payload).to_bytes();
        let state = serde_json::to_vec(&StateFile {
            version: 1,
            owner: hex::encode(pk),
            items: dup,
            signature: hex::encode(sig),
        })
        .unwrap();
        assert_eq!(
            Bookmarks::validate_state(params(), state.into(), RelatedContracts::new()).unwrap(),
            ValidateResult::Invalid
        );
    }

    #[test]
    fn merge_is_commutative_associative_and_idempotent() {
        let s1 = signed(1, vec![item("a", 1)]);
        let s2 = signed(2, vec![item("a", 1), item("b", 2)]);
        let s3 = signed(3, vec![item("c", 3)]);
        let apply = |base: &[u8], deltas: &[&[u8]]| {
            let data = deltas
                .iter()
                .map(|d| UpdateData::State(State::from(d.to_vec())))
                .collect();
            Bookmarks::update_state(params(), State::from(base.to_vec()), data)
                .unwrap()
                .unwrap_valid()
                .as_ref()
                .to_vec()
        };
        let order_a = apply(&s1, &[&s2, &s3]);
        let order_b = apply(&s1, &[&s3, &s2, &s3]);
        assert_eq!(order_a, s3);
        assert_eq!(order_a, order_b);
        assert_eq!(apply(&s3, &[&s1, &s2]), s3);
        let mut bad = s3.clone();
        bad[5] = b'0';
        assert_eq!(apply(&s2, &[&bad]), s2);
    }

    #[test]
    fn delta_is_empty_when_up_to_date() {
        let s1 = signed(1, vec![item("a", 1)]);
        let s2 = signed(2, vec![item("b", 2)]);
        let summary = Bookmarks::summarize_state(params(), State::from(s1.clone())).unwrap();
        let same = Bookmarks::get_state_delta(
            params(),
            State::from(s1.clone()),
            summary.clone(),
        )
        .unwrap();
        assert!(same.as_ref().is_empty());
        let newer = Bookmarks::get_state_delta(params(), State::from(s2.clone()), summary).unwrap();
        assert_eq!(newer.as_ref(), s2.as_slice());
    }
}
