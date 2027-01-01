import { create } from 'zustand';

/**
 * The pop-ups the app raises by itself over a tab (an offer, the profile question). One at a time:
 * each claims the floor before opening and lets go when it closes, so two never stack.
 */
export type TabPrompt = 'offer' | 'resume-sync';

type TabPromptState = {
  showing: TabPrompt | null;
  /** True when the floor is free (or already yours); then it is taken. */
  claim: (prompt: TabPrompt) => boolean;
  release: (prompt: TabPrompt) => void;
};

export const useTabPrompt = create<TabPromptState>((set, get) => ({
  showing: null,
  claim: (prompt) => {
    const { showing } = get();
    if (showing !== null && showing !== prompt) return false;
    set({ showing: prompt });
    return true;
  },
  release: (prompt) => {
    if (get().showing === prompt) set({ showing: null });
  },
}));

/** A tab's own page: never a pushed screen, where the person is busy with something. */
export const TAB_PATHS: readonly string[] = ['/', '/jobs', '/resumes'];
