---
default: patch
---

Frosted glass "Everywhere" no longer makes scrolling stutter: bubbles are translucent without a blur of their own, which cost every bubble a pass of its own on every frame (in a measurement the median frame went from 50 ms back to 17 ms). The header, message field and menus keep their blur.
