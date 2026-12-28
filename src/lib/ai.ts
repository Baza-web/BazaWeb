import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";

type Provider = "anthropic" | "gemini" | null;

/**
 * Anthropic is tried first if configured (existing behavior unchanged for
 * anyone already using it); Google Gemini is the free-tier fallback for
 * businesses that don't want to add billing just for this feature.
 */
function activeProvider(): Provider {
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.GOOGLE_AI_API_KEY) return "gemini";
  return null;
}

export function aiConfigured() {
  return activeProvider() !== null;
}

let anthropicClient: Anthropic | null = null;
function ensureAnthropic() {
  if (anthropicClient) return anthropicClient;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return null;
  anthropicClient = new Anthropic({ apiKey });
  return anthropicClient;
}

let geminiClient: GoogleGenAI | null = null;
function ensureGemini() {
  if (geminiClient) return geminiClient;
  const apiKey = process.env.GOOGLE_AI_API_KEY;
  if (!apiKey) return null;
  geminiClient = new GoogleGenAI({ apiKey });
  return geminiClient;
}

/**
 * Sends a prompt (optionally with an image) to whichever AI provider is
 * configured and returns the raw text response — the one place that knows
 * about Anthropic vs Gemini, so every feature below just writes its prompt
 * and parses JSON back, the same way regardless of provider. Returns null
 * if neither is configured, or if the call itself fails.
 */
async function runPrompt(prompt: string, image?: { buffer: Buffer; mediaType: string }): Promise<string | null> {
  const provider = activeProvider();

  if (provider === "anthropic") {
    const anthropic = ensureAnthropic();
    if (!anthropic) return null;
    const content: Anthropic.MessageParam["content"] = image
      ? [
          { type: "image", source: { type: "base64", media_type: image.mediaType as "image/jpeg", data: image.buffer.toString("base64") } },
          { type: "text", text: prompt },
        ]
      : prompt;
    const response = await anthropic.messages.create({
      model: "claude-sonnet-5-5",
      max_tokens: 600,
      messages: [{ role: "user", content }],
    });
    return response.content.find((b) => b.type === "text")?.text ?? "";
  }

  if (provider === "gemini") {
    const gemini = ensureGemini();
    if (!gemini) return null;
    const contents = image
      ? [{ inlineData: { data: image.buffer.toString("base64"), mimeType: image.mediaType } }, { text: prompt }]
      : prompt;
    const response = await gemini.models.generateContent({ model: "gemini-3.8-flash", contents });
    return response.text ?? "";
  }

  return null;
}

export type ExtractedExpense = {
  amount: number | null;
  description: string | null;
  category: string | null;
  date: string | null;
};

const EXTRACTION_PROMPT = `You are reading a receipt, invoice, or order confirmation (as a photo, screenshot, or pasted email text) for a jewelry business's bookkeeping. Extract these fields and reply with ONLY a JSON object, no other text:

{
  "amount": <total amount paid as a plain number, no currency symbol, or null if unclear>,
  "description": <short description — vendor/merchant name and what was bought, or null>,
  "category": <one of: "Rent", "Utilities", "Supplies", "Salaries", "Marketing", "Transport", "Repairs", "Other" — pick the closest fit>,
  "date": <the transaction date in YYYY-MM-DD format if visible, or null>
}

If this isn't a receipt/invoice/order at all, or you genuinely cannot read it, reply with {"amount": null, "description": null, "category": null, "date": null}.`;

const EMPTY_EXPENSE: ExtractedExpense = { amount: null, description: null, category: null, date: null };

function parseExtraction(text: string): ExtractedExpense {
  try {
    const match = text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : text);
    return {
      amount: typeof parsed.amount === "number" ? parsed.amount : null,
      description: typeof parsed.description === "string" ? parsed.description : null,
      category: typeof parsed.category === "string" ? parsed.category : null,
      date: typeof parsed.date === "string" ? parsed.date : null,
    };
  } catch {
    return EMPTY_EXPENSE;
  }
}

/** Extracts expense fields from a receipt/invoice image. Returns all-null fields if AI isn't configured or extraction fails. */
export async function extractExpenseFromImage(imageBuffer: Buffer, mediaType: string): Promise<ExtractedExpense> {
  try {
    const text = await runPrompt(EXTRACTION_PROMPT, { buffer: imageBuffer, mediaType });
    if (text === null) return EMPTY_EXPENSE;
    return parseExtraction(text);
  } catch (err) {
    console.error("AI receipt extraction failed:", err);
    return EMPTY_EXPENSE;
  }
}

