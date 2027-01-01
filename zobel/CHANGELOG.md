# Zobel Changelog

## 0.44.0 (2027-01-01)

### Features

* The address check now shows which image is being checked and the progress of local text recognition. Skip the remaining images to continue sending, or cancel to keep your draft. Multiple images share one local recognition session.

Based on Sable 26.12.5, with the changes of Sable 26.12.4, 26.12.5 ([Sable's changelog](../CHANGELOG.md)).

## 0.43.0 (2026-12-28)

### Features

* Save a message privately to track replies, questions and promises in the inbox. Look for suggestions or leave yourself a note for the next conversation.
* Trim a recording before sending, queue messages and skip silent pauses. Tap timestamped transcript passages to play or quote them.
* Set a colour from the chat picture, bubble shape, background pattern and in-app notification sound in chat settings. Share the design as a code.
* Open the chat menu or tap the chat name on mobile for highlights from unread or recent messages. Jump to the original or have a local voice read the highlights aloud.
* Choose chats and a month or year in the inbox for a local recap of your busiest days, favourite emoji and most frequent words.
* Drag a message by its forward button to another chat or tab. Check the destination and network before confirming.
* Enable Quick window in Desktop settings. Ctrl + Shift + Space toggles a floating view of the current window. On Mac use ⌘ instead of Ctrl.
* Choose “Open as a tab” from a chat’s menu to switch between conversations. The list of tabs can sync encrypted across devices.
* Search and browse media across joined chats, choose a preferred network and keep a private note. You can fold duplicate messages and switch networks if a bridge reports an issue.
* Use “Save privately” on a message, then open Collections in the inbox. Link a calendar event, save attachments offline and sync the collection encrypted with your account key.
* Schedule quiet hours or start a profile for a while. Choose which chats and networks to silence and which mentions or calls may interrupt.
* Search text in screenshots and documents. Choose a local model in Settings → AI or select individual images and PDFs to send to Mistral OCR with your own API key. You can also turn on automatic Mistral OCR for new images, PDFs or both in specific chats on this device. Mistral receives the complete decrypted files and may charge per page. You can sync the extracted text encrypted across devices. German and English search phrases suggest editable filters.
* Enable prompts when switching from a direct chat to a group, sending a possible address or mentioning an attachment without adding one.

Based on Sable 26.12.3.

## 0.42.1 (2026-12-26)

### Fixes

* On a Mac the window has its title bar back, with the buttons to close, minimize and zoom.

Based on Sable 26.12.3.

## 0.42.0 (2026-12-26)

### Features

* When editing or deleting a repeating event, you can choose just that event, that event and all following ones, or the whole series.

### Fixes

* In month view, the plus button starts an event on the selected day. After saving, the calendar shows the day the event starts.
* The delete dialog explains when this device keeps a readable copy and warns that other devices may keep one too.
* Phone menus and submenus stay on screen even when there is too little space beside your finger.
* The paper plane sends your voice message. Dictation still has a stop button.

Based on Sable 26.12.3.

## 0.41.1 (2026-12-24)

### Fixes

* The Linux AppImage now starts without FUSE 2 libraries or a separate libz.so symlink on ARM64.

Based on Sable 26.12.3.

## 0.41.0 (2026-12-22)

### Features

* One person, one chat: join the WhatsApp, Signal and Matrix chats with the same person from a chat's menu. They become one entry with one history, and you choose the network above the message field.
* Hold a message to be reminded of it later, or snooze a whole chat. What is due waits above your chats, on all your devices, and on Android it arrives with the app closed too.
* Times in messages such as "tomorrow at 3pm" or "Freitag um 18 Uhr" can be tapped: be reminded, or put them straight into your calendar.
* Search finds voice messages by what was said in them, once they have a transcript.
* Translate messages: hold a message, on the device with Firefox's translator (offline, once a language is downloaded) or with a provider of your choice. Switch it on under Settings → AI. The translation stays under the message and can be synced with your other devices, encrypted.
* A widget with your chats for Android's home screen, in your phone's colours.

Based on Sable 26.12.3.

## 0.40.5 (2026-12-21)

### Fixes

* With Liquid Glass on, the bars of a voice message that plays on and of a running call float above the tab bar as glass capsules on phones, with the chat list running on under them. The last spaces in the bar at the left no longer hide behind the tab bar.
* Transcripts of your own voice messages are as easy to read as everybody else's again. A transcript is now a card set in under its voice message, so it is clear which message it belongs to.

Based on Sable 26.12.3.

## 0.40.4 (2026-12-21)

### Fixes

* With Liquid Glass on, the floating menu of the chat list no longer jumps far up while a voice message plays on in the bar above the tab bar (or a call's bar is shown there); it stays just above that bar.

Based on Sable 26.12.3.

## 0.40.3 (2026-12-18)

### Fixes

* With Liquid Glass set to Everywhere, separate captions on attachments now match the colour, transparency and highlights of regular message bubbles.

Based on Sable 26.12.3.

## 0.40.2 (2026-12-17)

### Fixes

* Android retries interrupted notification lookups after reconnecting. A delayed read check no longer clears a newer message, and the push history omits personal identifiers.

Based on Sable 26.12.3.

## 0.40.1 (2026-12-16)

### Fixes

* Swinging messages follow your scroll more visibly on Intense and bounce as you reach either end of a chat. Image glow appears with the preview or fades in with the picture and stays steady as you scroll back.

Based on Sable 26.12.3.

## 0.40.0 (2026-12-15)

### Features

* Choose individual effects in Settings → Appearance → Living chats. Bubbles can flex as you scroll, join when messages arrive and ripple with reactions. Voice messages pulse with playback and images cast a soft glow. Automatic quality adjusts to scrolling performance on each device. Glass reflections follow the mouse or device tilt only when you turn them on.
* Choose which settings to sync by category or individually in Settings → Account. You can now share chat layouts, liquid glass and message motion, or keep a different look on each device.
* Open Time travel in your inbox to revisit messages from selected direct chats on an anniversary, a specific date or a random day. You can remove people or hide individual moments.

Based on Sable 26.12.3.

## 0.39.2 (2026-12-13)

### Fixes

* Low-priority chats now silence message alerts, including mentions. Turn this off in Settings → Notifications. Calls and your existing room notification settings are unchanged.

Based on Sable 26.12.3.

## 0.39.1 (2026-12-13)

### Fixes

* Keep indexing after missing or unreadable pictures. “Index now” processes new pictures first and retries skipped files without clearing your index. Restore the local image search engine on Android.

Based on Sable 26.12.3.

## 0.39.0 (2026-12-13)

### Features

* Search photos by content in message search. Enable AI image search in Settings → AI, download the local models and start indexing. Optional encrypted sync lets another device search with just the text model.
* Choose the Linux AppImage icon under Settings → Appearance → App icon. Zobel refreshes its desktop icon after an update at the same path.
* Enable encrypted transcript sync on each device to read recent voice message transcripts from your computer on a phone or tablet without installing a model there. Choose a sync size from 10 to 500 kB for your account.
* Enable “Dictate with Whisper” in Settings → AI to turn speech into an editable chat draft on your device.

Based on Sable 26.12.3.

## 0.38.0 (2026-12-13)

### Features

* Wink is Zobel’s new default icon. On Android, choose Wink, Echo, Night watch, Doze, Duo or any previous design under Settings → Appearance → App icon. The old default is now called Sticker.
* The chat list shows three threads per room by default. Choose a limit from 0 to 20 in Settings → Sidebar and use “More” or “Less” to expand or collapse each room.

### Fixes

* Opening a thread on a phone keeps the chat header out of the way. Grouped timestamps have their own line above message bubbles, and call notices keep the sender and action together.
* Chats scroll under the glass header in the chat list. In Settings, “Everywhere” gives groups a subtle tint and keeps switches and fields clear.

Based on Sable 26.12.3.

## 0.37.0 (2026-12-12)

### Features

* The experimental setting "Native animations" is gone again: on a phone it felt worse than Zobel's own motion, now that chats scroll without stopping. Chats, threads, settings, sheets and the picture viewer move as they do without it.

### Fixes

* Arriving at the end of a chat after a fast swipe stutters less: the chat waits until the messages have stopped swinging and the end has sprung back before it rearranges itself.
* Messages still swing when you scroll fast. At either end they spring back without stretching the whole chat at the same time. Scrolling the chat list does less work. Quick tab changes and Android Back now ignore earlier taps and gestures that would take you to the wrong page.

Based on Sable 26.12.3.

## 0.36.0 (2026-12-11)

### Features

* With Native animations, a chat you open grows out of its row in the list and goes back into it, and if you go back while it is still opening it turns round from where it is, without starting over.

Based on Sable 26.12.3.

## 0.35.0 (2026-12-11)

### Features

* Scrolling through a chat stutters much less: the chat no longer restyles all its messages when a few are added, builds new and older messages a few at a time instead of dozens at once, and keeps the "jump to the newest message" button in place instead of building it anew. "Measure motion" now also records how long the app worked on each frame, Liquid glass and Native animations.

Based on Sable 26.12.3.

## 0.34.0 (2026-12-10)

### Features

* "Measure motion" can record all the time in the background (the last five minutes, measured only while something happens), and a recording can be saved as a file on the phone.
* Native animations now also carry sheets from below, the picture viewer, the preview of files to send, the tabs of a chat's details and of its media, banners swiped away and the steps of sign-in and setup: the browser follows the finger itself, and what moves without a finger glides in the compositor.
* Native animations now also carry a page of the settings over their list: the browser follows the swipe back, and the back arrow and back gesture glide in the compositor.
* Native animations now also carry a thread over its chat: the browser follows the swipe back to the chat, and opening, the back arrow and the back gesture glide in the compositor on Zobel's spring.

### Fixes

* Native animations: turning or folding the phone in a chat no longer goes back to the chat list.

Based on Sable 26.12.3.

## 0.33.1 (2026-12-10)

### Fixes

* Liquid glass: the tab bar floats in the same place on every tab, and the other tabs run on under it as the chat list does.

Based on Sable 26.12.3.

## 0.33.0 (2026-12-10)

### Features

* Scheduled messages can go through the server in encrypted chats too: encrypted at once where the server supports it, otherwise unencrypted after a clear warning. Files are still only scheduled in unencrypted chats.
* Schedule messages as in Beeper: a long press on send opens times at a tap (in an hour, in two hours, this evening, tomorrow, this weekend, next week) or a time of your own, "Cancel on new message", and whether the server or this device sends it. Scheduling now works with every server and in encrypted chats, sent from this device when the server cannot.

### Fixes

* Native animations: a chat glides in instead of jumping there, and the back gesture and the back arrow glide on Zobel's spring instead of the browser's slow smooth scroll.
* Back from a page of the settings on a phone, the list is where you had scrolled it to, instead of at its top.

Based on Sable 26.12.3.

## 0.32.0 (2026-12-10)

### Features

* Frosted glass becomes liquid glass, after Apple's: clear glass with a fine edge of light for the bars, the tab bar (now a capsule floating over the end of the page, with the chat list running on under it), the message field, menus, sheets, dialogs, tooltips and toasts; the messages fade into the header of a chat. What you read stays calm. "Everywhere" also turns choices, switches, buttons and fields to glass and sets the settings in groups, as on iOS.
* Experimental setting under Appearance: "Native animations", so far for the swipe between the chat list and a chat. The chat then follows your finger as a scroll does, without waiting for the app, even while it is busy loading, and snaps into place at the list or the chat. Off by default.

### Fixes

* With frosted glass, the bar for selected messages shows below the chat's header instead of hiding behind it.
* A thread tapped in the chat list goes back to the list in one step, by the back gesture, the back key or a swipe, instead of stopping at its chat first.
* Threads you have read no longer come back with an unread dot in the chat list after the app starts again, on homeservers that keep only one read receipt per chat (such as Continuwuity).

Based on Sable 26.12.3.

## 0.31.1 (2026-12-07)

### Fixes

* "Discord servers as spaces" showed a server's categories as spaces too; now only the servers stand as spaces. Channels inside a category show their server's picture as well. On the start page, the cards under "What would you like to do?" go two or one to a row where three do not fit, instead of being squeezed.

Based on Sable 26.12.3.

## 0.31.0 (2026-12-07)

### Features

* The channels of a bridged Discord server that have no picture of their own show the server's picture, as in Discord.
* New setting "Discord servers as spaces" (Sidebar, on by default): each Discord server that mautrix-discord bridges is a space of its own in the list menu and the bar of spaces, not only inside the space "Discord" the bridge makes for your account.

### Fixes

* Pressing a message: for a moment the chat underneath was drawn over its menu. Everything that moves when the menu opens now stays on its own layer until the menu is gone.

Based on Sable 26.12.3.

## 0.30.4 (2026-12-07)

### Fixes

* A chat opened from a notification on a phone now lies over the chat list, so back goes to the list instead of into the chat that was open before, or into the same chat again.
* The menu of a pressed message: back closes the menu and leaves the chat where it is, the message has no light rim round it any more, and the dimming no longer flashes off for a moment. The ring round a message that mentions you now goes round its speech bubble tail too.

Based on Sable 26.12.3, with the changes of Sable 26.12.3 ([Sable's changelog](../CHANGELOG.md)).

## 0.30.3 (2026-12-05)

### Fixes

* In the welcome, the three choices for the list menu sit one below the other, so their names and
  descriptions are readable on a phone instead of being squeezed and cut off.

Based on Sable 26.12.2.

## 0.30.2 (2026-12-05)

### Fixes

* A menu opened by holding a chat high up the list no longer slides under Android's status bar,
  so all of its entries can be tapped. Menus also keep clear of the navigation bar at the bottom.

Based on Sable 26.12.2.

## 0.30.1 (2026-12-05)

Based on Sable 26.12.2.

## 0.30.0 (2026-12-04)

### Features

* What "Hide what bridges write themselves" leaves out can still be read: when a bridge's bot writes something new, such as a warning that a message could not be delivered, a small note above the message field opens to show it.

### Fixes

* The design editor has a clear "Discard" button with a back arrow, Escape leaves it too, and leaving always returns to the settings – in the desktop app it could stay open until the app was restarted.
* Holding a message that mentions you no longer dims its golden ring: the lit area around the message reaches past its bubble.
* The reactions come to where you pressed: holding a long message puts them just above your finger instead of above its beginning, and a right-click near the bottom of the window shows them just above the pointer instead of at the far end of the menu.

Based on Sable 26.12.2, with the changes of Sable 26.12.2 ([Sable's changelog](../CHANGELOG.md)).

## 0.29.0 (2026-12-04)

### Features

* "Transcribe automatically" (Settings → AI): voice messages turn into text by themselves as soon as they appear, other people's only or all of them, your own included.
* Bot management (Settings → Bots): the bots of the bridges your account uses, each with a page of buttons for what its commands do – logging in (its QR code or questions show there and are answered there) and out, choosing for each Discord server whether and how much of it is bridged, and every other command of its `help` as a small form.
* The phone's bottom bar can be set up: Settings → Sidebar → "Bottom bar" chooses which pages it offers – jump to room, inbox, bookmarks, bots – and in which order.

Based on Sable 26.12.1.

## 0.28.0 (2026-12-04)

### Features

* The bot of a bridge to Signal, WhatsApp, Telegram and so on no longer shows up as having read nearly every message: "Hide when a bridge's bot has read" (Settings → Timeline, on by default) leaves its face out, while the people on the other side stay.
* A file and its text each have a bubble switch of their own (Appearance → Look: "Bubbles around files" and "Bubbles around a file's text"). With the file's bubble off, its text keeps a bubble of its own instead of losing it, and the file stands as an outlined card that no longer looks like a bubble; the text of your own files without a bubble is readable again instead of dark on dark.
* Chats of low priority no longer put a dot or number on the bar of spaces or the list menu when something new comes in ("No dot for chats of low priority", Settings → Sidebar, on by default). The list of chats still marks them.

Based on Sable 26.12.1.

## 0.27.0 (2026-12-03)

### Features

* "Bubbles behind emoji" and "Bubbles around files" (Appearance → Look) let messages of emoji alone and files stand without a bubble. A file's card now has the colours of a voice message's card instead of black, with its name readable.

### Fixes

* Voice messages on Android: a transcript by Android's own speech recognition no longer stops in the middle of a message – where the recognizer ends at a pause, it goes on from where it stopped reading – and a voice message started while one is being transcribed can be paused again, where Android had held the player back so that it showed as stopped and then played on.
* The design editor's page no longer runs under Android's status bar, its "Show it on the whole app" is a switch, and its palettes wrap instead of running off the screen; the card of a voice message playing on in another chat also keeps clear of the status bar.
* Frosted glass "Everywhere" no longer makes scrolling stutter: bubbles are translucent without a blur of their own, which cost every bubble a pass of its own on every frame (in a measurement the median frame went from 50 ms back to 17 ms). The header, message field and menus keep their blur.
* In the messenger look the faces of who has read a message sit right under its bubble, also beside other people's bubbles, instead of at the far edge of the chat; beside reactions they follow them.
* Speech bubble tails are drawn anew: larger, curving out from a square corner as in iMessage, on the right side for your own messages, and without a lighter patch or seam on frosted glass.

Based on Sable 26.12.1.

## 0.26.0 (2026-12-03)

### Features

* Forwarding a message to a chat bridged from WhatsApp, Signal, Discord or another network sends it as it was written, without Matrix's bold "Forwarded from @…" line and the quote around it, which the other apps showed as they were. Matrix apps still show it as forwarded. Settings → Composer → "Clean forwards to bridged chats" (on by default).
* Archive and low priority for chats, as in Beeper: a chat's menu archives it (it comes back with its next message) or moves it into "Low priority" under the other chats.
* The design editor opens design files ("From a file …" under "Start from"): one exported from the editor comes back whole, another theme as far as its colours and variables go, with the rest kept as CSS of your own.
* Frosted glass (Appearance → Look): the header of a chat on a phone, the message field, menus, sheets and floating buttons turn translucent, with the messages scrolling on beneath them. "Everywhere" also makes the bubbles glass and puts a soft gradient in the theme's colours behind chats without a background picture. Blur and how much colour the glass keeps can be tuned in the design editor.
* A space's settings set "Mark chats as read by hand" and link previews for all its chats, which a chat can still set apart for itself – off for every chat of a Discord bridge, say.
* Link previews can be turned off (or on) for a single thread, with the link button in the thread's header, whatever its chat does.
* Voice messages no longer sit on an almost black card but in the colour of the bubbles (design editor: "Voice messages"), and "Voice messages in a bubble" puts them in a bubble like a text. "Speech bubbles with a tail" (Appearance → Look) gives every bubble, or only the last of each person's run, a tail towards them.
* A voice message goes on playing when you open another chat, also on the desktop and the web. A bar like the one of a running call (at the foot of the chat list, and on a phone at the top of other chats) pauses it, changes the speed, stops it or takes you back. Settings → Media → "Keep voice messages playing".

### Fixes

* The design editor opens as a page of its own over the whole window. Its picture shows the design, and "Show it on the whole app" the app as well; it no longer changed the whole app while it opened (which turned the text wide on Android) or left the settings pushed aside and black after closing.
* The note after an update now comes with every update and lists what changed, not only when an update brings new settings; Sable's changes are counted, with a link to the whole changelog.
* The note after an update can no longer miss what a release brings: a release is only built when the app's changelog in it starts with that release.
* A voice message, picture or video that mentions you has the ring round the player or picture itself, not round an empty bubble with the transcript inside it, and the transcript of a voice message stays under the player when captions are set to show above or beside.

Based on Sable 26.12.1.

## 0.25.0 (2026-12-03)

### Features

* A design editor under Appearance → Themes: start from a palette or a few base colours, or set every one of over 200 details (colours, bubbles, name colours, shadows, corners, lines, spacing, sizes, type, layout, opacity) plus variables and CSS of your own, with a live preview on the whole app. Designs show up among your themes and can be exported as .sable.css files.
* In the floating list menu, hold a space or a folder for a moment and drag it to change the order of your spaces.
* Leaving a chat on a phone, the list answers while it slides in: a chat tapped on the way opens as soon as the app has gone back, and a finger on the sliding list stops it where it is and drags it on, back to the chat or on to the list. Since 0.24.1 the list had stayed blocked for about half a second after it arrived.

### Fixes

* In the chat list, a sent message shows one tick in the colour of the text and a read one two blue ticks; the design editor can change both colours.

Based on Sable 26.12.1.

## 0.24.2 (2026-12-03)

### Fixes

* Swiping a chat aside to the list anywhere on the screen no longer stops halfway on slow phones: the list slides in first, and the app goes back once it has arrived.

Based on Sable 26.12.1.

## 0.24.1 (2026-12-03)

### Fixes

* Leaving a chat on a phone no longer stops halfway: the list slides in first, and only then does the app take the chat down. This holds for the back arrow, the back gesture and a back the phone reports without a gesture.

Based on Sable 26.12.1.

## 0.24.0 (2026-12-03)

### Features

* "New chat" asks whether a new conversation is encrypted.
* A message deleted after this device showed it can be read again with "View content" below it, from a copy kept only on this device for 30 days (Privacy → Keep deleted messages readable).
* A chat can have its link previews switched off in its settings (General), for example a room where newsletters arrive, while other chats keep them.
* A new setting under Timeline shows who is typing below the "Seen" button instead of above it.

Based on Sable 26.12.1.

## 0.23.0 (2026-12-02)

### Features

* Accessibility has a new setting for the size of the bridge icons next to chats, up to two and a half times as large.
* On a phone, a gear at the top right of the chat list opens the settings.

### Fixes

* "Message spacing" now also sets the room between messages of one sender in the messenger look.
* Dragging a chat aside to the chat list runs smoothly again on phones: the list behind it is no longer painted anew for every frame.

Based on Sable 26.12.1.

## 0.22.0 (2026-12-02)

### Features

* Whisper now turns voice messages into text in the desktop app too, on Linux, Windows and macOS (not yet on Windows for ARM), with the same models as on Android (Settings → AI). Processors without AVX2 (PCs from before about 2013) are told that Whisper does not run on them.
* The Mac app now tells you when a new Zobel is out, in the sidebar and under Settings → About, with a button that downloads the right disk image for your Mac. It still cannot install it by itself.

Based on Sable 26.12.1.

## 0.21.0 (2026-12-02)

### Features

* Settings → Appearance → "Your own logo" puts a picture of yours in place of Zobel's sable on the sign-in screen, the home page and About. The icon on the home screen stays Zobel's: it is built into the app.
* The list menu has a third place, "Bar at the left": Sable's bar of spaces down the left edge, as in Sable or Discord, while the chats keep the messenger look. Folders in the list menu now open and close with a tap, as in Sable's bar, and a closed folder shows what its spaces have unread.
* After an update, Zobel shows once what came with it, with any new settings right there to try out, much like the welcome on a new device.

Based on Sable 26.12.1.

## 0.20.0 (2026-12-02)

### Features

* The chat list shows a double tick in front of your last message once someone has read it ("Show whether your last message was sent and read", Settings → Sidebar). Before, it only showed whether the message was sent.

### Fixes

* Moving the pointer over messages is lighter: the emotes a message's text holds are found once instead of each time its actions are worked out.
* Every release now has the Mac app for Apple silicon (the DMG named "arm64"); 0.18.0 had only the one for Intel, which runs on newer Macs only through Rosetta and is very slow there. The Intel app now tells you when it runs on Apple silicon and links to the right download.

Based on Sable 26.12.1.

## 0.19.0 (2026-12-02)

### Features

* "New in Zobel" marks what came with the newest update as "New" and puts it first in its group. It also lists this update's additions: folders in the list menu, pictures without a bubble, the banner that scrolls away, going back to the last list, and your app icon on the start screen.
* In the messenger look voice messages stand without a bubble around them, like pictures.

### Fixes

* A space's banner no longer slides up behind the status bar when it scrolls away, and the list's title stays readable while it goes.
* In a chat with a background, "Seen" stands above the message field instead of behind it.

Based on Sable 26.12.1.

## 0.18.0 (2026-12-02)

### Features

* A space's banner scrolls away with the list of its rooms, so the list gets the whole height; the title stays at the top. Part of "Motion and touch feedback like an app".
* The menu of lists (messenger look) shows the spaces as Sable's bar of spaces does: in the order you arranged them there, with the folders you made, each under its name. Spaces pinned to the bar are in it too.
* In the messenger look pictures, videos and stickers stand without a bubble behind them. A caption gets a bubble of its own under the picture, instead of one large bubble around both that left a wide empty bubble beside a small picture.
* Zobel starts in the list of chats you had open last, such as direct messages, instead of always in Home. "Reopen the last list" (Settings → Sidebar) switches it off.
* On Android the start screen shows the app icon you chose under Appearance → App icon instead of always Zobel's.

### Fixes

* Double-tapping a word while editing a message selects it without opening the message's menu.
* "(edited)" next to a long message of your own no longer gets squeezed into a narrow column beside the bubble; once it does not fit beside it, it goes under the bubble.
* The online dot next to a person's name at the top of a chat no longer covers the arrow beside it.
* On Android, opening the keyboard no longer pushes the whole page up too far and lets it drop back: newer Android WebViews (from version 139) moved the page for the keyboard themselves, on top of Zobel moving the message field with it.
* "Reply preview" (Settings → Timeline) works in the messenger look again: "Expanded" is the quote card above the bubble, "Compact" a card in one line, and "Connected" Sable's line. The messenger look picks "Expanded".

Based on Sable 26.12.1.

## 0.17.0 (2026-12-01)

### Features

* Zobel now comes for more systems: Windows (installer, x64 and ARM), macOS (Intel and Apple silicon), Linux on ARM, and Android on x86_64 (emulators, Chromebooks). The Windows app and the AppImages update themselves; the desktop apps and the Windows installer show Zobel's icon.

Based on Sable 26.12.1, with the changes of Sable 26.11.6, 26.12.0, 26.12.1 ([Sable's changelog](../CHANGELOG.md)).

## 0.16.0 (2026-12-01)

### Features

* Settings → Developer → "Measure motion" records a few seconds of use, such as a back gesture or a fast scroll, and copies the result: how long each frame took, what made frames late, and when you touched, scrolled or went back. No messages or names are recorded.
* The sign-in screen, the home page and Settings → About show Zobel's own sable instead of Sable's logo, and the sign-in screen says "Willkommen bei Zobel" in German.

### Fixes

* The Linux AppImage shows Zobel's icon and name for its window on Wayland desktops such as KDE, which showed a stand-in icon before. It writes a hidden desktop entry for itself when it starts.
* After the back gesture the chat leaves for the list twice as fast.
* With a mouse, the bar of reactions and actions over a message is hidden while the messages swing during a scroll, and comes back once they are at rest. It stood still at the pointer while everything around it swung.
* A chat scrolled fast to its newest message lands there again as lively as in 0.15.0: its messages carry on past their places by a few pixels and come back, by how much depending on "Messages swing when scrolling". They no longer jump down and up again a moment after the chat has stopped, when the app tidies up the list of messages.

Based on Sable 26.11.5.

## 0.15.1 (2026-12-01)

### Fixes

* The back gesture from a chat to the list no longer stutters: the chat follows the finger in every frame and slides on to the list the moment you let go, instead of stopping for a moment first. A chat scrolled fast to its newest message now comes to rest smoothly, without its messages shooting past their places and the stretch at the end opening in one jolt.

Based on Sable 26.11.5.

## 0.15.0 (2026-12-01)

### Features

* Settings → "New in Zobel" lists everything Zobel adds to Sable, with links that jump straight to each setting. After the first start a short setup lets you pick the look, the motion and Zobel's options for chats; it can be opened again from that page.

Based on Sable 26.11.5.

## 0.14.0 (2026-11-30)

### Features

* Zobel now starts out in its messenger look, with the menu of lists floating at the bottom, messages in bubbles and the last message under each chat. Anything you chose stays as it is, and Settings → Appearance → Look → "Sable" switches back.

### Fixes

* On an unfolded phone the page no longer slides up and back after the keyboard has come up, and the message field no longer rises past the keyboard and drops back.
* A tap on a notification opens the chat in the list you read in, such as "Home", instead of switching to "Direct messages" for a chat with one person.
* A chat no longer gives and springs back when the arrow down to the newest message takes it there.

Based on Sable 26.11.5.

## 0.13.0 (2026-11-30)

### Features

* Zobel for the Linux desktop: each release carries an AppImage that installs next to Sable and updates itself from the latest release.

Based on Sable 26.11.5.

## 0.12.0 (2026-11-30)

### Features

* A chat now stretches at its ends like the list of chats: at the newest message, swiping further makes it give a little and spring back instead of nothing happening.

### Fixes

* On Android the page on top now really follows your finger during the back gesture: Zobel's handler is the one Android asks, and the finger the system takes over no longer ends the page's move. Settings → About says what Android reported of the gesture, in case a phone does not announce it.
* The note that there are new messages further up no longer wraps letter by letter in a narrow chat beside the list, as on an unfolded foldable. In the messenger look it is a small pill floating over the chat instead of a bar across it.

Based on Sable 26.11.5.

## 0.11.1 (2026-11-30)

### Fixes

* Fixes after the motion rework: opening a page of the settings no longer makes the list behind jump aside and flash a gap, the back gesture and the back button let that page slide away instead of cutting to the list, the back gesture is also followed on Android 14 and 15, and the list of chats stretches at its ends on every Android WebView.
* After opening a chat from a notification, the arrow to the newest message no longer stays until you tap it: it goes away once you have scrolled to the end.
* Changing tabs in the bottom bar is immediate: the page no longer freezes and fades for a third of a second, and the bar marks the tab the moment you tap it.

Based on Sable 26.11.5.

## 0.11.0 (2026-11-30)

### Features

* On Android the message field now glides up and down with the keyboard instead of jumping (Settings → Appearance → "Move with the keyboard", in case it misbehaves on your device), and the back gesture pulls the page on top along with your finger from the start (Android 14 and later).
* A rework of how the app moves on a phone. Menus open where you touch instead of rising from the bottom edge, and a long press on a message keeps it lit while its reactions and menu grow out of it. Chats, threads and settings pages slide over one another with the same spring, follow your finger and carry on at its speed. Pictures open out of their place in the chat and fly back into it.

Based on Sable 26.11.5.

## 0.10.0 (2026-11-29)

### Features

* In the messenger look, a reply shows what it answers as a quote card above the bubble, with the name and up to two lines of the text. A message that mentions you or answers yours gets a ring around its bubble instead of a tinted row, and swings with the others when you scroll; in a chat with one other person it is not marked at all.

### Fixes

* Downloading a Whisper model no longer closes the app on Android, and goes through the proxy set in the app, if any.
* Voice messages bridged from Signal, which arrive as plain audio files, can be transcribed too: every audio message without a song title or artist gets the "Transcribe" button.

Based on Sable 26.11.5.

## 0.9.0 (2026-11-29)

### Features

* A new page Settings → AI starts Zobel's AI features: voice messages can be turned into text, by Android's own speech recognition, by Whisper on the device with a model of your choice, or by a provider's API (OpenAI, Mistral, Google, Groq or your own server). The transcript appears under the voice message and folds away.

### Fixes

* Scrolling fast into the start or the end of a chat no longer ends flat: the messages swing on a little in the direction they were moving and settle, instead of only creeping back into place.

Based on Sable 26.11.5.

## 0.8.0 (2026-11-29)

### Features

* Settings → About has a changelog: for each of the latest releases it lists what Zobel changed and what came from Sable since the release before.
* In the messenger look, chats without a picture of their own show the person you are talking to, two faces for a group or the first letter of the name, instead of the room symbol. This mostly concerns chats bridged from other networks.
* The list of chats no longer stops dead at its first and last chat: it shows the system's own effect there, which on Android is the stretch (Android System WebView 144 or later; with an older one Zobel stretches the list itself).
* New setting "Hide what bridges write themselves" (Settings → Timeline): chats bridged from Signal, WhatsApp and other networks leave out the notices of the bridge's bot and its changes to the chat's name, topic and picture.

### Fixes

* The lines between messages (the day, "new messages", who joined or renamed the chat) now swing with the messages when a chat is scrolled, instead of standing still between them.
* Putting a finger down to stop a list that is still scrolling no longer counts as a long press on the message or chat under it.

Based on Sable 26.11.5.

## 0.7.0 (2026-11-29)

### Features

* Messages swing when you scroll a chat fast: each stays a little behind and springs back, more the further it is from your finger. Settings → Appearance → "Messages swing when scrolling" makes it lighter or stronger, or switches it off.
* Search also finds chats and people: typing a name lists the matching chats above the messages. The search button in the floating list menu is therefore one place to look for anything.
* More of the app moves the way iOS does. Menus, buttons and the bottom bar follow spring curves, a sent or received message rises into place, and on a phone only the chat you tap lights up in the list and fades when you come back, instead of two rows being lit at once. On an unfolded foldable, switching chats dissolves from one into the next.

### Fixes

* In the Messenger look, the messages of one sender stand a little further apart instead of almost touching.

Based on Sable 26.11.5.

## 0.6.0 (2026-11-29)

### Features

* Notifications on Android show Zobel's own icon in the status bar, a soft speech bubble, instead of Sable's.
* On a phone, Zobel now starts with the list of chats instead of the chat you had open last. Where the chat shows next to the list, as on an unfolded foldable, it still reopens.

### Fixes

* The chats tab in the phone's bottom bar is now also lit on "Rooms outside spaces", so the highlight no longer slides away into nothing. Switching to another tab fades the list out instead of leaving an empty screen for a moment.
* Opening a chat on a phone is calmer: its messages fade in instead of appearing all at once, they no longer jump up when the "Seen" button shows, and the grey stand-in lines only appear when loading really takes a while. Going from Profile, Inbox or Navigate back to the chats no longer shows the last chat sliding away underneath.

Based on Sable 26.11.5.

## 0.5.0 (2026-11-29)

### Features

* On a phone, Zobel now moves more like an installed app: menus rise from the bottom edge, a chat slides over the list and arrives with its header and message field instead of as an empty page, swipes carry on at the speed of your finger, a press shows the moment you touch, and nothing stays highlighted after a tap. Settings → Appearance → "Motion and touch feedback like an app" switches the animations back to Sable's.

Based on Sable 26.11.5.

## 0.4.0 (2026-11-28)

### Features

* On Android, Zobel has its own icon: a sable drawn for Zobel, as a sticker, also on the splash screen and in a one-colour version for themed icons. Settings → Appearance → App icon offers the same sable as a paper cut, linocut, watercolour, risograph, chalk drawing, line art or pixel art, and Sable's icon.
* The chat list can show whether your last message has been sent: a clock while it is being sent, a tick once it has been (Settings → Sidebar → "Show whether your last message was sent", where message previews are on).
* On a phone, tapping message search in the chat list opens the keyboard right away, so you can start typing without tapping the search field first.

Based on Sable 26.11.5.

## 0.3.0 (2026-11-28)

### Features

* In the Messenger look, the menu for switching lists can float at the bottom of the screen together with message search, as in Beeper, where a thumb reaches it more easily (Settings → Appearance → List menu).

### Fixes

* The Messenger look works with themes that keep the room list's rows short, such as Win95, Mac OS 9, Cyber Noir and Cyberpunk 77; their rows no longer overlap.
* In the Messenger look, the list menu at the top shows the whole name of the list instead of a few letters, and the setting's description is a single short sentence.
* On Android, notifications from chats named after the person who wrote, such as bridged WhatsApp chats, no longer show the name and picture twice.
* "Seen" shows again in threads you have not read anything in yet.

Based on Sable 26.11.5, with the changes of Sable 26.11.5 ([Sable's changelog](../CHANGELOG.md)).

## 0.2.0 (2026-11-28)

### Features

* On Android, GIFs, stickers and images from keyboards such as Gboard can be inserted into the message field; they used to be greyed out.
* A new look, "Messenger" (Settings → Appearance → Look), arranges Zobel like Signal or Beeper: a menu of lists in place of the bar of spaces, larger chat rows with the last message and its time, and messages in bubbles with yours on the right in the accent colour. In chats with one other person their name and picture are left out.

### Fixes

* After going through several chats on an unfolded foldable and folding it shut, the back gesture now leads to the list of chats instead of through every chat seen before.
* Opening a chat no longer opens the keyboard on touch screens in the split view, such as an unfolded foldable. "Jump to the message field when opening a chat" (Settings → Composer) can set this to always or never.
* "Seen" now shows right away in a chat opened by tapping a notification on Android, instead of only after leaving the chat and opening it again.

Based on Sable 26.11.4.

## 0.1.1 (2026-11-28)

### Fixes

* On an unfolded foldable, the chat no longer fills the whole screen while the keyboard is open; it stays next to the room list.

Based on Sable 26.11.4.

## 0.1.0 (2026-11-27)

### Features

* Zobel has its own Android app. It installs next to Sable instead of replacing it, and testers get it through Firebase App Distribution.
* The app is called Zobel. Its source link, bug reports and update check lead to Zobel's GitHub repository, and Settings → About still says it is powered by Sable.
* An unfolded foldable in portrait, and other touch screens from about 600 pixels wide, now show the chat next to the room list instead of one at a time.
* Chats can be marked as read by hand. With "Mark chats as read by hand" on (Settings → Privacy), opening a chat no longer tells the others you have read it; a "Seen" button below the messages does. Each chat can differ from the setting in its own settings.

Based on Sable 26.11.4.
