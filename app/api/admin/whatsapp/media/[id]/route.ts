import { getAdminSession } from "@/lib/auth";
import { getMessage, readMedia } from "@/lib/whatsapp/store";

// Photos and slips customers sent. Slips show bank details, so only a signed-in
// person at Crown can open them.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAdminSession())) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const message = await getMessage(decodeURIComponent(id));
  if (!message?.mediaPath) return new Response("Not saved yet. WhatsApp keeps the file for a short while only.", { status: 404 });
  const data = await readMedia(message.mediaPath);
  if (!data) return new Response("Not found.", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": message.mimeType || "application/octet-stream",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
