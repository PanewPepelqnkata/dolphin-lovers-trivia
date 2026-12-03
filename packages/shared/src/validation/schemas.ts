import { z } from 'zod';
import { PARTY_DURATION_MINUTES, QUESTION_CATEGORIES, type PartySettings } from '../types/index.js';

export const registerSchema = z.object({
  username: z.string().trim().min(3, 'Потребителското име е поне 3 символа').max(24).optional(),
  email: z.string().trim().toLowerCase().email('Невалиден имейл адрес'),
  password: z.string().min(8, 'Паролата трябва да е поне 8 символа').max(128),
  characterId: z.string().min(1).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Невалиден имейл адрес'),
  password: z.string().min(1, 'Въведете парола'),
});

export const nicknameSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Името трябва да е поне 3 символа')
    .max(24, 'Името може да е най-много 24 символа')
    .regex(/^[\p{L}\p{N}_ -]+$/u, 'Името може да съдържа букви, цифри, интервал, тире и долна черта')
    .refine((name) => !/^гост/i.test(name), 'Имената, започващи с „Гост“, са запазени'),
});

export const updateCustomizationSchema = z.object({
  characterId: z.string().min(1),
  outfitId: z.string().min(1),
  bannerId: z.string().min(1),
  shieldId: z.string().min(1),
});

export const questionCreateSchema = z
  .object({
    externalCode: z.string().trim().min(2).max(40).optional(),
    type: z.enum(['multiple_choice', 'numerical']),
    language: z.enum(['bg', 'en']).default('bg'),
    category: z.enum(QUESTION_CATEGORIES),
    difficulty: z.enum(['easy', 'medium', 'hard']),
    prompt: z.string().trim().min(8).max(500),
    options: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1), z.string().min(1)]).optional(),
    correctOptionIndex: z.number().int().min(0).max(3).optional(),
    correctValue: z.number().finite().optional(),
    toleranceExact: z.number().min(0).optional(),
    toleranceClose: z.number().min(0).optional(),
    toleranceModerate: z.number().min(0).optional(),
    unit: z.string().max(32).nullable().optional(),
    explanation: z.string().trim().min(5).max(800),
    sourceTitle: z.string().trim().min(2).max(200),
    sourceUrl: z.string().url(),
    verificationStatus: z
      .enum(['draft', 'pending_verification', 'verified', 'published', 'archived'])
      .default('draft'),
  })
  .superRefine((val, ctx) => {
    if (val.type === 'multiple_choice') {
      if (!val.options || val.correctOptionIndex === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Въпросът с избор изисква 4 опции и верен индекс',
        });
      }
    } else {
      if (val.correctValue === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Числовият въпрос изисква вярна числова стойност',
        });
      }
    }
  });

export const wsClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('queue:join'),
    mode: z.enum(['quick', 'classic']),
    queueType: z.enum(['casual', 'ranked']),
    playerCount: z.number().int().min(2).max(4),
    fillWithBots: z.boolean().default(true),
    botDifficulty: z.enum(['easy', 'medium', 'hard', 'expert']).default('medium'),
  }),
  z.object({ type: z.literal('queue:leave') }),
  z.object({
    type: z.literal('room:create'),
    mode: z.enum(['quick', 'classic']),
    maxPlayers: z.number().int().min(2).max(4),
    botDifficulty: z.enum(['easy', 'medium', 'hard', 'expert']).default('medium'),
  }),
  z.object({
    type: z.literal('room:configure'),
    roomCode: z.string().min(1),
    mode: z.enum(['quick', 'classic']),
    maxPlayers: z.number().int().min(2).max(4),
    settings: z.object({
      durationMinutes: z.number().refine((value): value is PartySettings['durationMinutes'] =>
        PARTY_DURATION_MINUTES.some((minutes) => minutes === value)),
      categories: z.array(z.enum(QUESTION_CATEGORIES)).min(1).max(QUESTION_CATEGORIES.length).nullable(),
    }),
  }),
  z.object({
    type: z.literal('room:join'),
    roomCode: z.string().trim().min(4).max(10),
  }),
  z.object({
    type: z.literal('room:add_bot'),
    difficulty: z.enum(['easy', 'medium', 'hard', 'expert']).default('medium'),
  }),
  z.object({
    type: z.literal('room:remove_bot'),
    slotPlayerId: z.string().min(1),
  }),
  z.object({ type: z.literal('room:start') }),
  z.object({ type: z.literal('room:ready'), ready: z.boolean() }),
  z.object({
    type: z.literal('match:select_castle'),
    territoryId: z.string().min(1),
  }),
  z.object({
    type: z.literal('match:skip_intro'),
  }),
  z.object({ type: z.literal('room:leave') }),
  z.object({
    type: z.literal('match:reconnect'),
    matchId: z.string().min(1),
  }),
  z.object({ type: z.literal('match:resign'), matchId: z.string().min(1) }),
  z.object({
    type: z.literal('match:answer_mc'),
    optionIndex: z.number().int().min(0).max(3),
  }),
  z.object({
    type: z.literal('match:answer_num'),
    value: z.number().finite(),
  }),
  z.object({
    type: z.literal('match:select_territory'),
    territoryId: z.string().min(1),
  }),
  z.object({
    type: z.literal('match:select_attack'),
    targetTerritoryId: z.string().min(1),
    fromTerritoryId: z.string().optional(),
  }),
  z.object({
    type: z.literal('match:ping'),
    ts: z.number(),
  }),
]);

export type WsClientMessage = z.infer<typeof wsClientMessageSchema>;