/** Extracts expense fields from pasted text (an email body, a text order confirmation, etc). */
export async function extractExpenseFromText(text: string): Promise<ExtractedExpense> {
  try {
    const response = await runPrompt(`${EXTRACTION_PROMPT}\n\nText:\n${text}`);
    if (response === null) return EMPTY_EXPENSE;
    return parseExtraction(response);
  } catch (err) {
    console.error("AI receipt extraction failed:", err);
    return EMPTY_EXPENSE;
  }
}

export type ExtractedOrderItem = { description: string; quantity: number; priceEach: number | null };
export type ExtractedOrder = {
  customerName: string | null;
  customerPhone: string | null;
  orderNumber: string | null;
  items: ExtractedOrderItem[];
  discount: number | null;
  amountPaid: number | null;
  paymentMethod: "CASH" | "CARD" | "BANK_TRANSFER" | "MOBILE_MONEY" | "OTHER" | null;
  dueDate: string | null;
  handledBy: string | null;
  notes: string | null;
};

const ORDER_EXTRACTION_PROMPT = `You are reading a WhatsApp order conversation (as a screenshot or pasted chat text) for a jewelry business, to help staff record the sale or set up a custom production order. Extract these fields and reply with ONLY a JSON object, no other text:

{
  "customerName": <customer's name if mentioned, or null>,
  "customerPhone": <customer's phone number if visible, or null>,
  "orderNumber": <an order reference/number the business itself wrote, e.g. "ORDER NO: SB 7371" -> "SB 7371", or null if none is shown>,
  "items": [ { "description": <item name/description exactly as written — for a custom/bespoke piece, one item covering the whole design is fine>, "quantity": <number, default 1 if unclear>, "priceEach": <price per unit (or total price, for a one-off custom piece) as a plain number, or null if not stated> } ],
  "discount": <discount amount if mentioned, as a plain number, or null>,
  "amountPaid": <amount already paid or transferred if mentioned (a deposit or full payment), as a plain number, or null>,
  "paymentMethod": <one of "CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER", or null if not mentioned>,
  "dueDate": <a promised/due/delivery date for the order, converted to YYYY-MM-DD regardless of how it was written (e.g. "03:12:2026" or "03/12/2026" -> "2026-12-03" — Sri Lankan documents write day first, then month, then year), or null if no date is mentioned>,
  "handledBy": <the business's own staff member's name if the message says who took/handled the order, e.g. "Order handled By: Ashmal" -> "Ashmal", or null if not mentioned — never the customer's or delivery contact's name>,
  "notes": <any other relevant context — delivery instructions, special requests, materials/weight/customization details — or null>
}

Ignore any marketing/promotional text (e.g. a "join us online" blurb) — only extract the actual order details.

If this isn't an order conversation at all, or you genuinely cannot read it, reply with {"customerName": null, "customerPhone": null, "orderNumber": null, "items": [], "discount": null, "amountPaid": null, "paymentMethod": null, "dueDate": null, "handledBy": null, "notes": null}.`;

