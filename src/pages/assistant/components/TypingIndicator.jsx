import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Sparkles } from "lucide-react";

const STATUS_MESSAGES = [
  "Menyiapkan jawaban gizi...",
  "Menghubungkan ke server AI...",
  "Masih memproses, mohon tunggu sebentar...",
];

export default function TypingIndicator() {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const t1 = setTimeout(() => setStage(1), 3500);
    const t2 = setTimeout(() => setStage(2), 10000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -5 }}
      transition={{ duration: 0.25 }}
      className="flex items-end gap-2"
      role="status"
      aria-label="Asisten sedang mengetik"
    >
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-soft text-primary">
        <Sparkles size={16} />
      </div>

      <div className="flex items-center gap-2.5 rounded-2xl rounded-bl-sm border border-gray-200 bg-surface px-4 py-2.5">
        <div className="flex gap-1">
          {[0, 150, 300].map((d) => (
            <span
              key={d}
              className="size-2 animate-bounce rounded-full bg-gray-400"
              style={{ animationDelay: `${d}ms` }}
            />
          ))}
        </div>
        <span className="text-xs font-medium text-gray-500">
          {STATUS_MESSAGES[stage]}
        </span>
      </div>
    </motion.div>
  );
}