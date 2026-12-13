[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / EstablishSubscriptionFilter

# Type Alias: EstablishSubscriptionFilter

> **EstablishSubscriptionFilter** = \{ `expression`: `string`; `kind`: `"xpath"`; \} \| \{ `kind`: `"subtree"`; `spec`: `unknown`; \} \| \{ `kind`: `"reference"`; `name`: `string`; \}

Defined in: [restconf/subscriptions.ts:143](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L143)

Filter forms of RFC 8639 §2.4.2 (within-subscription or by reference).
