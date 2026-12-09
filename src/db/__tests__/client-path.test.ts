/** @jest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDb } from '../client';

// Synthetic data only. Asserts how a DB URL is treated, not the data stored.

afterEach(() => {
  jest.restoreAllMocks();
});

describe('createDb URL handling', () => {
  it('creates no directory for an in-memory URL', async () => {
    const mkdir = jest.spyOn(fs, 'mkdirSync');
    await createDb(':memory:');
    await createDb('file::memory:');
    expect(mkdir).not.toHaveBeenCalled();
  });

  it('treats a real file path that merely ends in file::memory: as a file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'client-path-'));
    const mkdir = jest.spyOn(fs, 'mkdirSync');
    await createDb(`file:${path.join(dir, 'file::memory:')}`);
    expect(mkdir).toHaveBeenCalledWith(dir, { recursive: true });
  });

  it('exposes every table through the schema on the drizzle handle', async () => {
    const db = await createDb(':memory:');
    expect(Object.keys(db._.fullSchema)).toEqual(
      expect.arrayContaining(['coachThread', 'planSlot'])
    );
  });
});
