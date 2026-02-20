/**
 * Minimal repro of @cloudflare/ai-chat message duplication bug.
 * Code from: https://developers.cloudflare.com/agents/getting-started/build-a-chat-agent/
 */
import { AIChatAgent } from '@cloudflare/ai-chat';
import { routeAgentRequest } from 'agents';
import { streamText } from 'ai';
import { createAiGateway } from 'ai-gateway-provider';
import { createAnthropic } from 'ai-gateway-provider/providers/anthropic';

export class ChatAgent extends AIChatAgent<Env> {
	async onChatMessage() {
		const aigateway = createAiGateway({
			binding: this.env.AI.gateway(this.env.AI_GATEWAY_NAME),
		});
		const model = aigateway(createAnthropic({ apiKey: '' })('claude-sonnet-4-6'));

		const result = streamText({
			model,
			system: 'You are a helpful assistant. Keep responses short (1-2 sentences).',
			messages: this.messages.map((m) => ({
				role: m.role as 'user' | 'assistant',
				content: m.parts
					.filter((p): p is { type: 'text'; text: string } => p.type === 'text')
					.map((p) => p.text)
					.join(''),
			})),
		});

		return result.toUIMessageStreamResponse();
	}
}

export default {
	async fetch(request: Request, env: Env) {
		return (
			(await routeAgentRequest(request, env)) ||
			new Response(CLIENT_HTML, {
				headers: { 'Content-Type': 'text/html' },
			})
		);
	},
} satisfies ExportedHandler<Env>;

const CLIENT_HTML = /* html */ `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Chat Agent – Message Duplication Repro</title>
  <!-- Single esm.sh bundle URL ensures one React instance -->
  <style>
    * { box-sizing: border-box; margin: 0; }
    body { font-family: system-ui, sans-serif; padding: 40px; max-width: 640px; margin: 0 auto; }
    h2 { margin-bottom: 8px; }
    .info { color: #666; font-size: 13px; margin-bottom: 20px; }
    .messages { border: 1px solid #ddd; border-radius: 8px; padding: 16px; min-height: 300px; margin-bottom: 16px; }
    .msg { margin-bottom: 8px; padding: 8px; border-radius: 4px; }
    .msg.user { background: #e3f2fd; }
    .msg.assistant { background: #f5f5f5; }
    .msg-id { font-size: 10px; color: #999; }
    form { display: flex; gap: 8px; margin-bottom: 16px; }
    input { flex: 1; padding: 8px; border: 1px solid #ddd; border-radius: 4px; }
    button { padding: 8px 16px; border: 1px solid #ddd; border-radius: 4px; cursor: pointer; }
    pre { font-size: 11px; color: #666; white-space: pre-wrap; background: #fafafa; padding: 12px; border-radius: 4px; }
  </style>
</head>
<body>
  <h2>@cloudflare/ai-chat – Message Duplication Repro</h2>
  <p class="info">
    Send 3-4 messages quickly. Then check SQLite for duplicate assistant rows.
  </p>
  <div id="root"></div>

  <script type="module">
    import React, { useState } from "https://esm.sh/react@19.1.0";
    import { createRoot } from "https://esm.sh/react-dom@19.1.0/client?deps=react@19.1.0";
    import { useAgent } from "https://esm.sh/agents@0.5.1/react?deps=react@19.1.0";
    import { useAgentChat } from "https://esm.sh/@cloudflare/ai-chat@0.1.1/react?deps=react@19.1.0,agents@0.5.1";

    const h = React.createElement;

    function Chat() {
      const [input, setInput] = useState("");
      const agent = useAgent({ agent: "ChatAgent" });
      const { messages, sendMessage, clearHistory, status } = useAgentChat({ agent });

      return h("div", null,
        h("div", { className: "messages" },
          messages.map(msg =>
            h("div", { key: msg.id, className: "msg " + msg.role },
              h("strong", null, msg.role + ": "),
              h("span", { className: "msg-id" }, " [" + msg.id + "]"),
              h("br"),
              msg.parts
                .filter(p => p.type === "text")
                .map((p, i) => h("span", { key: i }, p.text))
            )
          )
        ),
        h("form", {
          onSubmit: (e) => {
            e.preventDefault();
            if (input.trim()) { sendMessage({ text: input }); setInput(""); }
          }
        },
          h("input", {
            value: input,
            onChange: (e) => setInput(e.target.value),
            placeholder: "Type a message and respond quickly...",
          }),
          h("button", { type: "submit", disabled: status === "streaming" }, "Send"),
          h("button", { type: "button", onClick: clearHistory }, "Clear")
        ),
        h("pre", null,
          "status: " + status + " | messages: " + messages.length +
          "\\nMessage IDs:\\n" + messages.map(m => "  " + m.role + ": " + m.id).join("\\n")
        )
      );
    }

    createRoot(document.getElementById("root")).render(h(Chat));
  </script>
</body>
</html>`;
