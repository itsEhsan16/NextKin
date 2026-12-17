import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider, type Metrics } from 'react-native-safe-area-context';

import type { AssistantMessage } from '@/data/models';
import { createQueryClient } from '@/data/queries';
import { mockStore, resetMockRepos } from '@/data/repos';
import { AI_REPORT_TITLE, AiReportHost, useAiReportStore } from '@/features/aiReport';
import { MessageBubble } from '@/features/assistant/components/MessageBubble';

const metrics: Metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const shown = { includeHiddenElements: true } as const;
const settle = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

const answer: AssistantMessage = {
  id: 'msg_report_1',
  role: 'assistant',
  text: 'Lead with **impact**: numbers first.',
  createdAt: '2026-12-17T00:00:00.000Z',
  status: 'complete',
};

let client: QueryClient | null = null;

/**
 * Play's AI-generated content policy (toreview §306): an answer is reported from the answer
 * itself, in one tap and one choice, and the report carries the text the person saw.
 */
describe('Reporting AI content', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetMockRepos();
    useAiReportStore.setState({ target: null });
  });

  afterEach(async () => {
    await act(() => jest.runOnlyPendingTimersAsync());
    await cleanup();
    client?.clear();
    jest.useRealTimers();
  });

  it('files an assistant answer as an ai_report ticket with its text', async () => {
    client = createQueryClient();
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <QueryClientProvider client={client}>
          <MessageBubble message={answer} />
          <AiReportHost />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );

    await act(async () => fireEvent.press(screen.getByLabelText('Report answer', shown)));
    expect(useAiReportStore.getState().target).toEqual({
      surface: 'assistant',
      ref: 'msg_report_1',
      text: 'Lead with impact: numbers first.',
    });
    expect(screen.getByText(AI_REPORT_TITLE, shown)).toBeOnTheScreen();

    const before = mockStore.state.tickets.length;
    await act(async () => fireEvent.press(screen.getByText('False or made up', shown)));
    await settle(1500);

    expect(useAiReportStore.getState().target).toBeNull();
    expect(mockStore.state.tickets.length).toBe(before + 1);
    const ticket = mockStore.state.tickets[0];
    expect(ticket?.topic).toBe('ai_report');
    expect(ticket?.message).toContain('Reason: False or made up');
    expect(ticket?.message).toContain('Assistant answer (msg_report_1)');
    expect(ticket?.message).toContain('Lead with impact: numbers first.');
  });
});
