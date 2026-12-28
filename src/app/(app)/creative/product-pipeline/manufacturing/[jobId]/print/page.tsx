import {notFound} from "next/navigation";
import {db} from "@/lib/db";
import {requireSessionOrRedirect} from "@/lib/auth";
import {canManageRepairs} from "@/lib/rbac";
import {PrintManufacturingSheetButton} from "./print-button";
export default async function ManufacturingPrintPage({params}:{params:Promise<{jobId:string}>}){
 const s=await requireSessionOrRedirect();const {jobId}=await params;
 const job=await db.manufacturingJob.findFirst({where:{id:jobId,businessId:s.businessId},include:{order:true,assignedStaff:{select:{name:true}},productDraft:{include:{brand:{select:{name:true}}}}}});
 if(!job||(!canManageRepairs(s.roles)&&job.assignedStaffId!==s.staffId))notFound();
 const spec=job.specSnapshot as Record<string,unknown>,materials=job.estimatedMaterials as Record<string,unknown>;
 const facts=(spec.confirmedFacts??{}) as Record<string,string>;
 const image=typeof spec.designImageUrl==="string"?spec.designImageUrl:null;
 return <main className="mx-auto max-w-4xl space-y-4 p-4 print:max-w-none print:p-0">
 <div className="flex items-center justify-between print:hidden"><p className="text-sm text-stone-500">A4 workshop specification sheet</p><PrintManufacturingSheetButton/></div>
 <article className="manufacturing-sheet space-y-5 border border-stone-300 bg-white p-8 text-black print:border-0 print:p-0">
 <header className="flex items-start justify-between border-b border-stone-400 pb-4"><div><p className="text-xs uppercase tracking-widest">Baza · Jewellery Workshop</p><h1 className="mt-2 text-2xl font-semibold">{String(spec.productTitle??job.order.productOrService)}</h1><p className="mt-1 text-sm">{job.productDraft.brand.name} · {job.order.orderNumber}</p></div><div className="text-right text-xs"><p>Workshop status: {job.status.replaceAll("_"," ")}</p><p>Quantity: {String(spec.quantity??job.order.quantity??1)}</p><p>Due: {job.order.originalDeadline.toLocaleDateString()}</p><p>Craftsman: {job.assignedStaff.name}</p></div></header>
 <div className="grid grid-cols-2 gap-6">
 <section className="space-y-2"><h2 className="font-semibold">Approved design reference</h2>{image?<img src={image} alt="Approved jewellery design reference" className="max-h-72 w-full object-contain"/>:<p className="text-sm">No image reference available.</p>}<p className="text-xs">Style: {String(spec.designStyle??"Not recorded")}</p><p className="text-xs">{String(spec.designBrief??"")}</p></section>
 <section className="space-y-3"><h2 className="font-semibold">Confirmed specifications</h2><dl className="grid grid-cols-2 gap-2 text-sm">{Object.entries(facts).filter(([,v])=>v).map(([k,v])=><div key={k} className="border-b border-stone-200 pb-1"><dt className="text-xs capitalize text-stone-500">{k.replaceAll("_"," ")}</dt><dd>{v}</dd></div>)}</dl><h2 className="pt-2 font-semibold">Workshop estimates</h2><dl className="space-y-1 text-sm"><div>Metal: {String(materials.metalType??"Not entered")} · Purity: {String(materials.metalPurity??"Not entered")}</div><div>Metal weight: {String(materials.metalWeightG??"Not entered")} g</div><div>Gemstone: {String(materials.gemstoneType??"Not entered")} · {String(materials.gemstoneCarat??"Not entered")} ct</div><div>Labour: {String(materials.labourHours??"Not entered")} hours</div></dl><p className="text-xs text-stone-500">Estimates are staff-entered planning values. Verify actual material use during production.</p></section></div>
 <section className="space-y-2 border-t border-stone-300 pt-4"><h2 className="font-semibold">Craftsman verification before production</h2><ul className="list-disc space-y-1 pl-5 text-sm"><li>Verify exact dimensions and tolerances against approved customer requirements.</li><li>Confirm metal type, purity, weight, gemstone identity, size and setting method.</li><li>Check structural integrity, joints, clasp and manufacturability.</li><li>Confirm finishing, polishing, engraving and plating requirements.</li><li>Escalate any ambiguity for customer/design approval before proceeding.</li></ul><p className="text-xs font-semibold">This sheet is a concept specification and reference, not a CAD file, engineering drawing or certified manufacturing instruction.</p></section>
 <section className="border-t border-stone-300 pt-4"><h2 className="mb-2 font-semibold">Final quality control</h2><div className="grid grid-cols-2 gap-2 text-xs">{(job.qcChecklist as Array<{label:string;checked:boolean}>).map(v=><div key={v.label} className="flex gap-2"><span>{v.checked?"☑":"☐"}</span>{v.label}</div>)}</div><div className="mt-8 grid grid-cols-2 gap-10 text-xs"><div className="border-t border-black pt-2">Craftsman signature / date</div><div className="border-t border-black pt-2">QC approval / date</div></div></section>
 <footer className="border-t border-stone-300 pt-2 text-center text-[10px]">Internal workshop document · {job.order.orderNumber} · Generated {new Date().toLocaleString()}</footer>
 </article>
 <style>{'@page{size:A4;margin:14mm}@media print{body{background:white!important}.manufacturing-sheet{font-size:11px;box-shadow:none!important}}'}</style>
 </main>;
}
