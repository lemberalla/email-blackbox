import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryStore } from '../storage/memory-store.js';
import { PreferenceChecker } from '../services/preference-checker.js';
import type { SendGridMailSendRequest } from '@notification-service/shared';

describe('PreferenceChecker', () => {
  let store: MemoryStore;
  let checker: PreferenceChecker;

  beforeEach(() => {
    store = new MemoryStore(100);
    checker = new PreferenceChecker(store);
  });

  function makeRequest(emails: string[]): SendGridMailSendRequest {
    return {
      personalizations: [{ to: emails.map(email => ({ email })) }],
      from: { email: 'sender@test.com' },
      subject: 'Test',
      content: [{ type: 'text/plain', value: 'Hello' }],
    };
  }

  it('should pass through when no one is opted out', async () => {
    const req = makeRequest(['a@test.com', 'b@test.com']);
    const result = await checker.check(req);

    expect(result.filteredRecipients).toEqual([]);
    expect(result.allFiltered).toBe(false);
    expect(result.modifiedRequest.personalizations[0].to.length).toBe(2);
  });

  it('should filter opted-out recipients', async () => {
    await store.setPreference({
      email: 'a@test.com',
      optedOut: true,
      updatedAt: new Date().toISOString(),
    });

    const req = makeRequest(['a@test.com', 'b@test.com']);
    const result = await checker.check(req);

    expect(result.filteredRecipients).toEqual(['a@test.com']);
    expect(result.allFiltered).toBe(false);
    expect(result.modifiedRequest.personalizations[0].to.length).toBe(1);
    expect(result.modifiedRequest.personalizations[0].to[0].email).toBe('b@test.com');
  });

  it('should return allFiltered=true when all recipients are opted out', async () => {
    await store.setPreference({
      email: 'a@test.com',
      optedOut: true,
      updatedAt: new Date().toISOString(),
    });

    const req = makeRequest(['a@test.com']);
    const result = await checker.check(req);

    expect(result.allFiltered).toBe(true);
    expect(result.modifiedRequest.personalizations.length).toBe(0);
  });
});