const VALID_PAYMENT_METHODS = new Set(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"]);

const EMPTY_ORDER: ExtractedOrder = {
  customerName: null,
  customerPhone: null,
  orderNumber: null,
  items: [],
  discount: null,
  amountPaid: null,
  paymentMethod: null,
  dueDate: null,
  handledBy: null,
  notes: null,
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function parseOrderExtraction(text: string): ExtractedOrder {
  try {
    const match = text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : text);
    const items: ExtractedOrderItem[] = Array.isArray(parsed.items)
      ? parsed.items
          .filter((i: unknown) => i && typeof (i as { description?: unknown }).description === "string")
          .map((i: { description: string; quantity?: unknown; priceEach?: unknown }) => ({
            description: i.description,
            quantity: typeof i.quantity === "number" && i.quantity > 0 ? Math.round(i.quantity) : 1,
            priceEach: typeof i.priceEach === "number" ? i.priceEach : null,
          }))
      : [];
    return {
      customerName: typeof parsed.customerName === "string" ? parsed.customerName : null,
      customerPhone: typeof parsed.customerPhone === "string" ? parsed.customerPhone : null,
      orderNumber: typeof parsed.orderNumber === "string" ? parsed.orderNumber : null,
      items,
      discount: typeof parsed.discount === "number" ? parsed.discount : null,
      amountPaid: typeof parsed.amountPaid === "number" ? parsed.amountPaid : null,
      paymentMethod:
        typeof parsed.paymentMethod === "string" && VALID_PAYMENT_METHODS.has(parsed.paymentMethod)
          ? (parsed.paymentMethod as ExtractedOrder["paymentMethod"])
          : null,
      dueDate: typeof parsed.dueDate === "string" && ISO_DATE.test(parsed.dueDate) ? parsed.dueDate : null,
      handledBy: typeof parsed.handledBy === "string" ? parsed.handledBy : null,
      notes: typeof parsed.notes === "string" ? parsed.notes : null,
    };
  } catch {
    return EMPTY_ORDER;
  }
}

/** Extracts order fields from a WhatsApp order screenshot. Returns an empty order if AI isn't configured or extraction fails. */
export async function extractOrderFromImage(imageBuffer: Buffer, mediaType: string): Promise<ExtractedOrder> {
  try {
    const text = await runPrompt(ORDER_EXTRACTION_PROMPT, { buffer: imageBuffer, mediaType });
    if (text === null) return EMPTY_ORDER;
    return parseOrderExtraction(text);
  } catch (err) {
    console.error("AI order extraction failed:", err);
    return EMPTY_ORDER;
  }
}

/** Extracts order fields from pasted WhatsApp chat text. */
export async function extractOrderFromText(text: string): Promise<ExtractedOrder> {
  try {
    const response = await runPrompt(`${ORDER_EXTRACTION_PROMPT}\n\nChat:\n${text}`);
    if (response === null) return EMPTY_ORDER;
    return parseOrderExtraction(response);
  } catch (err) {
    console.error("AI order extraction failed:", err);
    return EMPTY_ORDER;
  }
}

/**
 * Phase 0 of "WhatsApp as a centralized platform" (business-data scope —
 * see WhatsAppInboundOrder.kind in prisma/schema.prisma). Deliberately a
 * narrow, closed set of statuses rather than letting the AI propose
 * anything: these are the plain-language order-progress announcements a
 * staff member would actually send over WhatsApp. Workshop-internal
 * statuses (QUALITY_CHECK, APPROVED, IN_PRODUCTION, etc.) are intentionally
 * excluded — those belong to the Production/QC flow, not a chat message.
 */
export const WHATSAPP_UPDATE_STATUSES = [
  "ORDER_CONFIRMED",
  "READY_FOR_DELIVERY",
  "DISPATCHED",
  "DELIVERED",
  "COMPLETED",
  "ON_HOLD",
  "CANCELLED",
] as const;
export type WhatsAppUpdateStatus = (typeof WHATSAPP_UPDATE_STATUSES)[number];

export type OrderUpdateIntent =
  | { isOrderUpdate: false }
  | { isOrderUpdate: true; orderNumber: string | null; status: WhatsAppUpdateStatus | null; note: string | null };

const ORDER_UPDATE_INTENT_PROMPT = `You are reading a WhatsApp message sent BY A STAFF MEMBER of a jewelry business to the business's own WhatsApp number, to decide whether it reports an update to an order the business ALREADY has on file — not a brand-new customer order, and not an unrelated message. Reply with ONLY a JSON object, no other text:

{
  "isOrderUpdate": <true only if this message is clearly reporting or instructing a status change — a confirmation, dispatch, delivery, hold, or cancellation — on an EXISTING order; false for a brand-new order, a general question, small talk, or anything else>,
  "orderNumber": <the order reference mentioned, exactly as written (e.g. "ORD-M1X2Y3-A1B2C3D4", or a shorter customer-facing number/name the business uses), or null if none is given>,
  "status": <one of "ORDER_CONFIRMED", "READY_FOR_DELIVERY", "DISPATCHED", "DELIVERED", "COMPLETED", "ON_HOLD", "CANCELLED" if the message clearly maps to one of these, or null if it's an update but doesn't cleanly map (e.g. a free-form note)>,
  "note": <a short plain-English restatement of what the message says, for a staff member to double-check before it's applied, or null>
}

If isOrderUpdate is false, reply with {"isOrderUpdate": false, "orderNumber": null, "status": null, "note": null}.`;

const VALID_UPDATE_STATUSES = new Set<string>(WHATSAPP_UPDATE_STATUSES);

function parseOrderUpdateIntent(text: string): OrderUpdateIntent {
  try {
    const match = text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : text);
    if (parsed.isOrderUpdate !== true) return { isOrderUpdate: false };
    return {
      isOrderUpdate: true,
      orderNumber: typeof parsed.orderNumber === "string" ? parsed.orderNumber : null,
      status:
        typeof parsed.status === "string" && VALID_UPDATE_STATUSES.has(parsed.status)
          ? (parsed.status as WhatsAppUpdateStatus)
          : null,
      note: typeof parsed.note === "string" ? parsed.note : null,
    };
  } catch {
    return { isOrderUpdate: false };
  }
}

