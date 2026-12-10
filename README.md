# Zobel

Zobel is a [Matrix](https://matrix.org) client for the web, desktop and mobile, written in Rust and Svelte.

It is a fork of [Sable](https://git.sable.moe/SableClient/sable-next) and stays close to it: changes made in Sable are merged into Zobel every day. "Zobel" is the German word for sable.

## How Zobel differs from Sable

Zobel is at an early stage. This list is kept up to date with every change that makes Zobel differ from Sable.

**What Zobel does differently**

- **"New in Zobel" and a welcome.** Settings → "New in Zobel", first in the list, shows everything Zobel adds to Sable, grouped, each with links that open the setting it is about and light it up; what came with the newest update is marked "New" and comes first. After the first start a short setup in four steps lets you pick the look, the list menu, the motion, how strongly messages swing and Zobel's options for chats; it shows once on each device and can be opened again from that page. Sable has neither.
- **Voice messages to text.** Settings → AI turns on a "Transcribe" button under voice messages (and other audio without a song title, such as Signal's voice notes, which bridges pass on as plain files). The transcript appears under the message, folds away, and is kept on this device. It can come from Android's own speech recognition (Android 13 or later, offline once the language is installed), from Whisper running on the phone or in the desktop app (Linux, Windows and macOS; not yet Windows on ARM) with a model you download and pick by size (the page shows how much memory is free and what each model needs; it is only loaded while transcribing), or from a provider's API with your own key (OpenAI, Mistral, Google Gemini, Groq or any OpenAI-compatible server), which sends the voice message there. "Transcribe automatically" does it by itself for other people's voice messages, or for all, as soon as they appear. Sable has no AI features.
- **Marking chats as read by hand.** With "Mark chats as read by hand" on (Settings → Privacy), opening a chat no longer sends a read receipt. A "Seen" button below the messages sends it when you choose. Each chat can differ from the setting in its own settings, and these choices sync between your devices when settings sync is on.
- **Messenger look, from the start.** Zobel starts out in its messenger look, with the menu of lists floating at the bottom; Settings → Appearance → Look → "Sable" switches back. The messenger look arranges Zobel like Signal or Beeper: a menu of lists (home, rooms, direct messages, each space) above the chats in place of Sable's bar of spaces, larger chat rows with round pictures, the last message and its time, and messages in bubbles with your own on the right in the accent colour. Messages of one sender stand a little further apart than in Sable's bubble layout. The note that there are new messages further up is a small pill floating over the chat instead of a bar across it. A reply shows what it answers as a quote card above the bubble (Sable's "Reply preview" chooses between that card, a card in one line and Sable's line), pictures, videos, stickers and voice messages stand without a bubble, with a caption in a bubble of its own under it, and a message that mentions you gets a ring around its bubble instead of a tinted row (none in a chat with one other person). In a chat with one other person, their name and picture above each message are left out. The menu of lists can also float at the bottom of the screen together with message search, as in Beeper, or give way to Sable's bar of spaces down the left edge, as in Sable or Discord, while the chats keep the messenger look (Settings → Appearance → List menu). Folders in the menu open and close as in Sable's bar. The menu lists the spaces as Sable's bar of spaces does, in its order and with its folders. Choosing it also switches Sable's own settings to bubbles and message previews. Sable's look stays the default.
- **Faces for chats without a picture.** In the messenger look a chat that has no picture of its own shows the picture of the person you are talking to, two faces for a group, or the first letter of its name. In Sable every room that is not a direct chat shows the same room symbol there, which is what most chats bridged from WhatsApp, Signal or Discord look like.
- **Notifications keep you in your list.** A tap on a notification opens the chat in the list you read in, such as "Home", if the chat is in it. Sable opens a chat with one person under "Direct messages", and that list then stayed on the screen.
- **The arrow to the newest message goes away by itself.** After a tap on a notification, Sable can leave the chat in a state where the arrow to the newest message stays until it is tapped, even at the very end of the chat. In Zobel the chat follows its newest messages again as soon as you have scrolled there.
- **Motion and touch feedback like an app.** Everything on a phone moves with the same springs and belongs to where it came from. Menus open where you touch and grow out of that spot instead of rising as a sheet from the bottom edge. A long press on a message keeps the message lit while the chat dims, and its reactions and menu grow out of it. A chat slides over the list, a thread over its chat and a page of the settings over their list, the page behind staying back, dimmed; all of them follow your finger and carry on at its speed when you let go. A picture opens out of its place in the chat and flies back into it. On Android the message field glides with the keyboard instead of jumping (setting "Move with the keyboard"; the WebView is kept from moving the page for the keyboard a second time), and the back gesture pulls the page on top along while your finger is still moving. A space's banner scrolls away with its list instead of standing above it. Sheets follow a flick, buttons give way under a finger and come back, a sent message rises into place, chats that change places in the list glide there, and nothing stays highlighted after a tap. "Motion and touch feedback like an app" (Settings → Appearance) switches all of it back to Sable's animations.
- **Starts with the list of chats on a phone, the one you left.** Sable reopens the chat you had open last when the app starts. On a phone that hides the list, so Zobel starts with the list there, and only reopens the last chat where it shows next to the list ("Restore last viewed room" in Settings → Sidebar still switches that off). Without a chat to reopen, Sable always starts in Home (or "Rooms"); Zobel starts in the list you had open last, such as direct messages or a space ("Reopen the last list", Settings → Sidebar).
- **The chats tab is lit on every list.** In the phone's bottom bar the chats tab is marked on Home, "Rooms outside spaces", direct messages and spaces alike. In Sable it goes dark on "Rooms outside spaces".
- **No keyboard when opening a chat on a touch screen.** In the split view Sable moves focus into the message field whenever a chat is opened from the list, which on an unfolded foldable opens the keyboard every time. Zobel only does that where the main pointer is a mouse or touchpad; "Jump to the message field when opening a chat" (Settings → Composer) can set it to always or never.
- **Messages swing when you scroll.** Scrolling a chat fast lets each message stay a little behind and spring back, more the further it is from your finger, as in iMessage. "Messages swing when scrolling" (Settings → Appearance) sets it to light, medium or strong, or switches it off.
- **Bridged chats without the bridge's own messages.** With "Hide what bridges write themselves" on (Settings → Timeline), a chat bridged from Signal, WhatsApp or another network no longer shows what the bridge's bot posts: its notices and its changes to the chat's name, topic and picture. The people you talk to are not affected. When the bot writes something new, such as a warning that a message could not be delivered, a small note above the message field opens to show it. Sable can hide membership, profile and topic changes, but not a bridge's bot.
- **No read receipts from bridge bots.** Many bridges have their bot "read" each message once it has reached Signal, WhatsApp or another network, which put the bot's face under nearly every message. "Hide when a bridge's bot has read" (Settings → Timeline, on by default) leaves it out; the people on the other side, who read with accounts of their own, stay. Sable shows the bot.
- **Clean forwards to bridged chats.** A message forwarded to a chat bridged from WhatsApp, Signal, Discord or another network arrives there as the message alone. Sable's forward adds a bold line "Forwarded from @someone:server - view original message" with a link and quotes the message under it, which a bridge passes on as it is. The forward's metadata stays, so Matrix apps still show it as forwarded. "Clean forwards to bridged chats" (Settings → Composer, on by default) switches it.
- **Link previews per chat and per thread.** A chat's settings (General) can switch its link previews off, and a thread has a link button in its header that turns them off (or on, in a chat without them) for that thread alone. Sable only has the setting for all chats at once.
- **Frosted glass.** Settings → Appearance → Look → "Frosted glass" turns the header of a chat on a phone, the message field, menus, sheets and the buttons that float into translucent glass, with the messages scrolling on beneath them. "Everywhere" makes the bubbles translucent too (without a blur of their own, which would make scrolling stutter) and lays a soft gradient in the theme's colours behind chats without a background picture. Sable frosts only the message field, and only over a background picture.
- **Voice messages play on in another chat.** A voice message keeps playing when you open another chat, with a bar like the one of a running call at the foot of the chat list (on a phone also a card at the top of other chats) to pause it, change the speed, stop it or go back to its chat. In Sable each voice message has a player of its own, which stops with its chat on the desktop and on the web. "Keep voice messages playing" (Settings → Media) switches it.
- **Voice messages in colour, or in a bubble.** In the messenger look a voice message sits on a card in the colour of other people's bubbles (yours tinted with your bubble colour) instead of Sable's almost black one, and "Voice messages in a bubble" (Appearance → Look) makes it a bubble in the colours of your messages. The design editor sets the card's colours and the waveform's.
- **Speech bubbles with a tail.** "Speech bubbles with a tail" (Appearance → Look) gives every bubble, or only the last of each person's run, a tail towards them, as in iMessage.
- **Emoji and files with or without a bubble.** In the messenger look, "Bubbles behind emoji", "Bubbles around files" and "Bubbles around a file's text" (Appearance → Look) switch the bubble off behind messages of emoji alone, around files, which then stand on their own as outlined cards, and around the text sent with a file, each on its own. A file's card has the colours of a voice message's.
- **Bot management.** Settings → Bots (and a page the phone's bottom bar can offer) lists the bots of the bridges your account uses and gives each a page with buttons for what its commands do: logging in (its QR code or questions appear there and are answered there), logging out, choosing for each Discord server whether and how much of it is bridged, and every other command of its `help` as a small form. Sable only has the chat with the bot.
- **A bottom bar of your own.** Settings → Sidebar → "Bottom bar" chooses which pages the phone's bottom bar offers and in which order: jump to room, inbox, bookmarks, bots. Sable's bar is fixed.
- **Archive and low priority.** As in Beeper, a chat's menu archives it, into an "Archive" at the end of the list from which it comes back with its next message, or moves it into "Low priority" under the other chats. Sable has neither. Kept for you alone and synced with your settings. Chats of low priority put no dot or number on the bar of spaces or the list menu ("No dot for chats of low priority", Settings → Sidebar, on by default).
- **Choices for whole spaces.** A space's settings (General) set "Mark chats as read by hand" and link previews for all its chats, which a chat can still set apart for itself; off for every chat of a Discord bridge, say.
- **Lists and chats stretch at their ends.** Scrolled or pulled past its first or last chat, the list of chats gives a little and springs back, the way Android's own lists do, and so does a chat pulled past its newest or its first message; on Apple's systems they show their bounce. In Sable they stop dead.
- **Selecting text while editing.** A double tap on a word in a message being edited selects it; in Sable, Android's WebView reports that as a long press and the message's menu opens.
- **Fixes to Sable's look.** The online dot next to a name at the top of a chat keeps to its size instead of spilling over the arrow beside it, and "(edited)" beside a long bubble of your own goes under it instead of being squeezed into a column of letters (`src/lib/zobel/sable-fixes.css`). In the messenger look, the faces of who has read a message sit under its bubble instead of at the far edge of the chat.
- **Stopping a scroll is not a long press.** Putting a finger down to stop a list that is still gliding no longer opens the menu of the message or chat under it. In Sable, holding the finger there for half a second counts as a long press.
- **A changelog in the app.** Settings → About lists what each release changed: Zobel's own changes, and what came from Sable since the release before. Sable has no changelog in the app.
- **Search finds chats and people.** Typing into search lists the chats and people of that name above the messages it finds. In Sable search only covers messages, and names are looked up on a separate page.
- **Search opens with the keyboard.** On a phone, tapping message search in the chat list puts the cursor straight into the search field, so you can type right away. In Sable you have to tap the field first. Coming back to search, for example from a result, leaves the keyboard closed.
- **Status of your messages in the chat list.** With "Show whether your last message was sent and read" on (Settings → Sidebar), a clock in front of your last message in the chat list means it is still being sent, a tick that it has been sent and a double tick that someone has read it. Sable shows who has read a message only inside the chat. It shows where message previews are on.
- **GIFs and images from the keyboard (Android).** Keyboards such as Gboard can insert their GIFs, stickers and images into the message field, where they are attached like a pasted image. In Sable the keyboard greys them out ("This app doesn't support images here").
- **Notification icon (Android).** Notifications show a soft speech bubble in the status bar, not Sable's bird.
- **Logo.** The sign-in screen, the home page and Settings → About show Zobel's sticker of a sable instead of Sable's logo, and the sign-in screen greets you in German where Sable's translation still says "Welcome to". Settings → Appearance → "Your own logo" puts a picture of yours there instead; it is cut round and kept on the device, while the icon on the home screen stays Zobel's.
- **App icon (Android).** Zobel has its own icon: a sable drawn for Zobel, as a sticker. The start screen shows whichever icon is chosen under Appearance → App icon; Sable always shows its own there. It is also on the splash screen and has a one-colour version for themed icons. Settings → Appearance → App icon offers the same sable in seven more styles (paper cut, linocut, watercolour, risograph, chalk, line art, pixel) and Sable's icon, listed before Sable's other icons.
- **Notifications for bridged chats (Android).** A chat named after the person who wrote, as bridges such as the WhatsApp bridge name theirs, is notified as a direct chat. Sable shows it as a group of that name, with the name and picture twice.
- **The note of new messages fits a narrow chat.** Sable's bar at the top of a chat spells out "Jump to unread" and "Mark as read" whenever the window is wide. In a chat that is narrow because the list stands beside it, as on an unfolded foldable, those words wrapped letter by letter. Zobel shows them only where the chat itself has room, and the icons otherwise.
- **Split view on foldables.** On touch screens from about 600 pixels wide, such as an unfolded foldable in portrait or a small tablet, the chat opens next to the room list, and it stays there while the keyboard is open. Sable only does that from 768 pixels. Chats opened one after another from the list in that view take each other's place in the history, so after folding the phone shut the back gesture leads to the list of chats instead of through every chat seen before.
- **Name.** The app is called Zobel: in the window title, the installed web app, and the interface text that names the app. Text about the Sable project, its services, themes and supporters still says Sable.
- **Links.** The source code link, the update check and the bug report form lead to [this repository](https://github.com/lukreaner/zobel) and its [issue tracker](https://github.com/lukreaner/zobel/issues), not to Sable's.
- **No community rooms.** Sable's support and feature-request rooms are for Sable's own client, so Zobel does not link to them.
- **"Powered by Sable".** Settings → About always says that Zobel is based on Sable.
- **Android app.** Built as Zobel with its own app identifier (`io.github.lukreaner.zobel`), so it installs next to Sable instead of replacing it. Each [release](https://github.com/lukreaner/zobel/releases) carries the APK for phones (arm64) and one for x86_64 (emulators, Chromebooks, Waydroid), and testers get it through Firebase App Distribution. Like Sable's FOSS build, it receives push notifications through UnifiedPush, not Firebase Cloud Messaging. The link schemes (`sable`, `matrix`, `moe.sable.next`) are still Sable's.
- **Measuring motion.** Settings → Developer → "Measure motion" records a few seconds of use (how long each frame took, what made frames late, and when you touched, scrolled or went back; no messages or names) and copies the result, so stutter on a phone can be looked at in numbers.
- **Desktop apps for Linux, Windows and macOS.** Each [release](https://github.com/lukreaner/zobel/releases) carries them for x64 and arm64, built as Zobel with the Android app's identifier, so they run next to Sable: an AppImage for Linux, an installer for Windows and a disk image for macOS. On Linux, download the AppImage once, make it executable and start it (or add it with [Gear Lever](https://flathub.org/apps/it.mijorus.gearlever)). The AppImage and the Windows app then update themselves from the latest release through Settings → About; the Mac app is not signed by an Apple developer, so macOS would refuse its updates, and a new version is installed by downloading it again, which the app offers as soon as a release is out ([how to open it the first time](docs/zobel.md#the-desktop-app-as-zobel)). On a Mac with Apple silicon take the DMG named `arm64`: the one for Intel runs there only through Rosetta and is very slow, and the app says so when it notices. On every start the AppImage writes a hidden desktop entry for itself, so that the desktop shows its icon and name for its window (on Wayland it showed a stand-in icon without one).
- **Docker image.** Each release publishes the web app as a Docker image on GitHub, `ghcr.io/lukreaner/zobel` ([how to run it](#hosting-the-web-app-with-docker)), built from Sable's `packaging/docker` with Zobel's web app inside. Sable publishes its own on its Forgejo.
- **Versions and changelog.** Zobel has its own version numbers (`zobel-v0.1.0`, …) and [its own changelog](zobel/CHANGELOG.md), which also lists what came in from Sable.
- **GitHub workflows.** Sable's workflows, which build and publish Sable's releases, are removed. Zobel has two of its own: the daily merge of Sable's changes and the release.

**What is still Sable's**

- **Everything else in the app.** Features, design and fixes come from Sable unchanged and arrive in Zobel within a day.
- **Services.** Push notifications, link previews, the GIF proxy, the theme catalogue and supporter badges are Sable's, as configured in [`static/config.json`](static/config.json). Sable's [privacy policy](https://sable.moe/privacy) describes them.
- **Desktop packaging and iOS.** Sable's own build commands still build "Sable"; Zobel's release builds the desktop apps as Zobel. The Flatpak, deb and rpm packages are Sable's, and there is no iOS app of Zobel yet (Sable's is in the App Store).
- **Web app hosting.** There is no hosted Zobel yet, so you build and serve the web app yourself.

## Running it

You need Node.js 24, [pnpm](https://pnpm.io), Rust with the `wasm32-unknown-unknown` target, `wasm-bindgen`, `wasm-opt` and `clang`. [mise](https://mise.jdx.dev) installs all of them except `clang`, in the versions this repository pins:

```sh
mise run setup   # tools and dependencies
pnpm dev         # builds the WebAssembly core, then serves the app on http://localhost:3000
```

### Hosting the web app with Docker

Each release also comes as a Docker image for x64 and arm64, `ghcr.io/lukreaner/zobel`. [Caddy](https://caddyserver.com) serves the web app in it on port 8080, over plain HTTP, so put it behind the reverse proxy that does HTTPS for you:

```sh
docker run -d --name zobel --restart unless-stopped -p 8080:8080 ghcr.io/lukreaner/zobel:latest
```

Or with Docker Compose:

```yaml
services:
  zobel:
    image: ghcr.io/lukreaner/zobel:latest
    restart: unless-stopped
    ports:
      - 8080:8080
    # volumes:
    #   - ./config.json:/app/config.json:ro
```

`latest` is always the newest release; a tag like `0.32` stays on the newest 0.32.x, and `0.32.1` is exactly that release. To update, pull the image and recreate the container (`docker compose pull && docker compose up -d`), or let a tool that keeps containers up to date do it. To offer your own homeservers or services, mount your own `config.json` over `/app/config.json`: [`static/config.json`](static/config.json) is the one inside, and Sable's [self-hosting guide](https://docs.sable.moe/installation/self-hosting/#configuration) describes its fields.

Without Docker, run `pnpm build` and serve the `dist` directory with any web server that answers unknown paths with `index.html` ([`packaging/docker/Caddyfile`](packaging/docker/Caddyfile) shows how).

Run `pnpm test` for the unit tests. [`docs/TESTING.md`](docs/TESTING.md) describes the other suites.

## Staying in step with Sable

The [`Sync with Sable`](.github/workflows/zobel-sync-upstream.yml) workflow merges Sable's `main` branch into Zobel's once a day. When a merge needs a decision it stops and opens an issue instead.

To merge by hand, run [`scripts/zobel/sync-upstream.sh`](scripts/zobel/sync-upstream.sh). [`docs/zobel.md`](docs/zobel.md) explains how Zobel keeps its changes small so that these merges stay easy.

## Releases

Releases are made by hand with the [`Release`](.github/workflows/zobel-release.yml) workflow. It writes [Zobel's changelog](zobel/CHANGELOG.md) from the change files in [`zobel/changes`](zobel/changes), adds what came in from Sable, builds and signs the Android app, builds the desktop apps for Linux, Windows and macOS, publishes a GitHub release and the [Docker image](#hosting-the-web-app-with-docker) and uploads the app to Firebase App Distribution. [`docs/zobel.md`](docs/zobel.md#releases) has the details.

## Reporting problems

Please use [Zobel's issue tracker](https://github.com/lukreaner/zobel/issues), not Sable's: Zobel is a modified client, and its bugs are not the Sable maintainers' to sort out.

## License and credits

Zobel is licensed under [AGPL-3.0-or-later](LICENSE), like Sable. The notification sounds have [their own license](LICENSE.sound).

Nearly all of the code is the work of the [Sable contributors](https://git.sable.moe/SableClient/sable-next). If you like Zobel, consider [supporting Sable](https://opencollective.com/sable).
