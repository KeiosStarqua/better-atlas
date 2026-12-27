// Stores the user's bookmark signing key in the local Freenet node's delegate
// secret store so the published web app can recover it after a reload (the
// gateway iframe has no persistent browser storage). Only the Better Atlas
// website contract is allowed to talk to this delegate.

use freenet_stdlib::prelude::*;
use serde::{Deserialize, Serialize};

// base58-decoded Better Atlas website contract id
// BEeYvUNfgk9344Pkraep2wFk745FUM9Zx2jibQ3UFgqy
const UI_CONTRACT_ID: [u8; 32] = [
    152, 19, 224, 205, 22, 100, 26, 10, 114, 32, 169, 183, 231, 133, 231, 119, 158, 32, 244, 57,
    67, 171, 13, 68, 229, 249, 247, 173, 17, 47, 3, 116,
];
const SECRET_NAME: &[u8] = b"bookmark_secret";

#[derive(Deserialize)]
struct Request {
    op: String,
    #[serde(default)]
    secret: Option<String>,
}

#[derive(Serialize)]
struct Reply {
    ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    secret: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
}

struct BookmarkKeyDelegate;

#[delegate]
impl DelegateInterface for BookmarkKeyDelegate {
    fn process(
        ctx: &mut DelegateCtx,
        _parameters: Parameters<'static>,
        origin: Option<MessageOrigin>,
        message: InboundDelegateMsg,
    ) -> Result<Vec<OutboundDelegateMsg>, DelegateError> {
        let allowed = match &origin {
            Some(MessageOrigin::WebApp(id)) => id.as_bytes() == UI_CONTRACT_ID,
            _ => cfg!(feature = "allow-local-test") && origin.is_none(),
        };
        if !allowed {
            return Err(DelegateError::Other("refused caller".into()));
        }
        let InboundDelegateMsg::ApplicationMessage(msg) = message else {
            return Err(DelegateError::Other("unsupported message".into()));
        };
        let reply = match serde_json::from_slice::<Request>(&msg.payload) {
            Err(_) => Reply {
                ok: false,
                secret: None,
                error: Some("malformed request".into()),
            },
            Ok(req) => match req.op.as_str() {
                "get" => match ctx.get_secret(SECRET_NAME) {
                    Some(bytes) if bytes.len() == 32 => Reply {
                        ok: true,
                        secret: Some(hex::encode(bytes)),
                        error: None,
                    },
                    _ => Reply {
                        ok: true,
                        secret: None,
                        error: None,
                    },
                },
                "set" => match req
                    .secret
                    .as_deref()
                    .and_then(|s| hex::decode(s).ok())
                    .filter(|b| b.len() == 32)
                {
                    Some(bytes) if ctx.set_secret(SECRET_NAME, &bytes) => Reply {
                        ok: true,
                        secret: None,
                        error: None,
                    },
                    Some(_) => Reply {
                        ok: false,
                        secret: None,
                        error: Some("secret store refused the write".into()),
                    },
                    None => Reply {
                        ok: false,
                        secret: None,
                        error: Some("invalid secret".into()),
                    },
                },
                _ => Reply {
                    ok: false,
                    secret: None,
                    error: Some("unknown op".into()),
                },
            },
        };
        let payload = serde_json::to_vec(&reply).map_err(|_| DelegateError::Other("encode".into()))?;
        Ok(vec![OutboundDelegateMsg::ApplicationMessage(
            ApplicationMessage::new(payload).processed(true),
        )])
    }
}
