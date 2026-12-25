import fs from 'node:fs/promises';
import path from 'node:path';
import type { Platform } from '@droply/contracts';
import { hashLicenseKey, maskLicenseKey } from './crypto.js';

export interface OAuthTransactionRecord {
  id: string;
  platform: Platform;
  desktopState: string;
  desktopCodeChallenge: string;
  providerState: string;
  providerCodeVerifier?: string;
  redirectMode: 'deep_link' | 'loopback' | 'web_callback' | 'windows_callback';
  webOrigin?: string;
  loopbackPort?: number;
  expiresAt: number;
  consumedAt?: number;
}

export interface HandoffRecord {
  code: string;
  transactionId: string;
  platform: Platform;
  desktopState: string;
  desktopCodeChallenge: string;
  encryptedBundle: string;
  webOrigin?: string;
  expiresAt: number;
  consumedAt?: number;
}

export interface LicenseDeviceRecord {
  deviceId: string;
  deviceName: string;
  activatedAt: number;
  lastSeenAt: number;
}

export interface StoredLicenseRecord {
  licenseHash: string;
  maskedKey: string;
  plan: string;
  status: 'active' | 'expired' | 'revoked';
  maxDevices: number;
  expiresAt: number | null;
  devices: LicenseDeviceRecord[];
}

interface PersistedState {
  licenses: Record<string, StoredLicenseRecord>;
}

export class ServerStore {
  private transactions = new Map<string, OAuthTransactionRecord>();
  private transactionsByProviderState = new Map<string, string>();
  private handoffs = new Map<string, HandoffRecord>();
  private licenses = new Map<string, StoredLicenseRecord>();
  private licenseMutex: Promise<void> = Promise.resolve();

  constructor(
    private readonly dataFilePath: string | null,
    demoKeys: string[]
  ) {
    for (const key of demoKeys) {
      const hash = hashLicenseKey(key);
      this.licenses.set(hash, {
        licenseHash: hash,
        maskedKey: maskLicenseKey(key),
        plan: 'Droply Lifetime Creator',
        status: 'active',
        maxDevices: 2,
        expiresAt: null,
        devices: []
      });
    }
  }

  async init(): Promise<void> {
    if (!this.dataFilePath) return;
    try {
      const raw = await fs.readFile(this.dataFilePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedState;
      for (const [hash, record] of Object.entries(parsed.licenses ?? {})) {
        this.licenses.set(hash, record);
      }
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code !== 'ENOENT') throw err;
    }
  }

  private async persist(): Promise<void> {
    if (!this.dataFilePath) return;
    const dir = path.dirname(this.dataFilePath);
    await fs.mkdir(dir, { recursive: true });
    const snapshot: PersistedState = {
      licenses: Object.fromEntries(this.licenses.entries())
    };
    const tmpPath = `${this.dataFilePath}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
    await fs.rename(tmpPath, this.dataFilePath);
  }

  async withLicenseLock<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const prev = this.licenseMutex;
    this.licenseMutex = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  saveTransaction(tx: OAuthTransactionRecord): void {
    this.cleanupExpired();
    this.transactions.set(tx.id, tx);
    this.transactionsByProviderState.set(tx.providerState, tx.id);
  }

  consumeTransactionByProviderState(providerState: string): OAuthTransactionRecord | null {
    this.cleanupExpired();
    const id = this.transactionsByProviderState.get(providerState);
    if (!id) return null;
    const tx = this.transactions.get(id);
    if (!tx || tx.consumedAt || Date.now() > tx.expiresAt) return null;
    tx.consumedAt = Date.now();
    this.transactionsByProviderState.delete(providerState);
    return tx;
  }

  saveHandoff(record: HandoffRecord): void {
    this.cleanupExpired();
    this.handoffs.set(record.code, record);
  }

  getHandoff(code: string): HandoffRecord | null {
    this.cleanupExpired();
    const record = this.handoffs.get(code);
    if (!record || record.consumedAt || Date.now() > record.expiresAt) return null;
    return record;
  }

  consumeHandoff(code: string): void {
    const record = this.handoffs.get(code);
    if (record) {
      record.consumedAt = Date.now();
      this.handoffs.delete(code);
    }
  }

  getLicenseByHash(licenseHash: string): StoredLicenseRecord | undefined {
    return this.licenses.get(licenseHash);
  }

  async upsertLicense(record: StoredLicenseRecord): Promise<void> {
    this.licenses.set(record.licenseHash, record);
    await this.persist();
  }

  private cleanupExpired(): void {
    const now = Date.now();
    for (const [id, tx] of this.transactions.entries()) {
      if (now > tx.expiresAt || (tx.consumedAt && now - tx.consumedAt > 60_000)) {
        this.transactions.delete(id);
        this.transactionsByProviderState.delete(tx.providerState);
      }
    }
    for (const [code, h] of this.handoffs.entries()) {
      if (now > h.expiresAt || h.consumedAt) {
        this.handoffs.delete(code);
      }
    }
  }
}
