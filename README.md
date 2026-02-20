# @cloudflare/ai-chat — Message Duplication Bug

Minimal reproduction of assistant message duplication in `@cloudflare/ai-chat`.

## Bug

Every assistant message gets stored twice in the DO's SQLite — once with the server-generated `assistant_*` ID, once with the client's nanoid ID. The client's `saveMessages()` round-trip inserts a duplicate row because `_mergeIncomingWithServerState` only reconciles tool messages by `toolCallId`, not plain text assistant messages.

After 3 messages:

```
rowid  id                                 role       text
-----  ---------------------------------  ---------  --------------------------------------------------
1      MOhQOEEhu3YnXgsx                   user
2      assistant_1771621652018_po6druuea   assistant  Hello! How can I help you today?
3      RJHGHXxn1iP0pOi7                   assistant  Hello! How can I help you today?          ← DUPLICATE
4      kwSt140SvyNPigp5                   user
5      assistant_1771621789109_s9rq2j0va   assistant  Sure! Everything seems to be working fine...
6      q01cA3vA2iT0g8yT                   assistant  Sure! Everything seems to be working fine... ← DUPLICATE
7      mFvYne67dIJ4YJjx                   user
8      assistant_1771621793779_ka5a8yav8   assistant  Yes, I'm doing great...
```

Rows 2+3 and 5+6 are identical content with different IDs.

## Reproduce

```bash
npm install
npx wrangler dev
# Open http://localhost:8787
# Send 3+ messages
# Check SQLite:
sqlite3 .wrangler/state/v3/do/chat-agent-ChatAgent/*.sqlite \
  "SELECT rowid, id, json_extract(message, '$.role') AS role, substr(json_extract(message, '$.parts[1].text'), 1, 50) AS text FROM cf_ai_chat_agent_messages ORDER BY rowid;"
```

## Versions

- `@cloudflare/ai-chat`: 0.1.3
- `agents`: 0.5.1
- `ai`: 6.0.96

## Workaround

Override `persistMessages()` to match client nanoid IDs to server `assistant_*` IDs by content:

```ts
override async persistMessages(messages: UIMessage[], excludeBroadcastIds?: string[]) {
  const serverContentToId = new Map<string, string>();
  for (const msg of this.messages) {
    if (msg.role === 'assistant' && msg.id.startsWith('assistant_')) {
      serverContentToId.set(JSON.stringify(msg.parts), msg.id);
    }
  }

  const reconciled = messages.map((msg) => {
    if (msg.role !== 'assistant' || msg.id.startsWith('assistant_')) return msg;
    const serverId = serverContentToId.get(JSON.stringify(msg.parts));
    return serverId ? { ...msg, id: serverId } : msg;
  });

  return super.persistMessages(reconciled, excludeBroadcastIds);
}
```

## Source

Code based on: https://developers.cloudflare.com/agents/getting-started/build-a-chat-agent/
