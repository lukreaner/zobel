---
default: patch
---

On Android, opening the keyboard no longer pushes the whole page up too far and lets it drop back: newer Android WebViews (from version 139) moved the page for the keyboard themselves, on top of Zobel moving the message field with it.
