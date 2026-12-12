import { create } from 'zustand';

type HomeState = {
  /**
   * TAILOR 00c: the job link found on the clipboard, kept after the dialog closes so it still has
   * its words during the exit. 'reading' while the host reads it, 'open' while asked, then
   * 'closed' — once per link, whatever the answer.
   */
  copiedLink: string | null;
  copiedLinkPhase: 'reading' | 'open' | 'closed';
  foundCopiedLink: (url: string) => void;
  openCopiedLink: () => void;
  closeCopiedLink: () => void;
  /** Home lost focus before the link was read: drop it rather than open over another tab. */
  dropPendingCopiedLink: () => void;
};

/** Home's cross-component state. Its dialog is hosted over the tab bar, not in the screen. */
export const useHomeStore = create<HomeState>((set) => ({
  copiedLink: null,
  copiedLinkPhase: 'closed',
  foundCopiedLink: (url) => set({ copiedLink: url, copiedLinkPhase: 'reading' }),
  openCopiedLink: () => set({ copiedLinkPhase: 'open' }),
  closeCopiedLink: () => set({ copiedLinkPhase: 'closed' }),
  dropPendingCopiedLink: () =>
    set((state) =>
      state.copiedLinkPhase === 'reading' ? { copiedLink: null, copiedLinkPhase: 'closed' } : state,
    ),
}));
