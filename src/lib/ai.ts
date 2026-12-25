import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI, Modality } from "@google/genai";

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

/**
 * Mockup image generation is Gemini-only (Anthropic has no image generation
 * API), so it's gated on GOOGLE_AI_API_KEY specifically — independent of
 * activeProvider()'s text-extraction fallback order. A business running on
 * ANTHROPIC_API_KEY alone still needs this key set for mockups specifically;
 * every other AI feature in this file is unaffected either way.
 */
export function imageGenConfigured() {
  return Boolean(process.env.GOOGLE_AI_API_KEY);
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

export type DesignRequestIntent =
  | { isDesignRequest: false }
  | {
      isDesignRequest: true;
      customerName: string | null;
      engravingText: string | null;
      metal: string | null;
      styleNotes: string | null;
    };

const DESIGN_REQUEST_PROMPT = `You are reading a WhatsApp message sent BY A CUSTOMER to a jewelry business, to decide whether they are asking for a custom name necklace / engraved pendant and want to see a mockup of the design BEFORE placing an order — not a general question, not a finished-order confirmation, not a complaint, not an existing-order update. Reply with ONLY a JSON object, no other text:

{
  "isDesignRequest": <true only if the customer is clearly asking to design/see a custom name or engraved piece (phrases like "mockup", "design", "how would it look", "can you make my name", "engrave", or a clear description of a custom piece idea); false for anything else, including a plain request to buy an existing/catalog item>,
  "customerName": <the name they want engraved/featured on the piece, exactly as written, or null if not given>,
  "engravingText": <any other exact wording they want engraved (a date, a short phrase) besides the name itself, or null>,
  "metal": <a metal/finish they mentioned (e.g. "gold", "rose gold", "silver"), or null if not mentioned>,
  "styleNotes": <a short plain-English summary of any other style/idea details they gave (font style, pendant shape, chain length, a reference they described), or null>
}

If isDesignRequest is false, reply with {"isDesignRequest": false, "customerName": null, "engravingText": null, "metal": null, "styleNotes": null}.`;

function parseDesignRequestIntent(text: string): DesignRequestIntent {
  try {
    const match = text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(match ? match[0] : text);
    if (parsed.isDesignRequest !== true) return { isDesignRequest: false };
    return {
      isDesignRequest: true,
      customerName: typeof parsed.customerName === "string" ? parsed.customerName : null,
      engravingText: typeof parsed.engravingText === "string" ? parsed.engravingText : null,
      metal: typeof parsed.metal === "string" ? parsed.metal : null,
      styleNotes: typeof parsed.styleNotes === "string" ? parsed.styleNotes : null,
    };
  } catch {
    return { isDesignRequest: false };
  }
}

/**
 * Classifies an inbound WhatsApp message from a CUSTOMER (never a verified
 * staff sender — resolveSenderStaff in the webhook route checks ORDER_UPDATE
 * intent for staff senders and never reaches this classifier for them) as a
 * custom name-necklace/mockup request or not. Returns {isDesignRequest:
 * false} if AI isn't configured, so callers fall back to the existing
 * NEW_ORDER extraction path rather than blocking on this.
 */
export async function classifyDesignRequestIntent(text: string): Promise<DesignRequestIntent> {
  try {
    const response = await runPrompt(`${DESIGN_REQUEST_PROMPT}\n\nMessage:\n${text}`);
    if (response === null) return { isDesignRequest: false };
    return parseDesignRequestIntent(response);
  } catch (err) {
    console.error("AI design-request intent classification failed:", err);
    return { isDesignRequest: false };
  }
}

const MOCKUP_IMAGE_MODEL = process.env.GOOGLE_AI_IMAGE_MODEL || "gemini-3.1-flash-image";

export type MockupRequest = {
  customerName: string | null;
  engravingText: string | null;
  metal: string | null;
  styleNotes: string | null;
  /** An image the customer sent alongside their request (a reference/inspiration photo), if any. */
  referenceImage?: { buffer: Buffer; mimeType: string };
};

/**
 * Generates a studio-style product mockup photo of a custom name
 * necklace/pendant from a customer's described idea, using Gemini's image
 * model ("Nano Banana") — reuses GOOGLE_AI_API_KEY, the same key already
 * used for the Gemini text fallback above, so there's nothing extra to
 * configure if that's already set for receipt/order scanning. Returns null
 * if imageGenConfigured() is false or the call fails — callers leave the
 * request on the review queue for a staff member to design by hand, same
 * graceful-degrade pattern as every other AI feature in this file. The
 * returned image is NEVER sent to the customer by this function — see the
 * WhatsAppOrderKind.DESIGN_REQUEST doc comment in prisma/schema.prisma.
 */
export async function generateNecklaceMockup(req: MockupRequest): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const gemini = ensureGemini();
  if (!gemini) return null;

  const details: string[] = [];
  if (req.customerName) details.push(`Engrave/feature the name "${req.customerName}" prominently and legibly on the pendant.`);
  if (req.engravingText) details.push(`Also include this exact engraved text: "${req.engravingText}".`);
  details.push(`Metal/finish: ${req.metal ?? "polished gold (customer didn't specify a metal — use a warm, premium gold finish)"}.`);
  if (req.styleNotes) details.push(`Other style notes from the customer: ${req.styleNotes}.`);

  const prompt = `Studio product photograph of a custom-made name necklace/pendant for a jewelry retail business, on a plain soft-grey seamless background, soft three-point studio lighting, shallow depth of field, shot like a premium e-commerce product photo. ${details.join(" ")} Spell any engraved text EXACTLY as given, in a clean elegant script or block font matching fine jewelry engraving. Do not add any other text, logo, or watermark to the image.`;

  try {
    const contents: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [{ text: prompt }];
    if (req.referenceImage) {
      contents.unshift({ inlineData: { data: req.referenceImage.buffer.toString("base64"), mimeType: req.referenceImage.mimeType } });
    }

    const response = await gemini.models.generateContent({
      model: MOCKUP_IMAGE_MODEL,
      contents,
      config: {
        responseModalities: [Modality.TEXT, Modality.IMAGE],
        imageConfig: { aspectRatio: "1:1", imageSize: "1K" },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((p) => p.inlineData?.data);
    if (!imagePart?.inlineData?.data) return null;
    return { buffer: Buffer.from(imagePart.inlineData.data, "base64"), mimeType: imagePart.inlineData.mimeType ?? "image/png" };
  } catch (err) {
    console.error("AI necklace mockup generation failed:", err);
    return null;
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
