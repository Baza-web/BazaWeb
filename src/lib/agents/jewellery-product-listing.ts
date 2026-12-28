import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

export const productListingSchema=z.object({
 title:z.string().min(3).max(120),
 descriptionHtml:z.string().min(30).max(5000),
 productType:z.string().min(2).max(80),
 tags:z.array(z.string().min(2).max(40)).max(20),
 seoTitle:z.string().min(3).max(70),
 seoDescription:z.string().min(20).max(320),
 imageAlt:z.string().min(5).max(250),
 productHighlights:z.array(z.string().min(5).max(180)).max(8),
 missingFacts:z.array(z.string().max(180)).max(15),
});
export type ProductListingDraft=z.infer<typeof productListingSchema>;
export function sanitizeProductDescriptionHtml(html:string):string {
 const withoutActive=html.replace(/<(script|style|iframe|object|svg|math)\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>/gi,"");
 return withoutActive
  .replace(/<(?!\\/?(?:p|strong|em|ul|ol|li|br|b|i)\\b)[^>]*>/gi,"")
  .replace(/<(\\/?)(p|strong|em|ul|ol|li|br|b|i)\\b[^>]*>/gi,(_m,slash,tag)=>"<"+slash+tag.toLowerCase()+">")
  .replace(/\\s+on[a-z]+\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)/gi,"")
  .replace(/javascript:/gi,"");
}

export class ProductListingAIError extends Error {}
export async function generateProductListing(input:{brand:string;visualBrief:string;visualStyle:string;designConcept:string;facts:Record<string,string>}):Promise<{listing:ProductListingDraft;provider:"anthropic"|"gemini"}>{
 const prompt=`Create a Shopify product listing draft for a premium jewellery brand. Return ONLY valid JSON matching this schema:
 {"title":"...","descriptionHtml":"...","productType":"...","tags":["..."],"seoTitle":"...","seoDescription":"...","imageAlt":"...","productHighlights":["..."],"recommendedCollections":["..."],"missingFacts":["..."]}
 BRAND: ${input.brand}
 APPROVED VISUAL BRIEF: ${input.visualBrief}
 VISUAL STYLE: ${input.visualStyle}
 DESIGN CONCEPT: ${input.designConcept}
 CONFIRMED PRODUCT FACTS (the only source of factual claims): ${JSON.stringify(input.facts)}
 RULES:
 - For Silver Boutique, say Material: 925 Silver only if confirmed by supplied facts; do not invent alloy, stones, dimensions, weight, origin, treatment, warranty, plating or manufacturing details.
 - Do not invent prices, availability, stock, SKU, delivery times, certifications or care claims.
 - Any unknown commercial/specification detail must appear in missingFacts, not be guessed.
 - Write refined luxury copy, one concise HTML paragraph plus optional factual bullet list.
 - Include product type and useful natural search terms without keyword stuffing.
 - Return HTML only in descriptionHtml, no markdown.
 - Suggest collection names as recommendations only; do not claim that a Shopify collection exists or assign products to collections.\n - Tags should be concise product/category/style terms, not unsupported gemstone claims.`;
 let raw:string|undefined,provider:"anthropic"|"gemini";
 if(process.env.ANTHROPIC_API_KEY){provider="anthropic";const client=new Anthropic({apiKey:process.env.ANTHROPIC_API_KEY});const response=await client.messages.create({model:"claude-sonnet-5-5",max_tokens:2200,messages:[{role:"user",content:prompt}]});raw=response.content.find(p=>p.type==="text")?.text;}
 else if(process.env.GOOGLE_AI_API_KEY){provider="gemini";const client=new GoogleGenAI({apiKey:process.env.GOOGLE_AI_API_KEY});const response=await client.models.generateContent({model:"gemini-3.8-flash",config:{responseMimeType:"application/json"},contents:prompt});raw=response.text;}
 else throw new ProductListingAIError("AI is not configured. Add ANTHROPIC_API_KEY or GOOGLE_AI_API_KEY.");
 if(!raw?.trim())throw new ProductListingAIError("The AI provider returned an empty product listing.");
 const match=raw.match(/\{[\s\S]*\}/);const parsed=JSON.parse(match?match[0]:raw);
 const listing=productListingSchema.parse(parsed); listing.descriptionHtml=sanitizeProductDescriptionHtml(listing.descriptionHtml); return {listing,provider};
}
