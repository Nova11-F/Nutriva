import { useEffect, useRef, useState } from "react";
import { Eraser, Sparkles } from "lucide-react";
import Header from "../../../components/navigation/Header";
import Button from "../../../components/ui/Button";
import Spinner from "../../../components/ui/Spinner";
import ChatBubble from "./ChatBubble";
import ChatInput from "./ChatInput";
import TypingIndicator from "./TypingIndicator";
import { useFetch } from "../../../hooks/useFetch";
import { useToast } from "../../../hooks/useToast";
import { assistantService } from "../../../services/assistantService";
import { aiClient, isAiServiceConfigured } from "../../../services/aiClient";
import { suggestedQuestions } from "../../../data/chatMessages";
import { motion, AnimatePresence } from "motion/react";
import Reveal from "../../../components/Reveal";

const PREWARM_TTL_MS = 2 * 60 * 1000;
let lastPrewarmAt = 0;

export default function AssistantChat({ child }) {
  const { showToast } = useToast();
  const { data: history, loading } = useFetch(
    () => assistantService.getHistory(child.id),
    [child.id],
  );

  const [extra, setExtra] = useState([]);
  const [cleared, setCleared] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const bottomRef = useRef(null);

  const messages = cleared ? extra : [...(history ?? []), ...extra];

  // Bangunkan backend serverless diam-diam saat halaman chat dibuka agar tidak cold start saat user kirim pesan
  useEffect(() => {
    const now = Date.now();
    if (isAiServiceConfigured() && now - lastPrewarmAt > PREWARM_TTL_MS) {
      lastPrewarmAt = now;
      aiClient.health().catch(() => {});
    }
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, sending]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || sendingRef.current) return;
    sendingRef.current = true;

    const now = Date.now();
    const priorMessages = messages;
    setExtra((prev) => [
      ...prev,
      { id: now, role: "user", text, createdAt: new Date(now).toISOString() },
    ]);
    setDraft("");
    setSending(true);

    try {
      const reply = await assistantService.sendMessage(
        child,
        text,
        priorMessages,
      );
      setExtra((prev) => [...prev, reply]);
      if (reply.persistence !== "database") showToast(reply.persistence === "partial"
        ? "Jawaban hanya tampil sementara; sebagian riwayat tersimpan di Supabase. Periksa kembali setelah refresh."
        : "Percakapan hanya tampil sementara dan belum tersimpan di Supabase.", "error");
      if (reply.degraded)
        showToast(
          "Asisten sedang terbatas, jawaban yang ditampilkan adalah jawaban aman.",
          "info",
        );
    } catch (err) {
      // pesan tidak tersimpan di server: tandai gagal dan kembalikan teks ke input
      setExtra((prev) =>
        prev.map((m) => (m.id === now ? { ...m, failed: true } : m)),
      );
      setDraft(text);
      showToast(err.message || "Pesan gagal dikirim", "error");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const handleClear = async () => {
    if (sendingRef.current) return;
    if (!window.confirm("Hapus seluruh percakapan?")) return;
    if (!history?.length && extra.length > 0 && extra.every((message) => message.persistence !== "database")) {
      setCleared(true);
      setExtra([]);
      showToast("Percakapan sementara dibersihkan dari tampilan.", "info");
      return;
    }
    try {
      await assistantService.clearHistory(child.id);
      setCleared(true);
      setExtra([]);
      showToast("Percakapan dihapus", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  };

  return (
    <>
      <Header variant="ai" />

      <Reveal variant="slide-up">
        <div className="mx-4 flex h-[calc(100dvh-11rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-surface shadow-sm xl:h-[calc(100dvh-8rem)]">
          <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex size-9 items-center justify-center rounded-full bg-soft text-primary">
                <Sparkles size={18} />
              </div>
              <div>
                <p className="text-sm font-semibold text-text">AI Nutriva</p>
                <p className="text-[11px] text-gray-500">
                  Menjawab untuk {child.name}
                </p>
              </div>
            </div>
            {messages.length > 0 && (
              <Button
                size="sm"
                disabled={sending}
                variant="ghost"
                onClick={handleClear}
                className="flex items-center gap-1"
              >
                <Eraser size={14} />{" "}
                <span className="hidden md:inline">Hapus chat</span>
              </Button>
            )}
          </div>

          <div
            className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            {loading && <Spinner center label="Memuat percakapan..." />}

            {!loading && (
              <AnimatePresence initial={false}>
                {messages.length === 0 && (
                  <motion.div
                    key="welcome-message"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.35 }}
                  >
                    <ChatBubble
                      role="bot"
                      text={`Halo Ayah dan Bunda! Saya asisten AI Nutriva. Silakan tanyakan seputar nutrisi dan tumbuh kembang ${child.name}. Pilih salah satu pertanyaan di bawah, atau tulis pertanyaan Anda sendiri.`}
                    />
                  </motion.div>
                )}

                {messages.map((m) => (
                  <ChatBubble key={m.id} {...m} />
                ))}

                {sending && (
                  <motion.div
                    key="typing-indicator"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -5 }}
                    transition={{ duration: 0.25 }}
                  >
                    <TypingIndicator />
                  </motion.div>
                )}
              </AnimatePresence>
            )}
            <div ref={bottomRef} />
          </div>

            <ChatInput
              value={draft}
              onChange={setDraft}
              onSend={handleSend}
              disabled={sending}
              suggestions={suggestedQuestions}
            />
        </div>
      </Reveal>
    </>
  );
}
