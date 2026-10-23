import "server-only";

import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServiceClient } from "@/lib/supabase/admin";
import type { WaConversation, WaDelivery, WaMessage } from "@/lib/whatsapp/types";

// Chats live apart from the shop snapshot, so a page of the house book never
// pulls every message. Locally they are kept in data/whatsapp.json; on
// Supabase in wa_conversations and wa_messages, written with the service key
// because the webhook has nobody signed in behind it.

type FileShape = { conversations: WaConversation[]; messages: WaMessage[] };

const filePath = path.join(process.cwd(), "data", "whatsapp.json");
const mediaDir = path.join(process.cwd(), "data", "whatsapp-media");
let queue: Promise<unknown> = Promise.resolve();

function locked<T>(task: () => Promise<T>) {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function readStore(): Promise<FileShape> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as FileShape;
  } catch {
    return { conversations: [], messages: [] };
  }
}

async function writeStore(store: FileShape) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(store, null, 2), "utf8");
}

export async function getConversation(id: string): Promise<WaConversation | null> {
  if (!isSupabaseConfigured()) return (await readStore()).conversations.find((item) => item.id === id) || null;
  const { data, error } = await createServiceClient().from("wa_conversations").select("doc").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.doc as WaConversation) || null;
}

export async function listConversations(): Promise<WaConversation[]> {
  if (!isSupabaseConfigured()) {
    return (await readStore()).conversations.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }
  const { data, error } = await createServiceClient().from("wa_conversations").select("doc").order("last_message_at", { ascending: false }).limit(300);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.doc as WaConversation);
}

export async function attentionCount() {
  if (!isSupabaseConfigured()) return (await readStore()).conversations.filter((item) => item.attention).length;
  const { count, error } = await createServiceClient().from("wa_conversations").select("id", { count: "exact", head: true }).eq("attention", true);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function saveConversation(conversation: WaConversation) {
  if (!isSupabaseConfigured()) {
    await locked(async () => {
      const store = await readStore();
      const index = store.conversations.findIndex((item) => item.id === conversation.id);
      if (index >= 0) store.conversations[index] = conversation;
      else store.conversations.push(conversation);
      await writeStore(store);
    });
    return;
  }
  const { error } = await createServiceClient()
    .from("wa_conversations")
    .upsert({ id: conversation.id, attention: Boolean(conversation.attention), last_message_at: conversation.lastMessageAt, doc: conversation });
  if (error) throw new Error(error.message);
}

// Read, change, and save one conversation, creating it the first time a number writes.
export async function updateConversation(id: string, change: (current: WaConversation) => WaConversation) {
  const now = new Date().toISOString();
  const current = (await getConversation(id)) || {
    id,
    name: "",
    lastInboundAt: null,
    lastMessageAt: now,
    lastPreview: "",
    botPausedUntil: null,
    attention: null,
    createdAt: now,
  };
  const next = change(current);
  await saveConversation(next);
  return next;
}

// Oldest first, the last `limit` messages.
export async function listMessages(conversationId: string, limit = 60): Promise<WaMessage[]> {
  if (!isSupabaseConfigured()) {
    return (await readStore()).messages
      .filter((message) => message.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-limit);
  }
  const { data, error } = await createServiceClient()
    .from("wa_messages")
    .select("doc")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => row.doc as WaMessage).reverse();
}

export async function getMessage(id: string): Promise<WaMessage | null> {
  if (!isSupabaseConfigured()) return (await readStore()).messages.find((item) => item.id === id) || null;
  const { data, error } = await createServiceClient().from("wa_messages").select("doc").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.doc as WaMessage) || null;
}

// False when the message is already stored: Meta retries webhooks, and a
// retry must not be answered twice.
export async function addMessage(message: WaMessage): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    return locked(async () => {
      const store = await readStore();
      if (store.messages.some((item) => item.id === message.id)) return false;
      store.messages.push(message);
      await writeStore(store);
      return true;
    });
  }
  const { error } = await createServiceClient()
    .from("wa_messages")
    .insert({ id: message.id, conversation_id: message.conversationId, created_at: message.createdAt, doc: message });
  if (error?.code === "23505") return false;
  if (error) throw new Error(error.message);
  return true;
}

export async function patchMessage(id: string, patch: Partial<Pick<WaMessage, "delivery" | "error" | "mediaPath" | "mimeType">>) {
  if (!isSupabaseConfigured()) {
    await locked(async () => {
      const store = await readStore();
      store.messages = store.messages.map((item) => (item.id === id ? { ...item, ...patch } : item));
      await writeStore(store);
    });
    return;
  }
  const current = await getMessage(id);
  if (!current) return;
  const { error } = await createServiceClient().from("wa_messages").update({ doc: { ...current, ...patch } }).eq("id", id);
  if (error) throw new Error(error.message);
}

export function setDelivery(id: string, delivery: WaDelivery, error: string) {
  return patchMessage(id, { delivery, error });
}

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "audio/ogg": "ogg",
};

export async function saveMedia(messageId: string, data: ArrayBuffer, mimeType: string) {
  const name = `${messageId.replace(/[^\w.-]/g, "_")}.${extensions[mimeType.split(";")[0]] || "bin"}`;
  if (!isSupabaseConfigured()) {
    await mkdir(mediaDir, { recursive: true });
    await writeFile(path.join(mediaDir, name), Buffer.from(data));
    return name;
  }
  const { error } = await createServiceClient().storage.from("whatsapp").upload(name, data, { contentType: mimeType, upsert: true });
  if (error) throw new Error(error.message);
  return name;
}

export async function readMedia(name: string): Promise<Buffer | null> {
  if (!/^[\w.-]+$/.test(name)) return null;
  if (!isSupabaseConfigured()) {
    return readFile(path.join(mediaDir, name)).catch(() => null);
  }
  const { data, error } = await createServiceClient().storage.from("whatsapp").download(name);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}
