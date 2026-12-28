"use client";

import { useEffect, useState, useTransition } from "react";
import { createSocialPost, draftCaption } from "@/app/(app)/creative/actions";
import { X, Sparkle } from "./icons";

// Duplicated from ai.ts's CAPTION_FRAMEWORK_LABELS (plain client-safe values
// only) — that file has "server-only" imports a "use client" component can't
// pull in directly, same reasoning as the AUTO_PUBLISHABLE_PLATFORMS below.
const FRAMEWORK_LABELS: Record<string, string> = {
  STRAIGHT: "Straightforward",
  PAS: "Problem → Agitate → Solution",
  AIDA: "Attention → Interest → Desire → Action",
  BAB: "Before → After → Bridge",
  STORY: "Short story → call to action",
};

const PLATFORM_LABELS: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  PINTEREST: "Pinterest",
  TELEGRAM: "Telegram",
  BLUESKY: "Bluesky",
  TIKTOK: "TikTok",
  WHATSAPP_STATUS: "WhatsApp Status",
  GOOGLE_BUSINESS: "Google Business Profile",
  YOUTUBE: "YouTube",
  OTHER: "Other",
};

// Duplicated from socialPublish.ts's AUTO_PUBLISHABLE_PLATFORMS (plain client-safe
// values only) — that file transitively imports server-only platform libs, which a
// "use client" component can't pull in directly.
const AUTO_PUBLISHABLE_PLATFORMS = new Set(["INSTAGRAM", "FACEBOOK", "PINTEREST", "TELEGRAM", "BLUESKY"]);

// Duplicated from socialPublish.ts's STORY_CAPABLE_PLATFORMS for the same reason.
const STORY_CAPABLE_PLATFORMS = new Set(["INSTAGRAM", "FACEBOOK"]);

