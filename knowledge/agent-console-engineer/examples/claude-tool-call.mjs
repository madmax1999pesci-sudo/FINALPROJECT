// Worked example: build a Messages API request for an agent with the propose_change tool,
// and parse a tool_use response. Run: node knowledge/agent-console-engineer/examples/claude-tool-call.mjs
// Shapes from https://platform.claude.com/docs/en/api/messages and .../agents-and-tools/tool-use/overview
export const MODEL_IDS = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };
export const PROPOSE_CHANGE = {
  name: "propose_change",
  description: "Propose a code change for the human to review. Nothing is committed until they click Approve. Give the FULL new content of each file.",
  input_schema: { type: "object", required: ["summary", "files"], properties: {
    summary: { type: "string", description: "One-line commit summary, imperative mood." },
    files: { type: "array", maxItems: 10, items: { type: "object", required: ["path", "content"],
      properties: { path: { type: "string" }, content: { type: "string" } } } } } },
};
export function buildRequest({ agent, knowledge, messages }) {
  return {
    url: "https://api.anthropic.com/v1/messages",
    headers: { "x-api-key": "<ANTHROPIC_API_KEY from Netlify env>", "anthropic-version": "2026-10-21", "content-type": "application/json" },
    body: { model: MODEL_IDS[agent.model] ?? MODEL_IDS.sonnet, max_tokens: 4000,
      system: `${agent.body}\n\n# Your knowledge folder\n${knowledge}`, tools: [PROPOSE_CHANGE], messages },
  };
}
export function parseResponse(msg) {
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const call = msg.content.find((b) => b.type === "tool_use" && b.name === "propose_change");
  return { reply: text, proposal: call ? call.input : null, stopReason: msg.stop_reason };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const req = buildRequest({ agent: { model: "sonnet", body: "You are Penny..." }, knowledge: "(notes)",
    messages: [{ role: "user", content: "Make wind... I mean big drops lower the score more." }] });
  console.log(req.body.model, req.body.tools[0].name, Object.keys(req.headers));
  const fakeResponse = { stop_reason: "tool_use", content: [
    { type: "text", text: "Here is the change." },
    { type: "tool_use", id: "toolu_01", name: "propose_change",
      input: { summary: "Weight big drops more", files: [{ path: "src/shared/score.mjs", content: "// ..." }] } }] };
  console.log(parseResponse(fakeResponse));
}
