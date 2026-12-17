import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PERSISTENCE_ASKED_KEY,
  protectStorageOnce,
} from './storagePersistence';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
};
let store = memory();
beforeEach(() => {
  store = memory();
});

describe('proteção do armazenamento', () => {
  it('pede uma vez só, mesmo com recusa do navegador', async () => {
    const manager = {
      persisted: vi.fn(async () => false),
      persist: vi.fn(async () => false),
    };
    expect(await protectStorageOnce(manager, store)).toBe(true);
    expect(await protectStorageOnce(manager, store)).toBe(false);
    expect(manager.persist).toHaveBeenCalledTimes(1);
    expect(store.getItem(PERSISTENCE_ASKED_KEY)).toBeTruthy();
  });

  it('não pede quando já está protegido', async () => {
    const manager = {
      persisted: async () => true,
      persist: vi.fn(async () => true),
    };
    expect(await protectStorageOnce(manager, store)).toBe(false);
    expect(manager.persist).not.toHaveBeenCalled();
  });

  it('navegador sem suporte ou com erro não quebra o app', async () => {
    expect(await protectStorageOnce({}, store)).toBe(false);
    expect(
      await protectStorageOnce(
        {
          persisted: async () => {
            throw new Error('bloqueado');
          },
          persist: async () => true,
        },
        store,
      ),
    ).toBe(false);
  });
});
