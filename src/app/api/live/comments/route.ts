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

    const { data: target, error: targetError } = await access.admin
      .from("live_messages")
      .select("id,user_id")
      .eq("id", messageId)
      .eq("live_id", liveId)
      .maybeSingle();

    if (targetError) {
      console.error("Lecture commentaire à supprimer :", targetError);
      return NextResponse.json({ error: "Impossible de vérifier ce commentaire." }, { status: 500 });
    }
    if (!target) {
      return NextResponse.json({ error: "Ce commentaire n'existe plus." }, { status: 404 });
    }

    // Un modérateur ne peut jamais supprimer le commentaire de l'hôte
    // ni celui d'un autre modérateur. L'hôte conserve le contrôle complet.
    if (!access.isHost) {
      const { data: authorRole, error: roleError } = await access.admin
        .from("live_moderators")
        .select("id")
        .eq("live_id", liveId)
        .eq("host_id", access.live.host_id)
        .eq("moderator_id", target.user_id)
        .maybeSingle();

      if (roleError) {
        console.error("Vérification du rôle de l'auteur :", roleError);
        return NextResponse.json({ error: "Impossible de vérifier les droits sur ce commentaire." }, { status: 500 });
      }

      if (target.user_id === access.live.host_id || authorRole) {
        return NextResponse.json(
          { error: "Un modérateur ne peut pas supprimer le commentaire de l'hôte ou d'un autre modérateur." },
          { status: 403 }
        );
      }
    }

    const { data: deleted, error: deleteError } = await access.admin
      .from("live_messages")
      .delete()
      .eq("id", messageId)
      .eq("live_id", liveId)
      .select("id")
      .maybeSingle();

    if (deleteError) {
      console.error("Suppression commentaire live :", deleteError);
      return NextResponse.json({ error: "La suppression du commentaire a échoué." }, { status: 500 });
    }
    if (!deleted) {
      return NextResponse.json({ error: "Ce commentaire a déjà été supprimé." }, { status: 404 });
    }

    // Le DELETE en base garantit la suppression durable. Le broadcast informe
    // immédiatement les clients déjà connectés (l'historique ne le rechargera plus).
    const channel = access.admin.channel(`live-chat-${liveId}`);
    const result = await channel.send({
      type: "broadcast",
      event: "delete_message",
      payload: { messageId, deletedBy: access.user.id },
    });
    await access.admin.removeChannel(channel);

    if (result !== "ok") {
      // La suppression est déjà effective en base; le prochain rechargement
      // sera correct même si le signal instantané échoue.
      console.warn("Broadcast suppression commentaire non confirmé :", result);
    }

    return NextResponse.json({ success: true, messageId, realtimeNotified: result === "ok" });
  } catch (error) {
    console.error("DELETE live comment:", error);
    return NextResponse.json(
      { error: "Erreur lors de la suppression du commentaire." },
      { status: 500 }
    );
  }
}
