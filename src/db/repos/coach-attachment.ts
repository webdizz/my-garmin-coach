import { asc, eq } from 'drizzle-orm';
import type { Db } from '../client';
import {
  ATTACHMENT_KINDS,
  coachMessage,
  messageAttachment,
  type MessageAttachmentRow,
} from '../schema';
import { CoachInputError, CoachNotFoundError } from './coach-thread';

export interface AttachInput {
  kind: (typeof ATTACHMENT_KINDS)[number];
  sourceThreadId?: string | null;
  tokenEstimate?: number;
}

function kind(value: unknown): (typeof ATTACHMENT_KINDS)[number] {
  if (typeof value !== 'string' || !(ATTACHMENT_KINDS as readonly string[]).includes(value)) {
    throw new CoachInputError('kind is not a known attachment kind');
  }
  return value as (typeof ATTACHMENT_KINDS)[number];
}

function tokenEstimate(value: unknown): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw new CoachInputError('tokenEstimate must be a non-negative integer');
  }
  return value as number;
}

/** Attachments apply to the next message only. This repo stores the link; the app layer enforces the rule. */
export function coachAttachmentRepo(db: Db) {
  return {
    async attach(messageId: string, input: AttachInput): Promise<MessageAttachmentRow> {
      const values = {
        kind: kind(input.kind),
        sourceThreadId: input.sourceThreadId ?? null,
        tokenEstimate: tokenEstimate(input.tokenEstimate),
      };
      const message = (
        await db
          .select({ id: coachMessage.id })
          .from(coachMessage)
          .where(eq(coachMessage.id, messageId))
          .limit(1)
      ).at(0);
      if (!message) throw new CoachNotFoundError('message not found');
      const [row] = await db
        .insert(messageAttachment)
        .values({ ...values, messageId })
        .returning();
      return row;
    },

    /** Insertion order. */
    async listForMessage(messageId: string): Promise<MessageAttachmentRow[]> {
      return db
        .select()
        .from(messageAttachment)
        .where(eq(messageAttachment.messageId, messageId))
        .orderBy(asc(messageAttachment.id));
    },
  };
}
