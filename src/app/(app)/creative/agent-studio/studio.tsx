"use client";
import { useState } from "react";

type Result = { provider: "anthropic" | "gemini"; result: {
  briefSummary: string; missingInformation: string[];
  concepts: Array<{ name:string; designRationale:string; silhouette:string; personalization:string; material:string; finish:string; stones:string; dimensions:{proposed:string;confirmed:string}; constructionNotes:string[]; feasibilityFlags:string[]; complexity:"LOW"|"MEDIUM"|"HIGH"; customerDescription:string; reviewStatus:"NEEDS_REVIEW" }>;
  productionBrief: { knownSpecifications:string[]; proposedSpecifications:string[]; openQuestions:string[]; qualityChecklist:string[] };
  disclaimer:string;
}};

const inputClass = "input w-full";
const labelClass = "label mb-1 block";
export function JewelleryDesignStudio() {
  const [jewelleryType,setJewelleryType]=useState("NECKLACE"),[occasion,setOccasion]=useState(""),[recipient,setRecipient]=useState(""),[inspiration,setInspiration]=useState(""),[personalizationText,setPersonalizationText]=useState(""),[preferredFinish,setPreferredFinish]=useState("UNDECIDED"),[budgetLkr,setBudgetLkr]=useState(""),[targetDimensions,setTargetDimensions]=useState(""),[stonePreference,setStonePreference]=useState(""),[deadline,setDeadline]=useState(""),[constraints,setConstraints]=useState("");
  const [result,setResult]=useState<Result|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false);
  async function generate(){
    setLoading(true);setError("");setResult(null);
    try {
      const response=await fetch("/api/creative/agent-studio/jewellery-design",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jewelleryType,occasion,recipient,inspiration,personalizationText,preferredFinish,...(budgetLkr.trim()?{budgetLkr:Number(budgetLkr)}:{}),targetDimensions,stonePreference,deadline,constraints})});
      const data=await response.json();if(!response.ok)throw new Error(data.error??"Unable to generate concepts.");setResult(data as Result);
    } catch(e){setError(e instanceof Error?e.message:"Something went wrong. Please retry.");} finally{setLoading(false);}
  }
  return <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.9fr)]">
    <section className="card space-y-5">
      <div><h2 className="section-title">Design brief</h2><p className="mt-1 text-xs text-stone-500">Unknown details can remain blank. The agent will identify what is still needed.</p></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className={labelClass}>Jewellery type</label><select className={inputClass} value={jewelleryType} onChange={e=>setJewelleryType(e.target.value)}>{["NECKLACE","PENDANT","RING","BRACELET","BANGLE","EARRINGS","OTHER"].map(v=><option key={v} value={v}>{v.charAt(0)+v.slice(1).toLowerCase()}</option>)}</select></div>
        <div><label className={labelClass}>Occasion</label><input className={inputClass} value={occasion} onChange={e=>setOccasion(e.target.value)} placeholder="Birthday, anniversary, wedding..." /></div>
        <div><label className={labelClass}>Recipient</label><input className={inputClass} value={recipient} onChange={e=>setRecipient(e.target.value)} placeholder="Who is this for?" /></div>
        <div><label className={labelClass}>Personalization text</label><input className={inputClass} value={personalizationText} onChange={e=>setPersonalizationText(e.target.value)} placeholder="Name, initials, date..." /></div>
        <div><label className={labelClass}>Preferred finish</label><select className={inputClass} value={preferredFinish} onChange={e=>setPreferredFinish(e.target.value)}><option value="UNDECIDED">Not decided</option><option value="SILVER">Natural silver</option><option value="YELLOW_GOLD_PLATED">Yellow-gold plated</option><option value="ROSE_GOLD_PLATED">Rose-gold plated</option></select></div>
        <div><label className={labelClass}>Target budget (LKR)</label><input className={inputClass} type="number" min="1" value={budgetLkr} onChange={e=>setBudgetLkr(e.target.value)} placeholder="Optional" /></div>
        <div><label className={labelClass}>Target dimensions</label><input className={inputClass} value={targetDimensions} onChange={e=>setTargetDimensions(e.target.value)} placeholder="e.g. pendant around 2.5 cm" /></div>
        <div><label className={labelClass}>Stone preference</label><input className={inputClass} value={stonePreference} onChange={e=>setStonePreference(e.target.value)} placeholder="Moonstone, birthstone, none..." /></div>
        <div className="sm:col-span-2"><label className={labelClass}>Inspiration and design idea</label><textarea className={inputClass+" min-h-28"} value={inspiration} onChange={e=>setInspiration(e.target.value)} placeholder="Describe the shape, symbol, style, reference or story..." /></div>
        <div><label className={labelClass}>Required date</label><input className={inputClass} value={deadline} onChange={e=>setDeadline(e.target.value)} placeholder="Customer's requested date (not a promise)" /></div>
        <div><label className={labelClass}>Other constraints</label><input className={inputClass} value={constraints} onChange={e=>setConstraints(e.target.value)} placeholder="Comfort, chain, lettering, special requests..." /></div>
      </div>
      {error&&<div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      <button type="button" onClick={generate} disabled={loading} className="btn-primary w-full disabled:opacity-60">{loading?"Developing design concepts…":"Generate jewellery concepts"}</button>
      <p className="text-xs text-stone-400">Provider credentials remain server-side. This tool does not publish products or create manufacturing orders.</p>
    </section>
    <section className="space-y-4">
      {!result&&<div className="card flex min-h-64 flex-col items-center justify-center text-center"><div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-stone-100 text-xl">✦</div><h2 className="font-semibold text-ink-900">Concept workspace</h2><p className="mt-1 max-w-xs text-sm text-stone-500">Concepts, feasibility flags and jeweller review notes will appear here.</p></div>}
      {result&&<>
        <div className="card space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="section-title">Design results</h2><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">Needs jeweller review</span></div><p className="text-sm text-stone-600">{result.result.briefSummary}</p><p className="text-xs text-stone-400">Generated with {result.provider==="anthropic"?"Claude":"Gemini"}</p></div>
        {result.result.missingInformation.length>0&&<div className="card"><h3 className="font-semibold">Information still needed</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-600">{result.result.missingInformation.map((v,i)=><li key={i}>{v}</li>)}</ul></div>}
        {result.result.concepts.map((c,i)=><article className="card space-y-3" key={c.name+i}><div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wider text-stone-400">Concept {i+1}</p><h3 className="text-lg font-semibold text-ink-900">{c.name}</h3></div><span className="rounded-full bg-stone-100 px-2 py-1 text-xs">{c.complexity} complexity</span></div><p className="text-sm text-stone-600">{c.designRationale}</p><div className="grid grid-cols-2 gap-3 text-sm">{[["Material",c.material],["Finish",c.finish],["Personalization",c.personalization||"Not specified"],["Stones",c.stones||"Not specified"]].map(([k,v])=><div key={k}><p className="text-xs text-stone-400">{k}</p><p>{v}</p></div>)}</div><div><p className="text-xs text-stone-400">Silhouette</p><p className="text-sm">{c.silhouette}</p></div><div><p className="text-xs text-stone-400">Dimensions</p><p className="text-sm">Proposed: {c.dimensions.proposed} · Confirmed: {c.dimensions.confirmed||"None"}</p></div>{c.constructionNotes.length>0&&<div><p className="text-xs font-medium">Construction notes</p><ul className="list-disc pl-5 text-sm text-stone-600">{c.constructionNotes.map((v,j)=><li key={j}>{v}</li>)}</ul></div>}{c.feasibilityFlags.length>0&&<div className="rounded-lg bg-amber-50 p-3"><p className="text-xs font-semibold text-amber-900">Jeweller feasibility checks</p><ul className="mt-1 list-disc pl-5 text-sm text-amber-900">{c.feasibilityFlags.map((v,j)=><li key={j}>{v}</li>)}</ul></div>}<div><p className="text-xs text-stone-400">Customer-facing description draft</p><p className="text-sm">{c.customerDescription}</p></div></article>)}
        <div className="card space-y-3"><h3 className="font-semibold">Production review brief</h3>{(["knownSpecifications","proposedSpecifications","openQuestions","qualityChecklist"] as const).map(key=><div key={key}><p className="text-xs font-semibold uppercase tracking-wide text-stone-400">{({knownSpecifications:"Known specifications",proposedSpecifications:"Proposed specifications",openQuestions:"Open questions",qualityChecklist:"Quality checklist"})[key]}</p><ul className="mt-1 list-disc pl-5 text-sm text-stone-600">{result.result.productionBrief[key].map((v,i)=><li key={i}>{v}</li>)}</ul></div>)}<p className="border-t border-stone-100 pt-3 text-xs text-stone-500">{result.result.disclaimer}</p></div>
      </>}
    </section>
  </div>;
}
