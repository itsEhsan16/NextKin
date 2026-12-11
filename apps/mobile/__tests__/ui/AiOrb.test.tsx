import { act, render, screen } from '@testing-library/react-native';

const { AiOrb } = jest.requireActual<typeof import('@/ui/AiOrb')>('@/ui/AiOrb');

describe('AiOrb', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('draws the orb at its size and keeps drawing frames', async () => {
    await render(<AiOrb size={170} state="writing" label="Writing your resume" />);
    const orb = screen.getByLabelText('Writing your resume');
    expect(orb).toHaveStyle({ width: 170, height: 170 });
    // A few animation frames run without throwing (the engine computes each one).
    await act(() => jest.advanceTimersByTimeAsync(100));
    expect(screen.getByLabelText('Writing your resume')).toBeTruthy();
  });

  it('is hidden from screen readers without a label', async () => {
    await render(<AiOrb size={40} />);
    expect(screen.queryByRole('image')).toBeNull();
  });
});
