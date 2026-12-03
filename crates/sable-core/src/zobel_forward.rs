//! Forwards into a chat bridged from another network, without Matrix's header.
//!
//! A forward carries its own fallback for clients that do not read the forward's metadata:
//! a bold line "Forwarded from @someone:server - view original message" with a link, and the
//! message quoted below it. A bridge passes that fallback on, so on the other network the
//! message arrives as `*Forwarded from @whatsapp_49170…:beeper.com - view original message*`
//! with the text quoted under it. Zobel's "Clean forwards to bridged chats" sends such a forward
//! with the message's own text instead, as if it had been written there. The forward's metadata
//! stays, so Matrix clients in that chat still show it as forwarded.

use crate::view::FORWARDED;

/// The fields of the forwarded message the fallback replaces.
const OWN_FIELDS: [&str; 5] = ["msgtype", "body", "format", "formatted_body", "filename"];

/// `without_forward_header` when `plain`, as `zobel_forward_message` is asked.
pub(crate) fn plain_if(plain: bool, content: &mut serde_json::Value) {
    if plain {
        without_forward_header(content);
    }
}

/// Puts the forwarded message's own text back in place of the fallback of `content`, a forward
/// as `forward_content_for_event` builds it. Content that is no forward stays as it is.
pub(crate) fn without_forward_header(content: &mut serde_json::Value) {
    let Some(content) = content.as_object_mut() else {
        return;
    };
    let Some(original) = content
        .get(FORWARDED)
        .and_then(|forwarded| forwarded.get("content"))
        .and_then(serde_json::Value::as_object)
        .cloned()
    else {
        return;
    };
    for field in OWN_FIELDS {
        match original.get(field) {
            Some(value) => content.insert(field.to_owned(), value.clone()),
            None => content.remove(field),
        };
    }
}

#[cfg(test)]
mod tests {
    use super::without_forward_header;
    use serde_json::json;

    #[test]
    fn a_text_keeps_its_own_words_and_formatting() {
        let mut content = json!({
            "msgtype": "m.text",
            "body": "Forwarded from @a:b - view original message: https://matrix.to/#/!r:b/$e\nhello *you*",
            "format": "org.matrix.custom.html",
            "formatted_body": "<strong>Forwarded from …</strong><br><blockquote>hello <em>you</em></blockquote>",
            "m.mentions": {},
            "org.matrix.msc4553.forwarded": {
                "sender": "@a:b",
                "content": {
                    "msgtype": "m.text",
                    "body": "hello *you*",
                    "format": "org.matrix.custom.html",
                    "formatted_body": "hello <em>you</em>",
                },
            },
        });
        without_forward_header(&mut content);
        assert_eq!(content["body"], "hello *you*");
        assert_eq!(content["formatted_body"], "hello <em>you</em>");
        assert_eq!(content["format"], "org.matrix.custom.html");
        assert_eq!(content["m.mentions"], json!({}));
        assert_eq!(content["org.matrix.msc4553.forwarded"]["sender"], "@a:b");
    }

    #[test]
    fn plain_text_loses_the_html_of_the_header() {
        let mut content = json!({
            "msgtype": "m.text",
            "body": "Forwarded message\nhi",
            "format": "org.matrix.custom.html",
            "formatted_body": "<strong>Forwarded message</strong><br><blockquote>hi</blockquote>",
            "org.matrix.msc4553.forwarded": { "content": { "msgtype": "m.text", "body": "hi" } },
        });
        without_forward_header(&mut content);
        assert_eq!(content["body"], "hi");
        assert!(content.get("format").is_none());
        assert!(content.get("formatted_body").is_none());
    }

    #[test]
    fn an_emote_and_a_file_get_their_own_kind_and_name_back() {
        let mut emote = json!({
            "msgtype": "m.text",
            "body": "Forwarded message\nAnna waves",
            "org.matrix.msc4553.forwarded": { "content": { "msgtype": "m.emote", "body": "waves" } },
        });
        without_forward_header(&mut emote);
        assert_eq!(emote["msgtype"], "m.emote");
        assert_eq!(emote["body"], "waves");

        let mut file = json!({
            "msgtype": "m.image",
            "body": "Forwarded message",
            "filename": "cat.jpg",
            "url": "mxc://b/cat",
            "org.matrix.msc4553.forwarded": {
                "content": { "msgtype": "m.image", "body": "cat.jpg", "url": "mxc://b/cat" },
            },
        });
        without_forward_header(&mut file);
        assert_eq!(file["body"], "cat.jpg");
        assert!(file.get("filename").is_none());
        assert_eq!(file["url"], "mxc://b/cat");
    }

    #[test]
    fn content_without_a_forward_stays() {
        let mut content = json!({ "msgtype": "m.text", "body": "hi" });
        let before = content.clone();
        without_forward_header(&mut content);
        assert_eq!(content, before);
    }
}
