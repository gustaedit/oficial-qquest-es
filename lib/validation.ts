import { z } from 'zod';

export const registerStudentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Informe seu nome completo (mínimo 2 caracteres).')
    .max(150, 'O nome deve ter no máximo 150 caracteres.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Informe um endereço de e-mail válido.')
    .max(254, 'E-mail muito longo.'),
  password: z
    .string()
    .min(6, 'A senha deve ter pelo menos 6 caracteres.')
    .max(128, 'A senha deve ter no máximo 128 caracteres.'),
  isTrial: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Informe um e-mail válido.')
    .max(254),
  password: z
    .string()
    .min(1, 'Informe sua senha.')
    .max(128),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Informe um e-mail válido para recuperação.')
    .max(254),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(6, 'A nova senha deve ter pelo menos 6 caracteres.')
      .max(128, 'A nova senha deve ter no máximo 128 caracteres.'),
    confirmPassword: z.string().min(6, 'Confirme a nova senha.').max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'As senhas não coincidem.',
    path: ['confirmPassword'],
  });

export const createPreferenceSchema = z.object({
  userId: z.string().trim().min(1, 'userId obrigatório.').max(128),
  email: z.string().trim().toLowerCase().email('E-mail inválido.').max(254),
});

export const processPaymentSchema = z.object({
  userId: z.string().trim().min(1, 'userId obrigatório.').max(128),
  formData: z.object({
    transaction_amount: z.coerce.number().positive('Valor inválido.'),
    payment_method_id: z.string().trim().min(1).max(64),
    token: z.string().trim().max(256).optional(),
    installments: z.coerce.number().int().min(1).max(24).optional(),
    issuer_id: z.union([z.string(), z.number()]).optional(),
    payer: z
      .object({
        email: z.string().trim().email().max(254).optional(),
        identification: z
          .object({
            type: z.string().trim().max(20).optional(),
            number: z.string().trim().max(32).optional(),
          })
          .optional(),
      })
      .optional(),
  }),
});

export const paymentStatusQuerySchema = z.object({
  paymentId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{1,64}$/, 'Parâmetro paymentId inválido.'),
});

export const webhookMercadoPagoSchema = z
  .object({
    type: z.string().trim().max(64).optional(),
    topic: z.string().trim().max(64).optional(),
    data: z
      .object({
        id: z.union([z.string(), z.number()]).optional(),
      })
      .optional(),
  })
  .passthrough();

export const submitAnswerSchema = z.object({
  questionId: z.string().trim().min(1).max(128),
  selectedOptionId: z.string().trim().min(1).max(16),
  timeSpent: z.number().int().min(0).max(86400000).optional(),
  missionId: z.string().trim().min(1).max(256).optional(),
});

export const trainingFiltersSchema = z.object({
  board: z.string().max(120).optional().default(''),
  disciplines: z.array(z.string().max(120)).max(30).optional().default([]),
  topics: z.array(z.string().max(160)).max(50).optional().default([]),
  year: z.string().max(16).optional().default(''),
  difficulty: z.enum(['', 'Fácil', 'Médio', 'Difícil']).optional().default(''),
  institution: z.string().max(120).optional().default(''),
  limit: z.string().max(16).optional().default('20'),
  hideAnswered: z.boolean().optional().default(false),
});

export const createScenarioSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Informe um título para o treino.')
    .max(120, 'O título deve ter no máximo 120 caracteres.'),
  filters: trainingFiltersSchema,
  answered_question_ids: z.array(z.string().max(128)).max(5000).optional().default([]),
  last_question_index: z.number().int().min(0).max(5000).optional().default(0),
});

export const uuidOrIdParamSchema = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9_-]{1,128}$/, 'Identificador inválido.');

export const missionIdSchema = z
  .string()
  .trim()
  .min(1, 'missionId obrigatório.')
  .max(256, 'missionId muito longo.');

export const missionQuestionsRequestSchema = z.object({
  missionId: missionIdSchema,
  title: z.string().trim().max(160).optional(),
  filters: z
    .object({
      discipline: z.string().max(120).optional(),
      disciplines: z.array(z.string().max(120)).max(30).optional(),
      topic: z.string().max(160).optional(),
      topics: z.array(z.string().max(160)).max(50).optional(),
      contestClass: z.string().max(120).optional(),
      board: z.string().max(120).optional(),
      year: z.union([z.string().max(16), z.number()]).optional(),
      difficulty: z.string().max(32).optional(),
      institution: z.string().max(120).optional(),
      limit: z.union([z.string().max(16), z.number()]).optional(),
      hideAnswered: z.boolean().optional(),
    })
    .passthrough()
    .optional()
    .default({}),
  excludeQuestionIds: z.array(z.string().max(128)).max(5000).optional().default([]),
});

export const missionProgressUpdateSchema = z.object({
  missionId: missionIdSchema,
  title: z.string().trim().max(160).optional(),
  filters: z.record(z.string(), z.unknown()).optional(),
  answeredQuestionIds: z.array(z.string().max(128)).max(5000).optional().default([]),
  seenQuestionIds: z.array(z.string().max(128)).max(5000).optional().default([]),
});

export const missionResetSchema = z.object({
  missionId: missionIdSchema,
});

export const simuladoAnswerRecordSchema = z.object({
  question_id: z.string().trim().min(1).max(128),
  selected_option: z.string().trim().min(1).max(16),
  is_correct: z.boolean(),
  answered_at: z.string().max(64),
  time_spent_ms: z.number().int().min(0).max(86400000).optional(),
  discipline: z.string().max(120).optional(),
  topic: z.string().max(160).optional(),
});

export const createSimuladoSessionSchema = z.object({
  examId: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(180),
  questionIds: z.array(z.string().trim().min(1).max(128)).min(1).max(300),
  durationSeconds: z.number().int().min(0).max(43200).optional().default(0),
  config: z.record(z.string(), z.unknown()).optional().default({}),
  forceRestart: z.boolean().optional().default(false),
});

export const updateSimuladoSessionSchema = z.object({
  currentIndex: z.number().int().min(0).max(300).optional(),
  answers: z.record(z.string(), simuladoAnswerRecordSchema).optional(),
  elapsedSeconds: z.number().int().min(0).max(43200).optional(),
  remainingSeconds: z.number().int().min(0).max(43200).nullable().optional(),
  status: z.enum(['in_progress', 'completed', 'abandoned']).optional(),
  completedAt: z.string().max(64).nullable().optional(),
});

export const createCommentSchema = z.object({
  questionId: z.string().trim().min(1).max(128),
  text: z
    .string()
    .trim()
    .min(2, 'O comentário deve ter pelo menos 2 caracteres.')
    .max(1000, 'O comentário deve ter no máximo 1.000 caracteres.'),
});

export const commentQuerySchema = z.object({
  questionId: z.string().trim().min(1).max(128),
});
