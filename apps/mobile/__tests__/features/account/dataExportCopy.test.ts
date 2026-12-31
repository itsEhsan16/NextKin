import type { DataExportStatus } from '@/data/models';
import {
  dataExportBlock,
  dataExportExpiryLine,
  dataExportFileLine,
} from '@/features/account/dataExportCopy';

const NOW = new Date('2026-09-06T09:00:00.000Z');

const status = (over: Partial<DataExportStatus> = {}): DataExportStatus => ({
  status: 'idle',
  ...over,
});

describe('dataExportCopy — the four export states (V2 §8.5)', () => {
  it('gives each state its own block, and never a delivery time the data layer does not honour', () => {
    expect(dataExportBlock(status({ status: 'idle' })).cta).toBe('Request export');
    expect(dataExportBlock(status({ status: 'preparing' })).cta).toBe('Preparing');
    expect(dataExportBlock(status({ status: 'ready' })).cta).toBe('Download export');
    expect(dataExportBlock(status({ status: 'failed' })).cta).toBe('Try again');

    // The spec's own wording, and the only time claim anywhere on the screen.
    expect(dataExportBlock(status({ status: 'preparing' })).body).toContain(
      'Usually under a minute',
    );
  });

  it('shows a failure its own reason rather than a generic one', () => {
    const withReason = dataExportBlock(
      status({ status: 'failed', error: 'The archive timed out.' }),
    );
    expect(withReason.body).toBe('The archive timed out.');

    // A blank reason is no reason: the generic body stands rather than an empty line.
    expect(dataExportBlock(status({ status: 'failed', error: '   ' })).body).toBe(
      dataExportBlock(status({ status: 'failed' })).body,
    );
  });

  it('quotes the file name and size the export itself reported, and nothing it did not', () => {
    expect(
      dataExportFileLine(status({ fileName: 'nextkin-export.zip', sizeLabel: '4.2 MB' })),
    ).toBe('nextkin-export.zip · 4.2 MB');
    // No size reported means no size printed — not "0 MB".
    expect(dataExportFileLine(status({ fileName: 'nextkin-export.zip' }))).toBe(
      'nextkin-export.zip',
    );
    expect(dataExportFileLine(status())).toBeUndefined();
  });

  it('states the expiry only when the export gave one', () => {
    const line = dataExportExpiryLine(status({ expiresAt: '2026-09-13T09:00:00.000Z' }), NOW);
    expect(line).toMatch(/^This copy expires on .+\.$/);
    // Never an invented window.
    expect(dataExportExpiryLine(status(), NOW)).toBeUndefined();
  });
});