export function SocialPostModal({
  open,
  onClose,
  groupId,
  brandId,
  memberOptions,
  defaultDate,
}: {
  open: boolean;
  onClose: () => void;
  groupId: string;
  brandId: string;
  memberOptions: { id: string; name: string }[];
  defaultDate?: string;
}) {
  const [platforms, setPlatforms] = useState<string[]>(["INSTAGRAM"]);
  const [contentType, setContentType] = useState<"POST" | "STORY">("POST");
  const [caption, setCaption] = useState("");
  const [topic, setTopic] = useState("");
  const [framework, setFramework] = useState("STRAIGHT");
  const [drafting, startDraft] = useTransition();
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftOptions, setDraftOptions] = useState<{ caption: string; angle: string }[]>([]);
  const [hashtags, setHashtags] = useState<string[]>([]);

  function runDraft() {
    setDraftError(null);
    setDraftOptions([]);
    setHashtags([]);
    startDraft(async () => {
      const result = await draftCaption(brandId, platforms[0] ?? "social media", framework, topic);
      if (result.error) setDraftError(result.error);
      if (result.draft) {
        setDraftOptions(result.draft.options);
        setHashtags(result.draft.hashtags);
      }
    });
  }

  function useOption(text: string) {
    setCaption(text);
    setDraftOptions([]);
  }

  function addHashtags() {
    if (!hashtags.length) return;
    const tagLine = hashtags.map((h) => `#${h}`).join(" ");
    setCaption((prev) => (prev ? `${prev}\n\n${tagLine}` : tagLine));
  }

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const showAutoPublishOption = platforms.some((p) => AUTO_PUBLISHABLE_PLATFORMS.has(p));
  const showStoryToggle = platforms.some((p) => STORY_CAPABLE_PLATFORMS.has(p));

  function togglePlatform(value: string) {
    setPlatforms((prev) => (prev.includes(value) ? prev.filter((p) => p !== value) : [...prev, value]));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button aria-label="Close dialog" onClick={onClose} className="fixed inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-post-title"
        className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-card-hover"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="new-post-title" className="section-title">
            Plan a post
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer rounded-md p-1 text-stone-400 hover:bg-stone-100 hover:text-ink-900"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form action={createSocialPost.bind(null, groupId)} className="space-y-4" onSubmit={() => onClose()}>
          <input type="hidden" name="brandId" value={brandId} />
          <div>
            <label className="label">Title</label>
            <input className="input" name="title" required autoFocus placeholder="Diwali collection teaser" />
          </div>
          <div>
            <label className="label">Platforms</label>
            <p className="mb-1.5 text-xs text-stone-400">
              Pick more than one to plan the same content for each — each one tracks its own status separately.
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {Object.entries(PLATFORM_LABELS).map(([value, label]) => (
                <label key={value} className="flex items-center gap-1.5 text-sm text-stone-700">
                  <input
                    type="checkbox"
                    name="platform"
                    value={value}
                    checked={platforms.includes(value)}
                    onChange={() => togglePlatform(value)}
                    className="h-4 w-4 rounded border-stone-300"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
          {showStoryToggle && (
            <div>
              <label className="label">Post or Story?</label>
              <p className="mb-1.5 text-xs text-stone-400">
                Story only applies to Instagram/Facebook — other platforms picked above always go out as a
                regular post regardless of this.
              </p>
              <div className="flex gap-4">
                {(["POST", "STORY"] as const).map((value) => (
                  <label key={value} className="flex items-center gap-1.5 text-sm text-stone-700">
                    <input
                      type="radio"
                      name="contentType"
                      value={value}
                      checked={contentType === value}
                      onChange={() => setContentType(value)}
                      className="h-4 w-4 border-stone-300"
                    />
                    {value === "POST" ? "Post" : "Story"}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div>
            <label className="label">Assign to</label>
            {memberOptions.length === 0 ? (
              <p className="text-xs text-stone-400">No one else on this team yet.</p>
            ) : (
              <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                {memberOptions.map((m) => (
                  <label key={m.id} className="flex items-center gap-1.5 text-sm text-stone-700">
                    <input type="checkbox" name="assigneeIds" value={m.id} className="h-4 w-4 rounded border-stone-300" />
                    {m.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="label">Scheduled date & time</label>
            <input className="input" name="scheduledAt" type="datetime-local" defaultValue={defaultDate} />
            <p className="mt-1 text-xs text-stone-400">Leave blank to keep it as an unscheduled idea.</p>
          </div>
          <div className="rounded-lg border border-dashed border-brand-300 bg-brand-50/40 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-ink-900">
              <Sparkle size={15} className="text-brand-600" aria-hidden="true" />
              AI Assist (optional)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input flex-1 text-xs"
                style={{ minWidth: "10rem" }}
                placeholder="What's this post about?"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
              <select className="input text-xs" value={framework} onChange={(e) => setFramework(e.target.value)}>
                {Object.entries(FRAMEWORK_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={runDraft} disabled={drafting} className="btn-primary text-xs">
                {drafting ? "Drafting…" : "Draft caption"}
              </button>
            </div>
            {draftError && <p className="mt-2 text-xs text-red-600">{draftError}</p>}
            {draftOptions.length > 0 && (
              <div className="mt-3 space-y-2">
                {draftOptions.map((option, i) => (
                  <div key={i} className="rounded-lg border border-stone-200 bg-white p-2.5">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wide text-brand-600">{option.angle}</span>
                      <button type="button" onClick={() => useOption(option.caption)} className="btn-secondary px-2 py-0.5 text-[11px]">
                        Use this
                      </button>
                    </div>
                    <p className="whitespace-pre-wrap text-xs text-stone-600">{option.caption}</p>
                  </div>
                ))}
                {hashtags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {hashtags.map((tag) => (
                      <span key={tag} className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] text-brand-700">
                        #{tag}
                      </span>
                    ))}
                    <button type="button" onClick={addHashtags} className="btn-secondary px-2 py-0.5 text-[11px]">
                      Add to caption
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          <div>
            <label className="label">Caption</label>
            <textarea
              className="input"
              name="caption"
              rows={3}
              placeholder="The post copy…"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input" name="notes" rows={2} placeholder="Production notes for the team…" />
          </div>
          <div>
            <label className="label">Reference images</label>
            <input className="input" name="images" type="file" accept="image/*" multiple />
          </div>
          {showAutoPublishOption && (
            <label className="flex items-center gap-2 text-sm text-stone-600">
              <input type="checkbox" name="autoPublish" className="h-4 w-4 rounded border-stone-300" />
              Auto-publish once approved (Instagram/Facebook/Pinterest/Telegram/Bluesky posts only)
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
