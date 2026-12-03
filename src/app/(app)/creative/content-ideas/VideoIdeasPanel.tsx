"use client";

import { useState } from "react";
import { VideoCamera, ClipboardText } from "@/components/icons";

type VideoIdea = { title: string; prompt: string };

// Original prompts written for this product — not copied from any third-party
// template. Each is a vertical (9:16), ~15-30s AI-video brief a Creative can
// paste into whatever generator the business already has (Veo, Kling, Sora,
// CapCut, etc) — zero new API key, zero new infra, same spirit as the static
// caption frameworks already in Brand Voice.
const VIDEO_IDEAS: VideoIdea[] = [
  {
    title: "Unboxing reveal",
    prompt:
      "A 20-second vertical (9:16) video. A customer's hands slowly open a branded jewelry box on a clean wooden table, soft natural window light. The lid lifts to reveal the piece nestled in its packaging. Camera pushes in slowly as the piece is lifted out and catches the light. Warm, unhurried pacing, shallow depth of field, no text overlay needed — the reveal is the story.",
  },
  {
    title: "Styling macro shot",
    prompt:
      "A 15-second vertical (9:16) video. Extreme close-up, slow-motion shot of a hand sliding a ring onto a finger, or fastening a necklace clasp at the back of the neck. Soft diffused studio lighting catching every facet. Shallow depth of field keeps the piece sharp while the background softly blurs. No dialogue — ambient ASMR-style sound of jewelry settling against skin.",
  },
  {
    title: "Craftsmanship process",
    prompt:
      "A 25-second vertical (9:16) video set in the workshop. Close-up shots of a craftsman's hands at work — setting a stone, polishing a band, filing a detail — intercut with a wide shot of tools laid out on the bench. Warm amber workshop lighting, slightly gritty and authentic rather than glossy. Ends on the finished piece held up to the light.",
  },
  {
    title: "Festive gifting moment",
    prompt:
      "A 20-second vertical (9:16) video for a seasonal/festive campaign. Someone wraps a jewelry box in festive paper and ribbon, then hands it to a visibly delighted recipient who opens it on camera. Warm, candid, home-setting lighting — string lights or candles softly in the background. Genuine reactions over polished posing.",
  },
  {
    title: "Day-in-the-life of the piece",
    prompt:
      "A 25-second vertical (9:16) video following one piece of jewelry through a day — morning light as it's put on, a candid daytime moment (coffee, laughing with a friend), golden-hour evening shot where it catches the sunset light. Three short vignettes, same piece throughout, natural handheld-feeling camera movement, no studio polish.",
  },
  {
    title: "Before-and-after styling",
    prompt:
      "A 15-second vertical (9:16) split/transition video. Same outfit, same person — the first half with no jewelry, the second half (a quick whip-pan or match-cut transition) with the full look styled on. Clean, bright lighting, minimal background so the contrast reads instantly.",
  },
];

export function VideoIdeasPanel() {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  async function copyPrompt(index: number, prompt: string) {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex((current) => (current === index ? null : current)), 2000);
    } catch {
      // Clipboard API can be unavailable (older browser, non-HTTPS); the
      // prompt text is still fully visible on the card to copy by hand.
    }
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-1.5">
        <VideoCamera size={16} className="text-brand-600" aria-hidden="true" />
        <h2 className="section-title">Video ideas</h2>
      </div>
      <p className="text-sm text-stone-500">
        Ready-to-paste prompts for an AI video generator (Veo, Kling, Sora, CapCut, or similar) — copy one and hand it to
        whichever tool the business already has access to. Nothing here calls any AI itself.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {VIDEO_IDEAS.map((idea, i) => (
          <div key={idea.title} className="rounded-lg bg-stone-50 p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink-900">{idea.title}</p>
              <button type="button" onClick={() => copyPrompt(i, idea.prompt)} className="btn-secondary flex items-center gap-1 px-2 py-0.5 text-[11px]">
                <ClipboardText size={13} aria-hidden="true" />
                {copiedIndex === i ? "Copied!" : "Copy prompt"}
              </button>
            </div>
            <p className="text-xs text-stone-600">{idea.prompt}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
