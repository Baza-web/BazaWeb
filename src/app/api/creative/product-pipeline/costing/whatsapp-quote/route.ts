import {NextResponse} from "next/server";
// Phase 2N replaces direct WhatsApp price messages with a tracked secure quote
// and customer acceptance. Use POST /api/creative/product-pipeline/quotes.
export async function POST(){return NextResponse.json({error:"Direct quotation sending is retired. Create a secure customer quotation through the WhatsApp Sales Centre."},{status:410})}
