import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

const requestSchema=z.object({
  brand:z.string().trim().min(2).max(100),
  storeUrl:z.string().url().max(500).optional().or(z.literal("")),
  category:z.string().trim().min(2).max(120),
  audience:z.string().trim().max(500).optional(),
  occasion:z.string().trim().max(300).optional(),
  goals:z.string().trim().max(1000).optional(),
  existingCollections:z.array(z.string().trim().max(100)).max(100).default([]),
  productContext:z.string().trim().max(2500).optional(),
});
const resultSchema=z.object({
  researchSummary:z.string().min(20).max(3000),
  audienceInsights:z.array(z.string().max(500)).max(8),
  collectionIdeas:z.array(z.object({
    title:z.string().min(2).max(100),
    handleSuggestion:z.string().regex(/^[a-z0-9-]+$/),
    positioning:z.string().min(10).max(700),
    targetAudience:z.string().max(400),
    productCriteria:z.array(z.string().max(300)).max(10),
    merchandisingStory:z.string().max(700),
    seoTitle:z.string().max(160),
    metaDescription:z.string().max(320),
    keywords:z.array(z.string().max(80)).max(15),
    differentiation:z.string().max(500),
    confidence:z.enum(["HIGH","MEDIUM","LOW"]),
    evidenceNeeded:z.array(z.string().max(300)).max(8),
  })).min(1).max(6),
  risksAndGaps:z.array(z.string().max(500)).max(10),
  nextResearchSteps:z.array(z.string().max(400)).max(10),
});
export type CollectionResearchInput=z.infer<typeof requestSchema>;
export type CollectionResearchResult=z.infer<typeof resultSchema>;

export async function brainstormBrandCollections(input:unknown):Promise<{result:CollectionResearchResult;provider:"anthropic"|"gemini"}>{
 const data=requestSchema.parse(input);
 const system=`You are Baza Boutique's senior ecommerce collection strategist and research analyst. Your job is to propose customer-useful Shopify collections under the requested brand, not generic blog topics.
Rules:
- Distinguish confirmed facts supplied by the user from hypotheses and research gaps. You do not have live web browsing in this task; never claim to have checked competitors, search volume, trends, inventory or market data unless present in supplied context. Label strategy as hypotheses to validate.
- Create collections that help shoppers discover products by intent, recipient, occasion, style, material or personalization.
- Avoid near-duplicate collections and overlap with the existing collection names supplied.
- Collection names should be concise and customer-facing. SEO copy must be natural, not keyword-stuffed.
- For Silver Boutique, use handcrafted 925 sterling silver as the material baseline; customization and yellow-gold/rose-gold plating are options only where relevant. Never invent stone details, product availability, prices, warranties or lead times.
- Suggest inclusion/exclusion criteria so products can be assigned consistently.
- Return only JSON matching the schema. Confidence indicates strategic confidence, not verified market evidence.`;
 const prompt="Plan Shopify collections for this brand using the following brief. Return up to 6 distinct collection proposals in JSON.\n"+JSON.stringify(data);
 let raw="",provider:"anthropic"|"gemini";
 if(process.env.ANTHROPIC_API_KEY){provider="anthropic";const c=new Anthropic({apiKey:process.env.ANTHROPIC_API_KEY});const r=await c.messages.create({model:"claude-sonnet-5-5",max_tokens:3500,system,messages:[{role:"user",content:prompt}]});raw=r.content.find(x=>x.type==="text")?.text??"";}
 else if(process.env.GOOGLE_AI_API_KEY){provider="gemini";const c=new GoogleGenAI({apiKey:process.env.GOOGLE_AI_API_KEY});const r=await c.models.generateContent({model:"gemini-3.8-flash",config:{systemInstruction:system,responseMimeType:"application/json"},contents:prompt});raw=r.text??"";}
 else throw new Error("AI is not configured. Add ANTHROPIC_API_KEY or GOOGLE_AI_API_KEY on the server.");
 const clean=raw.trim().replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,"");
 let parsed:unknown;try{parsed=JSON.parse(clean);}catch{throw new Error("Collection strategist returned unreadable output. Please retry.");}
 return {result:resultSchema.parse(parsed),provider};
}