/**
 * Classifies a WhatsApp message from a VERIFIED STAFF sender as either an
 * existing-order update or not (see OrderUpdateIntent). Only ever called
 * for senders already matched to an active Staff row in the receiving
 * business — see the sender-resolution step in the webhook route. Returns
 * {isOrderUpdate: false} if AI isn't configured, so callers always fall
 * back to today's new-order path rather than blocking on this.
 */
export async function classifyOrderUpdateIntent(text: string): Promise<OrderUpdateIntent> {
  try {
    const response = await runPrompt(`${ORDER_UPDATE_INTENT_PROMPT}\n\nMessage:\n${text}`);
    if (response === null) return { isOrderUpdate: false };
    return parseOrderUpdateIntent(response);
  } catch (err) {
    console.error("AI order-update intent classification failed:", err);
    return { isOrderUpdate: false };
  }
}

export type BrandVoice = {
  tone: string | null;
  audience: string | null;
  guidelines: string | null;
  examples: string | null;
  lexicon: string | null;
  bannedWords: string | null;
};

export const CAPTION_FRAMEWORKS = ["STRAIGHT", "PAS", "AIDA", "BAB", "STORY"] as const;
export type CaptionFramework = (typeof CAPTION_FRAMEWORKS)[number];

export const CAPTION_FRAMEWORK_LABELS: Record<CaptionFramework, string> = {
  STRAIGHT: "Straightforward",
  PAS: "Problem → Agitate → Solution",
  AIDA: "Attention → Interest → Desire → Action",
  BAB: "Before → After → Bridge",
  STORY: "Short story → gentle call to action",
};

const FRAMEWORK_GUIDE: Record<CaptionFramework, string> = {
  STRAIGHT: "A warm, straightforward product description that ends with a clear call to action (visit the store, DM to order, etc).",
  PAS: "Problem (something the reader struggles with) -> Agitate (why it matters) -> Solution (this piece/offer), ending with a call to action.",
  AIDA: "Attention (an opening line that stops the scroll) -> Interest (a specific detail) -> Desire (why they'd want this) -> Action (a clear call to action).",
  BAB: "Before (the reader's current situation) -> After (how this piece/offer changes it) -> Bridge (how to get there — the call to action).",
  STORY: "A short, concrete moment or story (a customer, an occasion, a craftsman's detail), then a gentle call to action.",
};

function voiceBlock(voice: BrandVoice): string {
  const lines: string[] = [];
  if (voice.tone) lines.push(`Tone: ${voice.tone}`);
  if (voice.audience) lines.push(`Audience: ${voice.audience}`);
  if (voice.guidelines) lines.push(`Do's and don'ts: ${voice.guidelines}`);
  if (voice.lexicon) lines.push(`Words/phrases this brand likes to use (work these in naturally where they fit, don't force all of them): ${voice.lexicon}`);
  if (voice.bannedWords) lines.push(`Words/phrases this brand NEVER uses — do not write any of these: ${voice.bannedWords}`);
  if (voice.examples) lines.push(`Example captions this brand has used before (match this style, don't copy them):\n${voice.examples}`);
  return lines.length ? lines.join("\n") : "No brand voice profile has been set — write in a warm, professional retail jewelry voice.";
}

export type CaptionOption = { caption: string; angle: string };
export type CaptionDraft = { options: CaptionOption[]; hashtags: string[] };

const PLATFORM_HASHTAG_GUIDE: Record<string, string> = {
  INSTAGRAM: "5 to 8 hashtags, mixing broad jewelry/fashion tags with a couple of niche/local ones",
  FACEBOOK: "2 to 3 hashtags at most — Facebook captions read better with very few",
  PINTEREST: "3 to 5 descriptive, search-friendly hashtags",
  TIKTOK: "3 to 5 hashtags, favoring trend/discovery tags over broad ones",
  TELEGRAM: "0 hashtags — Telegram captions don't use them",
  BLUESKY: "2 to 4 hashtags",
  WHATSAPP_STATUS: "0 hashtags — this is a status update, not a public feed post",
  GOOGLE_BUSINESS: "0 hashtags — Google Business Profile posts don't use them",
  OTHER: "3 to 5 general-purpose hashtags",
};

