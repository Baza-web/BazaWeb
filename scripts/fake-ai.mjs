// A stand-in for the Anthropic API, for testing the support desk without a key
// or a bill: PORT=4640 node scripts/fake-ai.mjs, and start the app with
// ANTHROPIC_API_KEY=local ANTHROPIC_BASE_URL=http://127.0.0.1:4640
// What it answers depends on a word in the customer's last message.
import http from "node:http";

http
  .createServer((req, res) => {
    let raw = "";
    req.on("data", (part) => (raw += part));
    req.on("end", () => {
      const prompt = String(JSON.parse(raw || "{}").messages?.[0]?.content ?? "");
      const line = prompt.split("\n").find((l) => l.startsWith('{"subject":')) ?? '{"messages":[]}';
      const last = JSON.parse(line).messages.filter((m) => m.from === "customer").at(-1)?.text ?? "";
      if (last.includes("[broken]")) return res.writeHead(400, { "content-type": "application/json" }).end('{"type":"error","error":{"type":"invalid_request_error","message":"test"}}');
      const answer = last.includes("[nonsense]")
        ? "Sure! I refunded you."
        : last.includes("[unsure]")
          ? JSON.stringify({ reply: "A person from our team will answer here.", handOver: true, reason: "Not in the notes" })
          : JSON.stringify({ reply: `Open the item and press Print label.${prompt.includes("closed on Fridays") ? " We are closed on Fridays." : ""}`, handOver: false });
      setTimeout(
        () =>
          res.writeHead(200, { "content-type": "application/json" }).end(
            JSON.stringify({ id: "msg_test", type: "message", role: "assistant", model: "test", content: [{ type: "text", text: answer }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }),
          ),
        last.includes("[slow]") ? 3000 : 50,
      );
    });
  })
  .listen(Number(process.env.PORT ?? 4640), "127.0.0.1");
