import { NextResponse } from "next/server";
import { getLiveAccess } from "@/lib/live/permissions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const liveId = typeof body?.liveId === "string" ? body.liveId.trim() : "";
    const messageId = typeof body?.messageId === "string" ? body.messageId.trim() : "";

    if (!liveId || !messageId || messageId.length > 160) {
      return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
    }

    const access = await getLiveAccess(liveId);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    if (!access.canManageGuests || access.live.status !== "live") {
      return NextResponse.json(
        { error: "Seuls l'hôte et les modérateurs peuvent supprimer un commentaire." },
        { status: 403 }
      );
    }

    const channel = access.admin.channel(`live-chat-${liveId}`);
    const result = await channel.send({
      type: "broadcast",
      event: "delete_message",
      payload: { messageId, deletedBy: access.user.id },
    });
    await access.admin.removeChannel(channel);

    if (result !== "ok") {
      console.error("Broadcast suppression commentaire:", result);
      return NextResponse.json(
        { error: "La suppression n'a pas pu être diffusée aux spectateurs." },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true, messageId });
  } catch (error) {
    console.error("DELETE live comment:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression du commentaire." },
      { status: 500 }
    );
  }
}
