//! Zobel: the faces a chat without a picture shows in the list of chats.
//!
//! Sable shows the people of a room in place of a missing picture only where the room is a
//! direct chat of several. A chat bridged from another network is no direct chat to Matrix, and
//! most of them have no picture of their own, so their rows all showed the same room symbol.
//! This gives every such chat its people: one face for a chat with one other person, up to
//! three for a group. `room_info` in `room.rs` asks for them, and the list draws them as it
//! draws Sable's own (`group_members`).

use matrix_sdk::RoomMemberships;
use matrix_sdk::deserialized_responses::RawAnySyncOrStrippedState;
use matrix_sdk::room::Room;
use matrix_sdk::ruma::events::StateEventType;
use matrix_sdk::ruma::{OwnedUserId, UserId};

use crate::api::rooms::RoomKind;
use crate::protocol::GroupMemberView;

const FACES: usize = 3;

/// A room with more people than this shows no faces. Its members would be read from the store
/// each time the room changes, and a large room changes often.
const MOST_PEOPLE: u64 = 100;

/// The state events a bridge describes itself with, the current name first.
const BRIDGE_EVENT_TYPES: [&str; 2] = ["m.bridge", "uk.half-shot.bridge"];

/// The people to show for a room that is no direct chat and has no picture. Like Sable's
/// `group_members` this only reads what the sync has brought: nothing is fetched.
pub(super) async fn room_faces(
    room: &Room,
    kind: Option<RoomKind>,
    latest: Option<&UserId>,
) -> Vec<GroupMemberView> {
    // Spaces, voice rooms and the other kinds keep the symbol that tells them apart.
    if kind != Some(RoomKind::Text) {
        return Vec::new();
    }
    let service = room.service_members().unwrap_or_default();
    let others = |user_id: &UserId| user_id != room.own_user_id() && !service.contains(user_id);
    let mut people: Vec<_> = room
        .heroes()
        .await
        .into_iter()
        .filter(|hero| others(&hero.user_id))
        .map(|hero| GroupMemberView {
            user_id: hero.user_id,
            name: hero.display_name,
            avatar_url: hero.avatar_url.map(|url| url.to_string()),
        })
        .collect();
    // A server leaves the heroes out of a room that has a name, as bridged chats do.
    if people.len() < 2 && room.joined_members_count() <= MOST_PEOPLE {
        let stored: Vec<_> = room
            .members_no_sync(RoomMemberships::JOIN)
            .await
            .unwrap_or_default()
            .into_iter()
            .filter(|member| others(member.user_id()))
            .map(|member| GroupMemberView {
                user_id: member.user_id().to_owned(),
                name: member.display_name().map(ToOwned::to_owned),
                avatar_url: member.avatar_url().map(ToString::to_string),
            })
            .collect();
        if stored.len() > people.len() {
            people = stored;
        }
    }
    let bots = if people.len() > 1 {
        bridge_bots(room).await
    } else {
        Vec::new()
    };
    pick_faces(people, &bots, latest)
}

/// The accounts the room's bridges speak through, from the bridge state events in the store.
pub(super) async fn bridge_bots(room: &Room) -> Vec<OwnedUserId> {
    let mut bots = Vec::new();
    for event_type in BRIDGE_EVENT_TYPES {
        let Ok(events) = room
            .get_state_events(StateEventType::from(event_type))
            .await
        else {
            continue;
        };
        bots.extend(events.iter().filter_map(|event| {
            let json = match event {
                RawAnySyncOrStrippedState::Sync(raw) => raw.json(),
                RawAnySyncOrStrippedState::Stripped(raw) => raw.json(),
            };
            bridge_bot(json.get())
        }));
    }
    bots
}

/// `content.bridgebot` of a bridge state event.
fn bridge_bot(event: &str) -> Option<OwnedUserId> {
    let event: serde_json::Value = serde_json::from_str(event).ok()?;
    let bot = event.get("content")?.get("bridgebot")?.as_str()?;
    OwnedUserId::try_from(bot).ok()
}

/// Up to three people in a lasting order, whoever spoke last first. A bridge's bot is left out
/// while anyone else is there: in its own chat with you it is the face to show.
fn pick_faces(
    mut people: Vec<GroupMemberView>,
    bots: &[OwnedUserId],
    latest: Option<&UserId>,
) -> Vec<GroupMemberView> {
    let is_bot = |person: &GroupMemberView| bots.contains(&person.user_id);
    if !people.iter().all(is_bot) {
        people.retain(|person| !is_bot(person));
    }
    people.sort_by(|a, b| a.user_id.cmp(&b.user_id));
    if let Some(position) = people
        .iter()
        .position(|person| Some(&*person.user_id) == latest)
    {
        let latest = people.remove(position);
        people.insert(0, latest);
    }
    people.truncate(FACES);
    people
}

#[cfg(test)]
mod tests {
    use super::*;

    fn id(name: &str) -> OwnedUserId {
        OwnedUserId::try_from(format!("@{name}:example.org")).unwrap()
    }

    fn person(name: &str) -> GroupMemberView {
        GroupMemberView {
            user_id: id(name),
            name: Some(name.to_owned()),
            avatar_url: None,
        }
    }

    fn names(people: Vec<GroupMemberView>) -> Vec<String> {
        people
            .into_iter()
            .filter_map(|person| person.name)
            .collect()
    }

    #[test]
    fn one_other_person_is_the_face_of_the_chat() {
        let faces = pick_faces(vec![person("paul")], &[], None);
        assert_eq!(names(faces), ["paul"]);
    }

    #[test]
    fn a_group_shows_three_people_in_a_lasting_order_with_the_latest_sender_first() {
        let people = ["dave", "carol", "bob", "alice"].map(person).to_vec();
        let latest = id("carol");
        let faces = pick_faces(people, &[], Some(&latest));
        assert_eq!(names(faces), ["carol", "alice", "bob"]);
    }

    #[test]
    fn the_bot_of_a_bridge_is_left_out_next_to_people() {
        let people = ["paul", "signalbot"].map(person).to_vec();
        let latest = id("signalbot");
        let faces = pick_faces(people, &[id("signalbot")], Some(&latest));
        assert_eq!(names(faces), ["paul"]);
    }

    #[test]
    fn the_bot_is_the_face_of_its_own_chat() {
        let faces = pick_faces(vec![person("signalbot")], &[id("signalbot")], None);
        assert_eq!(names(faces), ["signalbot"]);
    }

    #[test]
    fn the_bot_is_read_from_a_bridge_state_event() {
        let event = r#"{"type":"m.bridge","state_key":"signal","content":{"bridgebot":"@signalbot:example.org","protocol":{"id":"signal"}}}"#;
        assert_eq!(bridge_bot(event), Some(id("signalbot")));
        assert_eq!(bridge_bot(r#"{"type":"m.bridge","content":{}}"#), None);
        assert_eq!(bridge_bot(r#"{"content":{"bridgebot":"nobody"}}"#), None);
    }
}