/**
 * Drafts 2-3 distinct social caption options (each with a one-line angle so
 * the Creative can pick without reading all three in full) plus one shared,
 * platform-aware hashtag set, from a topic, a chosen persuasion framework,
 * and the brand's own voice profile. Returns null if AI isn't configured or
 * the call fails — the caller just leaves the caption field for the Creative
 * to write by hand, same graceful-degrade pattern as receipt-scan.
 */
export async function draftSocialCaption(params: {
  topic: string;
  framework: CaptionFramework;
  platform: string;
  voice: BrandVoice;
}): Promise<CaptionDraft | null> {
  const hashtagGuide = PLATFORM_HASHTAG_GUIDE[params.platform] ?? PLATFORM_HASHTAG_GUIDE.OTHER;
  const prompt = `You are writing social media captions for a jewelry retail business's ${params.platform} account.

Brand voice:
${voiceBlock(params.voice)}

Structure to follow: ${FRAMEWORK_GUIDE[params.framework]}

Topic: ${params.topic}

Write exactly 3 DIFFERENT caption options for the same topic and structure — vary the opening hook/angle between them (e.g. one leads with a question, one with a vivid detail, one with a short story), not just rephrasing the same sentence. Each caption should be 50-150 words unless the topic clearly needs more. Never invent a price, a specific product detail, or a customer claim that wasn't given in the topic.

Also suggest a hashtag set for this platform: ${hashtagGuide}. Hashtags should fit a jewelry retail business and this specific topic — no generic unrelated tags.

Reply with ONLY a JSON object, no other text, in this exact shape:
{"options": [{"angle": "<3-6 word label for this option's hook, e.g. 'Opens with a question'>", "caption": "<the full caption text>"}], "hashtags": ["<tag without #>", "..."]}`;

  try {
    const text = await runPrompt(prompt);
    if (!text) return null;
    const match = text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : text);
    const options: CaptionOption[] = Array.isArray(parsed.options)
      ? parsed.options
          .filter((o: unknown) => o && typeof (o as { caption?: unknown }).caption === "string")
          .map((o: { caption: string; angle?: unknown }) => ({
            caption: o.caption.trim().replace(/^["'`]+|["'`]+$/g, ""),
            angle: typeof o.angle === "string" ? o.angle : "Option",
          }))
      : [];
    const hashtags: string[] = Array.isArray(parsed.hashtags)
      ? parsed.hashtags.filter((h: unknown): h is string => typeof h === "string").map((h: string) => h.replace(/^#/, ""))
      : [];
    if (!options.length) return null;
    return { options, hashtags };
  } catch (err) {
    console.error("AI caption draft failed:", err);
    return null;
  }
}

export type ContentIdea = { pillar: string; format: string; idea: string };

const IDEA_FORMATS = [
  "New arrival showcase",
  "Behind the scenes / craftsmanship",
  "Customer story",
  "Styling tip",
  "Comparison (two styles, metals, or occasions)",
  "Seasonal or occasion tie-in",
  "Before & after / transformation",
  "Quick list (tips, care, mistakes to avoid)",
] as const;

/**
 * Pairs the brand's own content pillars with 8 fixed content formats into a
 * grid of concrete post ideas — one per cell, not a theme. Returns null if
 * AI isn't configured or the call fails.
 */
export async function generateContentIdeas(params: { pillars: string[]; voice: BrandVoice }): Promise<ContentIdea[] | null> {
  const prompt = `You are a content planner for a jewelry retail business's social media.

Brand voice:
${voiceBlock(params.voice)}

Content pillars: ${params.pillars.join(", ")}

Content formats (always use exactly these ${IDEA_FORMATS.length}, in this order):
${IDEA_FORMATS.map((f, i) => `${i + 1}. ${f}`).join("\n")}

For every pillar, give one concrete, specific post idea per format — a specific headline/concept, not a generic theme. Example of specific: "Macro close-up of the filigree work on our bridal sets, captioned with how long one piece takes to hand-finish." Example of too generic (do not do this): "Post about craftsmanship."

Reply with ONLY a JSON array, no other text, in this exact shape:
[{"pillar": "<pillar name>", "format": "<format name exactly as listed above>", "idea": "<the specific idea>"}]

Include one object for every pillar x format combination (${params.pillars.length} pillars x ${IDEA_FORMATS.length} formats = ${params.pillars.length * IDEA_FORMATS.length} objects total).`;

  try {
    const text = await runPrompt(prompt);
    if (!text) return null;
    const match = text.match(/\[[\s\S]*\]/);
    const parsed = JSON.parse(match ? match[0] : text);
    if (!Array.isArray(parsed)) return null;
    const ideas = parsed
      .filter((i): i is ContentIdea => i && typeof i.pillar === "string" && typeof i.format === "string" && typeof i.idea === "string")
      .map((i) => ({ pillar: i.pillar, format: i.format, idea: i.idea }));
    return ideas.length ? ideas : null;
  } catch (err) {
    console.error("AI content idea generation failed:", err);
    return null;
  }
}


/**
 * Phase 2N: concise customer-facing WhatsApp sales response. The caller owns
 * conversation history and must constrain the prompt to verified business facts.
 */
export async function replyToWhatsAppSalesMessage(prompt: string, image?: { buffer: Buffer; mediaType: string }): Promise<string | null> {
  return runPrompt(prompt, image);
}


export type GeneratedVisual = { buffer: Buffer; mimeType: "image/png" | "image/jpeg" };

/**
 * Image generation is explicitly Gemini-only. Text-only providers are never
 * treated as image generators; callers must show a clear unavailable state.
 */
export function visualGenerationConfigured() {
  return Boolean(process.env.GOOGLE_AI_API_KEY);
}

export async function generateVisualCreative(params: {
  prompt: string;
  aspectRatio: "1:1" | "4:5" | "9:16" | "16:9" | "3:4";
  referenceImage?: { buffer: Buffer; mediaType: string };
}): Promise<GeneratedVisual | null> {
  const gemini = ensureGemini();
  if (!gemini) return null;
  try {
    const contents: any = params.referenceImage
      ? [
          { inlineData: { data: params.referenceImage.buffer.toString("base64"), mimeType: params.referenceImage.mediaType } },
          { text: params.prompt },
        ]
      : params.prompt;
    const response: any = await gemini.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents,
      config: { responseModalities: ["IMAGE", "TEXT"], imageConfig: { aspectRatio: params.aspectRatio } },
    });
    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((part: any) => part.inlineData?.data && /^image\/(png|jpeg)$/.test(part.inlineData.mimeType || ""));
    if (!imagePart) return null;
    return {
      buffer: Buffer.from(imagePart.inlineData.data, "base64"),
      mimeType: imagePart.inlineData.mimeType === "image/jpeg" ? "image/jpeg" : "image/png",
    };
  } catch (err) {
    console.error("Visual creative generation failed:", err);
    return null;
  }
}

export async function generateVideoStoryboard(prompt: string): Promise<string | null> {
  const result = await runPrompt(`Create a practical short-form video storyboard for a jewellery brand. Return only a concise numbered sequence with shot, camera/motion, on-screen text (only if supplied facts support it), and duration for each shot. Do not invent product specifications, prices, offers, customer testimonials or claims. Include a final CTA only if one is supplied.\n\nCreative brief:\n${prompt}`);
  return result?.trim() || null;
}


/** Produces a concise spoken narration grounded only in verified campaign facts. */
export async function generateVideoVoiceoverScript(prompt: string, language = "English"): Promise<string | null> {
  const result = await runPrompt(`Write a natural 20–35 second spoken voiceover in ${language} for a premium jewellery brand video. Use only the supplied verified facts. Do not invent metal, stone, origin, price, warranty, certification, availability, discounts or testimonials. Avoid unsupported superlatives. Return only narration text, no stage directions.\n\nBrief:\n${prompt}`);
  return result?.trim() || null;
}

/** YouTube metadata follows search intent: useful title, human description and relevant tags, without keyword stuffing. */
export async function generateYouTubeMetadata(prompt: string): Promise<{ title: string; description: string; tags: string[] } | null> {
  const result = await runPrompt(`Create YouTube SEO metadata for a jewellery brand video using only verified facts. Return valid JSON with title (max 95 characters), description (80–250 words, natural search language, include a clear CTA only if supplied), and tags (8–15 relevant phrases, no misleading terms). No invented specifications, prices, offers or claims.\n\nBrief:\n${prompt}`);
  if (!result) return null;
  try {
    const parsed = JSON.parse(result.replace(/^```json\s*/i,"").replace(/\s*```$/,""));
    if (typeof parsed.title !== "string" || typeof parsed.description !== "string" || !Array.isArray(parsed.tags)) return null;
    return { title: parsed.title.slice(0,100), description: parsed.description.slice(0,5000), tags: parsed.tags.filter((x:any)=>typeof x==="string").slice(0,20) };
  } catch { return null; }
}


export type YouTubeGrowthInsight = { category:string; title:string; rationale:string; suggestedAction:string; priority:"HIGH"|"MEDIUM"|"LOW" };
export async function generateYouTubeGrowthInsights(input:string):Promise<YouTubeGrowthInsight[]>{
  const result=await runPrompt(`Act as a YouTube audience growth analyst for a premium jewellery brand. Analyse only the supplied channel/video analytics. Do not invent causes, benchmarks, audience demographics, sales attribution or certainty. Separate observed evidence from hypotheses. Return ONLY JSON: {"recommendations":[{"category":"RETENTION|DISCOVERY|THUMBNAIL|CONTENT|SHORTS|CONVERSION","title":"short title","rationale":"evidence-led explanation","suggestedAction":"specific testable next step","priority":"HIGH|MEDIUM|LOW"}]}. Return at most 6 recommendations. Prefer testable experiments, do not recommend clickbait or misleading thumbnails. If sample size is too small, explicitly say more data is needed and suggest a measurement action.\n\nAnalytics:\n${input.slice(0,18000)}`);
  if(!result)return [];
  try{const parsed=JSON.parse(result.replace(/^```json\s*/i,"").replace(/\s*```$/,""));if(!Array.isArray(parsed.recommendations))return [];
    return parsed.recommendations.slice(0,6).filter((x:any)=>x&&typeof x.title==="string"&&typeof x.rationale==="string"&&typeof x.suggestedAction==="string").map((x:any)=>({category:["RETENTION","DISCOVERY","THUMBNAIL","CONTENT","SHORTS","CONVERSION"].includes(x.category)?x.category:"CONTENT",title:x.title.slice(0,140),rationale:x.rationale.slice(0,1200),suggestedAction:x.suggestedAction.slice(0,1200),priority:["HIGH","MEDIUM","LOW"].includes(x.priority)?x.priority:"MEDIUM"}));
  }catch{return [];}
}


export type YouTubeExperimentIdea = { name:string; hypothesis:string; experimentType:"TITLE"|"THUMBNAIL"|"HOOK"|"FORMAT"|"SHORTS_VS_LONGFORM"|"CTA"; primaryMetric:"VIEWS"|"WATCH_TIME"|"AVERAGE_VIEW_PERCENTAGE"|"CTR"|"SUBSCRIBER_GROWTH"|"LINK_CLICKS"; variants:{label:string;title?:string}[] };
export async function generateYouTubeExperimentIdeas(input:string):Promise<YouTubeExperimentIdea[]>{
 const result=await runPrompt(`You are a careful YouTube experimentation strategist for a premium jewellery brand. Use only the supplied analytics. Return ONLY JSON: {"experiments":[{"name":"short experiment name","hypothesis":"testable evidence-linked hypothesis","experimentType":"TITLE|THUMBNAIL|HOOK|FORMAT|SHORTS_VS_LONGFORM|CTA","primaryMetric":"VIEWS|WATCH_TIME|AVERAGE_VIEW_PERCENTAGE|CTR|SUBSCRIBER_GROWTH|LINK_CLICKS","variants":[{"label":"A","title":"specific treatment description"},{"label":"B","title":"specific treatment description"}]}]}. Return at most 3 practical experiments, each with exactly two distinct variants and one primary metric. Change one variable per experiment. Never invent performance numbers, claim statistical significance or promise growth. Avoid clickbait and misleading product claims. If evidence is insufficient, return an empty experiments array and explain in no experiment.\n\nAnalytics and current tests:\n${input.slice(0,14000)}`);
 if(!result)return [];
 try{const parsed=JSON.parse(result.replace(/^```json\s*/i,"").replace(/\s*```$/,""));if(!Array.isArray(parsed.experiments))return [];
  return parsed.experiments.slice(0,3).flatMap((x:any)=>{if(!x||typeof x.name!=="string"||typeof x.hypothesis!=="string"||!Array.isArray(x.variants)||x.variants.length!==2)return [];const types=["TITLE","THUMBNAIL","HOOK","FORMAT","SHORTS_VS_LONGFORM","CTA"],metrics=["VIEWS","WATCH_TIME","AVERAGE_VIEW_PERCENTAGE","CTR","SUBSCRIBER_GROWTH","LINK_CLICKS"];if(!types.includes(x.experimentType)||!metrics.includes(x.primaryMetric))return [];const variants=x.variants.filter((v:any)=>v&&typeof v.label==="string"&&typeof v.title==="string").map((v:any)=>({label:v.label.slice(0,60),title:v.title.slice(0,160)}));if(variants.length!==2)return [];return [{name:x.name.slice(0,120),hypothesis:x.hypothesis.slice(0,1000),experimentType:x.experimentType,primaryMetric:x.primaryMetric,variants}];});
 }catch{return [];}
}


export type CrossPlatformContentVariant={platform:"INSTAGRAM"|"FACEBOOK"|"PINTEREST"|"TELEGRAM"|"BLUESKY"|"TIKTOK"|"WHATSAPP_STATUS"|"GOOGLE_BUSINESS"|"YOUTUBE";title:string;caption:string;hashtags:string[];callToAction:string;formatNotes:string};
export async function adaptContentForPlatforms(input:string,platforms:string[]):Promise<CrossPlatformContentVariant[]>{
 const allowed=["INSTAGRAM","FACEBOOK","PINTEREST","TELEGRAM","BLUESKY","TIKTOK","WHATSAPP_STATUS","GOOGLE_BUSINESS","YOUTUBE"];
 const targets=platforms.filter(x=>allowed.includes(x)).slice(0,9);if(!targets.length)return [];
 const result=await runPrompt(`You are Baza Group's senior luxury jewellery content editor. Adapt the supplied approved source creative for each requested platform. Preserve factual product details, prices, material and offer conditions exactly; do not invent stock, guarantees, prices, links or product claims. Use each platform's natural length and format. Return ONLY JSON {"variants":[{"platform":"INSTAGRAM","title":"...","caption":"...","hashtags":["..."],"callToAction":"...","formatNotes":"..."}]}. Return exactly one variant per requested platform, only using requested platform enum values. Hashtags must be plain words without #. No emojis overload, no misleading clickbait.\n\nRequested platforms: ${targets.join(", ")}\nSource creative and brand voice:\n${input.slice(0,10000)}`);
 if(!result)return [];
 try{const parsed=JSON.parse(result.replace(/^```json\s*/i,"").replace(/\s*```$/,""));if(!Array.isArray(parsed.variants))return [];
 return parsed.variants.filter((v:any)=>v&&targets.includes(v.platform)&&typeof v.title==="string"&&typeof v.caption==="string").slice(0,9).map((v:any)=>({platform:v.platform,title:v.title.slice(0,180),caption:v.caption.slice(0,4000),hashtags:Array.isArray(v.hashtags)?v.hashtags.filter((h:any)=>typeof h==="string").slice(0,20).map((h:string)=>h.replace(/^#/,"").slice(0,50)):[],callToAction:typeof v.callToAction==="string"?v.callToAction.slice(0,300):"",formatNotes:typeof v.formatNotes==="string"?v.formatNotes.slice(0,500):""}));
 }catch{return [];}
}
export async function analyseCrossPlatformPerformance(input:string):Promise<{title:string;rationale:string;suggestedAction:string;confidenceLabel:"LOW"|"MEDIUM"|"HIGH";platform:string|null}[]>{
 const result=await runPrompt(`You are an evidence-led growth analyst. Analyse only the supplied cross-platform performance snapshots and ERP verified attribution. Return ONLY JSON {"recommendations":[{"title":"...","rationale":"...","suggestedAction":"...","confidenceLabel":"LOW|MEDIUM|HIGH","platform":"INSTAGRAM|FACEBOOK|PINTEREST|TELEGRAM|BLUESKY|TIKTOK|WHATSAPP_STATUS|GOOGLE_BUSINESS|YOUTUBE or null"}]}. Return at most five specific recommendations. Explicitly distinguish engagement, clicks, attributed revenue and gross profit. Never infer causation, statistical significance or missing values. Account for different currencies separately; never sum across currencies. If samples are small or data manual/incomplete, lower confidence.\n\nEvidence:\n${input.slice(0,14000)}`);
 if(!result)return [];
 try{const parsed=JSON.parse(result.replace(/^```json\s*/i,"").replace(/\s*```$/,""));if(!Array.isArray(parsed.recommendations))return [];
 const allowedPlatforms=["INSTAGRAM","FACEBOOK","PINTEREST","TELEGRAM","BLUESKY","TIKTOK","WHATSAPP_STATUS","GOOGLE_BUSINESS","YOUTUBE"];return parsed.recommendations.slice(0,5).filter((x:any)=>x&&typeof x.title==="string"&&typeof x.rationale==="string"&&typeof x.suggestedAction==="string"&&["LOW","MEDIUM","HIGH"].includes(x.confidenceLabel)).map((x:any)=>({title:x.title.slice(0,180),rationale:x.rationale.slice(0,1000),suggestedAction:x.suggestedAction.slice(0,1000),confidenceLabel:x.confidenceLabel,platform:typeof x.platform==="string"&&allowedPlatforms.includes(x.platform)?x.platform:null}));
 }catch{return [];}
}
