// @vitest-environment node
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getTestDB } from '../../../core/getTestDB';
import { messages, topics, users } from '../../../schemas';
import type { LobeChatDatabase } from '../../../type';
import { FtsSearchRepo } from '../index';

it('keeps topic exclusions inside the nullable topic guard before the BM25 cutoff', async () => {
  let statement = '';
  const db = drizzle(async (query) => {
    statement = query;
    return { rows: [] };
  }) as unknown as LobeChatDatabase;

  await new FtsSearchRepo(db, 'user').search({ query: 'pi', type: 'message' });

  const scan = statement.split('order by paradedb.score')[0];
  expect(scan).toContain('paradedb.score(');
  const [beforeGuard, guarded] = scan.split('"messages"."topic_id" is null or ');
  expect(beforeGuard).not.toContain('NOT EXISTS');
  expect(guarded?.match(/NOT EXISTS/g)).toHaveLength(4);
});

describe.skipIf(process.env.TEST_SERVER_DB !== '1')('scored message visibility (pg_search)', () => {
  const userId = 'fts-message-visibility';
  let repo: FtsSearchRepo;

  beforeAll(async () => {
    const db = await getTestDB();
    repo = new FtsSearchRepo(db, userId);
    await db.insert(users).values({ id: userId });
    await db.insert(topics).values([
      { id: 'fts-chat', userId },
      { id: 'fts-visitor', senderId: 'visitor', userId },
      { id: 'fts-channel', trigger: 'channel', userId },
      { id: 'fts-hidden', trigger: 'onboarding', userId },
      { id: 'fts-task', trigger: 'task', userId },
    ]);
    await db.insert(messages).values(
      [null, 'fts-chat', 'fts-visitor', 'fts-channel', 'fts-hidden', 'fts-task'].map((topicId) => ({
        content: 'pi regression',
        id: topicId ?? 'fts-no-topic',
        role: 'user',
        topicId,
        userId,
      })),
    );
  }, 30_000);

  afterAll(async () => {
    const db = await getTestDB();
    await db.delete(users).where(eq(users.id, userId));
  });

  it.each([undefined, 'message'] as const)('scores only visible hits for type %s', async (type) => {
    const rows = await repo.search({ limitPerType: type ? 50 : 5, query: 'pi', type });
    expect(
      rows
        .filter((row) => row.type === 'message')
        .map((row) => row.id)
        .sort(),
    ).toEqual(['fts-chat', 'fts-no-topic']);
  });
});
