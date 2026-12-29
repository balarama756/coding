# Chat application review — 29 December 2026

This pass reviewed the chat UI, message state and socket flow, authentication/profile controllers, message handlers, and existing attachment/call integrations. It is a source review and targeted regression pass, not a complete production security audit or a live two-account acceptance test. Existing uncommitted changes were preserved.

## Why the screenshot shows `E2EE::...`

The text below Bobby is the last-message preview, not a profile field. `ChatList` rendered `lastMsg.content` directly. Stored encrypted text therefore appeared verbatim after loading the conversation list, and for messages arriving outside the active conversation.

The preview now decrypts on the device using the existing local key and the participant public key already supplied with the conversation. While loading, or when a key is unavailable, it shows an encrypted-message label. Message rendering also masks raw payloads. History handling now awaits the current conversation's key, and ignores results for a conversation that has since been left. History requests are sent after listeners are attached.

Existing encrypted history still requires the corresponding original device key. This change does not recover missing keys. Group chats and attachments are not made encrypted by this patch.

## Implemented features without additional API requests

| Feature | Behavior | Limitation |
| --- | --- | --- |
| Unread filter | All/Unread tabs filter the existing conversation list | Uses already loaded unread counts |
| Local message search | Searches loaded readable messages, excludes deleted messages, shows zero results explicitly | Does not fetch older history |
| Copy message | Copies displayed text using the browser clipboard | Clipboard permission/secure context required; errors are shown |
| Per-chat drafts | Preserves text while switching conversations | Memory only; cleared by reload, logout, or leaving the chat page |

No packages, paid APIs, scheduled jobs, or polling were added. Automatic Microlink previews were replaced by normal clickable links, removing those remote requests. Typing notifications are sent at the start of a typing burst instead of on every keystroke. The existing app still makes its normal messaging requests, and GIF search and avatar fallback still use external services.

## Other fixes

- Message HTML is escaped by React instead of inserted through `dangerouslySetInnerHTML`; external links use `noopener noreferrer`.
- The sender's own seen marker no longer makes a text message look read by the recipient.
- Sending waits for key initialization and stops when the selected conversation changes. A configured encrypted chat with an unavailable local key reports an error instead of silently sending plaintext.
- Logout disconnects the socket, removes the HTTP auth header, clears displayed conversation/message data, and removes the session's unlocked flag.
- Direct-conversation lookup excludes group conversations and requires exactly two participants.
- OTP verification enforces its expiry time; OTP values are no longer logged by the auth controller.
- Message search requires conversation membership.
- Reaction, deletion, read-receipt, pin, forwarding, and reply-reference checks now scope the operation to the authenticated user and intended conversation. Delete-for-everyone requires authorship; delete-for-me events go only to the deleting user.
- The server rejects forwarding encrypted ciphertext into a different conversation. The UI explains that users can copy readable text and send it through the destination chat.

The new UI features do not add server requests. Security checks reuse existing database reads where possible; forwarding adds a source-conversation access lookup. No claim of zero database overhead is made for those authorization fixes.

## Remaining work, in priority order

1. **Block enforcement and socket lifecycle:** block lists currently affect the UI but are not consistently enforced by all server send/forward paths. Socket authentication does not recheck password changes or user removal after connection. Typing handlers also need conversation membership validation. Address these before treating the app as production-ready.
2. **Attachment delivery:** media/document pickers send a `file` property that `newMessageHandler` does not persist. The inbox routes non-audio messages through the text renderer, and document/media display components contain placeholder data. A complete upload, validation, size-limit, and rendering flow is needed; transferring files inherently consumes bandwidth/storage.
3. **Calls:** audio/video screens are visual mockups; there is no WebRTC connection or signaling implementation. Reliable calling may require TURN relay bandwidth, so it cannot be promised under a strict zero-additional-load condition.
4. **Message delivery and deletion:** sends lack acknowledgement/retry UX, and delete-for-everyone has no persisted tombstone, so a refreshed deleted message can appear blank. History is unpaginated and conversation-list retrieval populates all messages, which becomes expensive as history grows.
5. **External integrations:** GIF search uses a hard-coded service key, avatar fallbacks call an external service, and mail delivery uses configured providers. Existing free quotas/billing were not verified. New local features do not change their costs.
6. **Performance and maintenance:** the build reports a roughly 1.3 MB JavaScript bundle, plus large auth SVG assets (about 16.4 MB and 4.5 MB). Code splitting and asset optimization would reduce download cost. Repository-wide lint still fails with unused imports, missing prop validation and hook dependency issues; it is not a passing check.

Other suitable local-only additions are browser-local chat favorites, font-size/accessibility preferences, keyboard navigation, a locally bundled sticker picker, and export of already-loaded readable messages. These require no paid API or new server endpoints. Cross-device synchronization of such preferences would change that constraint.

## Verification

- Production build passed: `npm.cmd --prefix chitti run build` (with normal filesystem access because the sandbox blocked Vite's path resolution).
- Twelve focused regression tests passed: preview masking, local search, existing encryption/decryption interoperability, safe text/link rendering, and authorization checks with model stubs.
- Backend JavaScript syntax checks and `git diff --check` passed.
- Repository-wide lint was run and does not pass.
- No live MongoDB/socket integration or two-user browser test was performed.

Run regression tests from the repository root:

```powershell
node --test chitti/tests/messageDisplay.test.mjs chitti/tests/messageRendering.test.mjs chitti-backend/tests/chatAuthorization.test.cjs
```

For manual acceptance, restart the backend and reload the frontend. Check the preview after refresh, open an encrypted chat on its original device, switch chats during history loading, search for both matching and missing text, switch away and back with an unsent draft, copy a message, and verify the Unread filter. Confirm that missing device keys show a readable unavailable-key message instead of ciphertext.
