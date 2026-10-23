"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearAttentionAction, sendReplyAction, setBotPausedAction } from "@/app/actions/whatsapp";

// Pulls new messages in while the page is open, so a reply on the phone or
// from the assistant shows up without reloading.
export function LiveRefresh({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [router, seconds]);
  return null;
}

export function ReplyBox({ conversationId, windowOpen }: { conversationId: string; windowOpen: boolean }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!windowOpen) {
    return (
      <p className="border border-line bg-white p-4 text-sm text-muted">
        It is more than 24 hours since this customer wrote, so WhatsApp will not deliver a typed reply. When they write again you can answer here.
      </p>
    );
  }
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const result = await sendReplyAction(conversationId, text);
          if ("error" in result && typeof result.error === "string") setMessage(result.error);
          else {
            setText("");
            setMessage("Sent. The assistant is paused in this chat for 12 hours.");
            router.refresh();
          }
        });
      }}
    >
      <textarea
        className="field min-h-24"
        value={text}
        placeholder="Reply as Crown"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn-ink" disabled={pending || !text.trim()}>
          {pending ? "Sending" : "Send"}
        </button>
        {message ? <p className="text-sm">{message}</p> : null}
      </div>
    </form>
  );
}

export function ChatControls({ conversationId, paused, attention }: { conversationId: string; paused: boolean; attention: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (task: () => Promise<unknown>) =>
    start(async () => {
      await task();
      router.refresh();
    });
  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" className="btn-line" disabled={pending} onClick={() => run(() => setBotPausedAction(conversationId, !paused))}>
        {paused ? "Let the assistant answer again" : "Pause the assistant here"}
      </button>
      {attention ? (
        <button type="button" className="btn-line" disabled={pending} onClick={() => run(() => clearAttentionAction(conversationId))}>
          Mark as handled
        </button>
      ) : null}
    </div>
  );
}
