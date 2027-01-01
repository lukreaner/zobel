//! Zobel: whether someone has read your last message, for the list of chats.
//!
//! Sable shows who has read a message only inside an open chat, where its timeline puts the
//! receipts on each message. The sync brings the receipts of every chat in the list, though, and
//! the SDK keeps them in the store. This reads them for the one message a row shows, when that
//! message is yours. `room_info` in `room.rs` asks for it, `room_list_item` hands the answer to
//! the row's `latest_event` as `zobel_read`, and `watch_receipts` has the row redrawn when a
//! receipt comes in: the SDK only tells the list about your own receipts.

use matrix_sdk::Client;
use matrix_sdk::event_handler::EventHandlerHandle;
use matrix_sdk::latest_events::LatestEventValue;
use matrix_sdk::room::Room;
use matrix_sdk::ruma::events::receipt::{ReceiptThread, ReceiptType, SyncReceiptEvent};
use matrix_sdk::ruma::{EventId, OwnedEventId, OwnedRoomId, OwnedUserId, UserId};
use tokio::sync::mpsc;

use crate::protocol::LatestEventView;

/// How many events after yours are searched for a receipt. Someone who reads your message and
/// reacts to it puts their receipt on the reaction, which the list does not show.
const LATER_EVENTS: usize = 50;

/// Your message that the row of `room` shows, when someone else has read it. Only the store and
/// the room's cached events are read: nothing is fetched.
pub(crate) async fn read_latest(room: &Room) -> Option<OwnedEventId> {
    let event_id = own_latest(room)?;
    let events = events_since(room, &event_id).await;
    let events: Vec<&EventId> = events.iter().map(|id| &**id).collect();
    let mut readers = Vec::new();
    for thread in [ReceiptThread::Unthreaded, ReceiptThread::Main] {
        if let Ok(receipts) = room
            .load_event_receipts_batch(ReceiptType::Read, &thread, &events)
            .await
        {
            readers.extend(receipts.into_values().flatten().map(|(user, _)| user));
        }
    }
    if readers.is_empty() {
        return None;
    }
    let mut ignored = room
        .service_members()
        .unwrap_or_default()
        .into_iter()
        .collect::<Vec<_>>();
    // Some bridges have their bot read a message once it has reached the other network.
    ignored.extend(super::zobel_faces::bridge_bots(room).await);
    let read = readers
        .iter()
        .any(|user| counts(user, room.own_user_id(), &ignored));
    read.then_some(event_id)
}

/// The id of the room's latest event when this account sent it and the server has it.
fn own_latest(room: &Room) -> Option<OwnedEventId> {
    let LatestEventValue::Remote(event) = room.latest_event() else {
        return None;
    };
    if event.sender()? != room.own_user_id() {
        return None;
    }
    event.event_id().map(ToOwned::to_owned)
}

/// `own` and the events after it among the room's cached events, or only `own` when it is not
/// among the newest of them.
async fn events_since(room: &Room, own: &EventId) -> Vec<OwnedEventId> {
    let only_own = || vec![own.to_owned()];
    let client = room.client();
    let Some(event_cache) = client.event_cache() else {
        return only_own();
    };
    let Ok((cache, _handles)) = event_cache.room(room.room_id()).await else {
        return only_own();
    };
    let mut events = Vec::new();
    let found = cache
        .rfind_map_event_in_memory_by(|event| {
            let id = event.event_id()?;
            let reached = id == own;
            events.push(id.to_owned());
            (reached || events.len() > LATER_EVENTS).then_some(reached)
        })
        .await;
    if matches!(found, Ok(Some(true))) {
        events
    } else {
        only_own()
    }
}

/// Whether a receipt of `user` tells you that someone has read your message.
fn counts(user: &UserId, own: &UserId, ignored: &[OwnedUserId]) -> bool {
    user != own && !ignored.iter().any(|ignored| ignored == user)
}

/// Marks the row's latest event as read when it is the message `read` names.
pub(crate) fn apply(event: &mut LatestEventView, read: Option<&EventId>) {
    event.zobel_read = event.own && read.is_some() && event.event_id.as_deref() == read;
}

/// Sends the id of a room whose latest event is yours when someone else's read receipt comes
/// in, so the list reads the room again. The handler removes itself with the first receipt after
/// `rooms` has closed.
pub(crate) fn watch_receipts(client: &Client, rooms: mpsc::UnboundedSender<OwnedRoomId>) {
    client.add_event_handler(
        move |event: SyncReceiptEvent, room: Room, client: Client, handle: EventHandlerHandle| {
            let rooms = rooms.clone();
            async move {
                if rooms.is_closed() {
                    client.remove_event_handler(handle);
                    return;
                }
                if someone_else_read(&event, room.own_user_id()) && own_latest(&room).is_some() {
                    let _ = rooms.send(room.room_id().to_owned());
                }
            }
        },
    );
}

fn someone_else_read(event: &SyncReceiptEvent, own: &UserId) -> bool {
    event.content.0.values().any(|receipts| {
        receipts
            .get(&ReceiptType::Read)
            .is_some_and(|users| users.keys().any(|user| user != own))
    })
}

#[cfg(test)]
mod tests {
    use matrix_sdk::ruma::{event_id, owned_event_id, owned_user_id, user_id};

    use super::*;
    use crate::protocol::LatestEventKind;

    fn latest(own: bool, event_id: Option<OwnedEventId>) -> LatestEventView {
        LatestEventView {
            sender: None,
            own,
            sender_label: None,
            kind: LatestEventKind::Text,
            body: String::new(),
            emotes: Vec::new(),
            timestamp: None,
            sending: false,
            event_id,
            zobel_read: false,
        }
    }

    fn receipt_from(user: &str) -> SyncReceiptEvent {
        serde_json::from_value(serde_json::json!({
            "type": "m.receipt",
            "content": { "$message:example.org": { "m.read": { user: { "ts": 1 } } } },
        }))
        .unwrap()
    }

    #[test]
    fn your_message_is_read_when_its_event_was_read() {
        let mut event = latest(true, Some(owned_event_id!("$mine:example.org")));
        apply(&mut event, Some(event_id!("$mine:example.org")));
        assert!(event.zobel_read);
    }

    #[test]
    fn a_receipt_for_an_earlier_message_of_yours_does_not_count() {
        let mut event = latest(true, Some(owned_event_id!("$newer:example.org")));
        apply(&mut event, Some(event_id!("$older:example.org")));
        assert!(!event.zobel_read);
    }

    #[test]
    fn someone_elses_message_is_never_marked() {
        let mut event = latest(false, Some(owned_event_id!("$theirs:example.org")));
        apply(&mut event, Some(event_id!("$theirs:example.org")));
        assert!(!event.zobel_read);
    }

    #[test]
    fn your_own_receipts_and_those_of_bridge_bots_do_not_count() {
        let own = user_id!("@me:example.org");
        let ignored = vec![owned_user_id!("@whatsappbot:example.org")];
        assert!(!counts(own, own, &ignored));
        assert!(!counts(user_id!("@whatsappbot:example.org"), own, &ignored));
        assert!(counts(user_id!("@paul:example.org"), own, &ignored));
    }

    #[test]
    fn only_someone_elses_receipt_has_the_row_redrawn() {
        let own = user_id!("@me:example.org");
        assert!(!someone_else_read(&receipt_from("@me:example.org"), own));
        assert!(someone_else_read(&receipt_from("@paul:example.org"), own));
    }
}
