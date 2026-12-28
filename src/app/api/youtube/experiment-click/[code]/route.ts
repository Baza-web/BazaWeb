import {NextResponse} from "next/server";
import {db} from "@/lib/db";
export async function GET(_request:Request,{params}:{params:Promise<{code:string}>}){
 try{
  const {code}=await params;
  if(!/^[a-f0-9]{32}$/.test(code))return NextResponse.json({error:"Invalid tracking link."},{status:404});
  const variant=await db.youTubeContentExperimentVariant.findUnique({where:{trackingCode:code},select:{id:true,destinationUrl:true,experiment:{select:{status:true}}}});
  if(!variant||!variant.destinationUrl||variant.experiment.status==="DRAFT")return NextResponse.json({error:"Tracking link unavailable."},{status:404});
  const destination=new URL(variant.destinationUrl);
  if(destination.protocol!=="https:")return NextResponse.json({error:"Invalid destination."},{status:400});
  await db.youTubeContentExperimentVariant.update({where:{id:variant.id},data:{clickCount:{increment:1}}});
  return NextResponse.redirect(destination.toString(),302);
 }catch{return NextResponse.json({error:"Unable to open tracking link."},{status:500});}
}
