import { z } from 'zod';
import {
  ACTION_TYPES,
  AVATAR_IDS,
  DISTRICT_IDS,
  EDGE_IDS,
  MAX_NICKNAME_LENGTH,
  MIN_NICKNAME_LENGTH,
  PING_TYPES,
  PLANNING_DURATION_OPTIONS,
  ROLE_IDS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from './constants';

const roomCodeRegex = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

// Allow ordinary Unicode letters, numbers, spaces, hyphen, underscore, apostrophe, dot.
// Disallow control characters and angle brackets for safety.
const nicknameControlRegex = /[\p{C}<>]/u;

export const nicknameSchema = z
  .string()
  .trim()
  .min(MIN_NICKNAME_LENGTH, 'Enter a nickname.')
  .max(MAX_NICKNAME_LENGTH, `Nickname must be ${MAX_NICKNAME_LENGTH} characters or fewer.`)
  .refine((val) => !nicknameControlRegex.test(val), 'Nickname contains unsupported characters.');

export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(roomCodeRegex, `Room code must be ${ROOM_CODE_LENGTH} valid characters.`);

export const requestIdSchema = z
  .string()
  .trim()
  .min(8)
  .max(80)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid requestId format.');

export const roleSchema = z.enum(ROLE_IDS);
export const avatarSchema = z.enum(AVATAR_IDS);
export const actionTypeSchema = z.enum(ACTION_TYPES);
export const districtIdSchema = z.enum(DISTRICT_IDS);
export const edgeIdSchema = z.string().refine((val) => EDGE_IDS.includes(val), 'Unknown road ID.');
export const pingTypeSchema = z.enum(PING_TYPES);

export const plannedActionSchema = z
  .object({
    slot: z.union([z.literal(1), z.literal(2)]),
    type: actionTypeSchema,
    targetType: z.enum(['district', 'edge', 'none']),
    targetId: z.string().nullable(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.type === 'pass') {
      if (val.targetType !== 'none' || val.targetId !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Pass cannot specify a target.',
        });
      }
      return;
    }
    if (val.type === 'repair') {
      if (val.targetType === 'district') {
        if (!districtIdSchema.safeParse(val.targetId).success) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid district target for Repair.' });
        }
      } else if (val.targetType === 'edge') {
        if (!edgeIdSchema.safeParse(val.targetId).success) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid road target for Repair.' });
        }
      } else {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Repair requires a district or road target.' });
      }
      return;
    }
    if (val.targetType !== 'district' || !districtIdSchema.safeParse(val.targetId).success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${val.type} requires a valid district target.` });
    }
  });

export const settingsPatchSchema = z
  .object({
    planningDurationSeconds: z
      .number()
      .refine((n): n is 60 | 90 | 0 => (PLANNING_DURATION_OPTIONS as readonly number[]).includes(n), {
        message: 'Planning duration must be 60, 90, or 0 (untimed).',
      }),
    untimedMode: z.boolean().optional(),
    highContrastDefault: z.boolean().optional(),
  })
  .strict();

export const createRoomPayloadSchema = z
  .object({
    nickname: nicknameSchema,
    avatar: avatarSchema.default('compass'),
    role: roleSchema.default('surveyor'),
  })
  .strict();

export const joinRoomPayloadSchema = z
  .object({
    nickname: nicknameSchema,
    avatar: avatarSchema.default('anchor'),
    role: roleSchema.default('engineer'),
    joinAttemptId: requestIdSchema,
  })
  .strict();

export const chooseRolePayloadSchema = z
  .object({
    role: roleSchema,
  })
  .strict();

export const setReadyPayloadSchema = z
  .object({
    ready: z.boolean(),
  })
  .strict();

export const saveDraftPayloadSchema = z
  .object({
    slots: z
      .tuple([plannedActionSchema, plannedActionSchema])
      .refine(([a, b]) => a.slot === 1 && b.slot === 2, 'Draft slots must be numbered 1 and 2.'),
  })
  .strict();

export const pingPayloadSchema = z
  .object({
    type: pingTypeSchema,
    targetType: z.enum(['district', 'edge', 'none']).default('none'),
    targetId: z.string().nullable().default(null),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.targetType === 'district' && !districtIdSchema.safeParse(val.targetId).success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid district target for ping.' });
    }
    if (val.targetType === 'edge' && !edgeIdSchema.safeParse(val.targetId).success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid road target for ping.' });
    }
  });

export const removeSeatPayloadSchema = z
  .object({
    seatId: z.string().min(4).max(64),
  })
  .strict();

export const emptyPayloadSchema = z.object({}).strict();

export const commandEnvelopeSchema = z
  .object({
    command: z.enum([
      'createRoom',
      'joinRoom',
      'getState',
      'chooseRole',
      'setReady',
      'updateSettings',
      'startMatch',
      'saveDraft',
      'lockPlan',
      'unlockPlan',
      'acknowledge',
      'skipAbsent',
      'ping',
      'removeSeat',
      'rematch',
      'leave',
    ]),
    requestId: requestIdSchema,
    roomCode: z.string().optional(),
    matchId: z.string().min(4).max(80).optional(),
    expectedRevision: z.number().int().nonnegative().optional(),
    payload: z.record(z.unknown()).default({}),
  })
  .strict();
