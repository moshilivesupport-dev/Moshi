import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
export const dynamic="force-dynamic";
export async function POST(request:Request){
 try{
  const client=await createClient();const {data:{user}}=await client.auth.getUser();
  if(!user)return NextResponse.json({error:"Authentification requise."},{status:401});
  const body=await request.json();const promotionId=String(body.promotionId||"");const eventType=String(body.eventType||"");
  if(!promotionId||!["view","click","like"].includes(eventType))return NextResponse.json({error:"Événement invalide."},{status:400});
  const admin=createAdminClient();
  const {data:campaign,error:campaignError}=await admin.from("video_promotions").select("id,status,starts_at,ends_at").eq("id",promotionId).maybeSingle();
  if(campaignError)throw campaignError;
  const now=Date.now();
  if(!campaign||campaign.status!=="active"||!campaign.starts_at||!campaign.ends_at||new Date(campaign.starts_at).getTime()>now||new Date(campaign.ends_at).getTime()<now)return NextResponse.json({error:"Campagne inactive."},{status:409});
  const {error}=await admin.from("video_promotion_events").insert({promotion_id:promotionId,event_type:eventType,viewer_id:user.id});
  if(error&&error.code!=="23505")throw error;
  return NextResponse.json({success:true});
 }catch(error){console.error("Événement promotion:",error);return NextResponse.json({error:"Impossible d'enregistrer cet événement."},{status:500});}
}
