import { create } from 'zustand';

import type { AiReportSurface } from '@/data/models';

/**
 * What the person is reporting: an assistant answer (its text is on screen already) or a
 * document (its text is read from the content query when the report is sent).
 */
export type AiReportTarget =
  | { surface: 'assistant'; ref: string; text: string }
  | { surface: Exclude<AiReportSurface, 'assistant'>; ref: string; title: string };

type AiReportState = {
  target: AiReportTarget | null;
  openReport: (target: AiReportTarget) => void;
  closeReport: () => void;
};

/** The one report sheet (`AiReportHost`), opened from any AI output (toreview §306). */
export const useAiReportStore = create<AiReportState>((set) => ({
  target: null,
  openReport: (target) => set({ target }),
  closeReport: () => set({ target: null }),
}));
