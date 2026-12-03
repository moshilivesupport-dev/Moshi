import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export async function PATCH(request:Request,context:{params:Promise<{id:string}>}){
 try{
  const {id}=await context.params;
  const client=await createClient();
  const {data:{user},error:authError}=await client.auth.getUser();
  if(authError||!user)return NextResponse.json({error:"Authentification requise."},{status:401});
  const body=await request.json();
  if(!Array.isArray(body.segments)||body.segments.length>500)return NextResponse.json({error:"Sous-titres invalides."},{status:400});
  const segments=body.segments.map((segment:unknown)=>{
   if(!segment||typeof segment!=="object")throw new Error("Segment invalide.");
   const item=segment as {start?:unknown;end?:unknown;text?:unknown};
   const start=Number(item.start),end=Number(item.end),text=String(item.text||"").replace(/[<>]/g,"").trim().slice(0,300);
   if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||!text)throw new Error("Chaque sous-titre doit avoir un temps de début, de fin et un texte valide.");
   return {start,end,text};
  });
  const admin=createAdminClient();
  const {data:video,error:videoError}=await admin.from("videos").select("id,user_id,duration_seconds").eq("id",id).maybeSingle();
  if(videoError)throw videoError;
  if(!video||video.user_id!==user.id)return NextResponse.json({error:"Tu ne peux modifier que tes propres vidéos."},{status:403});
  if(segments.some((s:{end:number})=>video.duration_seconds&&s.end>Number(video.duration_seconds)+1))return NextResponse.json({error:"Un sous-titre dépasse la durée de la vidéo."},{status:400});
  const {error:updateError}=await admin.from("videos").update({subtitle_segments:segments,updated_at:new Date().toISOString()}).eq("id",id).eq("user_id",user.id);
  if(updateError)throw updateError;
  return NextResponse.json({success:true,segments});
 }catch(error){console.error("Mise à jour des sous-titres:",error);return NextResponse.json({error:error instanceof Error?error.message:"Impossible d'enregistrer les sous-titres."},{status:400});}
}
