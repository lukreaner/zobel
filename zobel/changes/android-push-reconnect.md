---
default: patch
---

Android retries interrupted notification lookups after reconnecting. A delayed read check no longer clears a newer message, and the push history omits personal identifiers.
