[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfStreamState

# Type Alias: RestconfStreamState

> **RestconfStreamState** = `"connecting"` \| `"open"` \| `"reconnecting"` \| `"closed"`

Defined in: [restconf/notifications.ts:23](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L23)

§204 — RESTCONF notification streams over EventSource (RFC 8040 §6). The
stream location is discovered from `ietf-restconf-monitoring:restconf-state`
(with or without the module prefix), an `EventSource` implementation the
host provides (or the browser global) subscribes, and the wrapper keeps a
capped exponential reconnect running until `close()` (or the signal)
releases it. SSE payload decoding stays with the host: notifications are
handed over raw (`{ data }`).
