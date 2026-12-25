import { z } from 'zod';

export const PlatformSchema = z.enum(['instagram', 'tiktok', 'youtube']);
export type Platform = z.infer<typeof PlatformSchema>;

export const CopyStrategySchema = z.enum([
  'shared',
  'per_platform',
  'per_account',
  'template_spin'
]);
export type CopyStrategy = z.infer<typeof CopyStrategySchema>;

export const OverrideModeSchema = z.enum([
  'inherit',
  'custom',
  'template_spin',
  'ai_variant'
]);
export type OverrideMode = z.infer<typeof OverrideModeSchema>;

export const MissingMentionPolicySchema = z.enum(['fallback_display_name', 'block']);
export type MissingMentionPolicy = z.infer<typeof MissingMentionPolicySchema>;

export const PublishModeSchema = z.enum([
  'DIRECT_POST',
  'INBOX_DRAFT',
  'DRY_RUN'
]);
export type PublishMode = z.infer<typeof PublishModeSchema>;

export const FirstCommentStatusSchema = z.enum([
  'none',
  'pending',
  'scheduled',
  'posted',
  'failed',
  'manual_required',
  'skipped'
]);
export type FirstCommentStatus = z.infer<typeof FirstCommentStatusSchema>;

export const TargetLifecycleStatusSchema = z.enum([
  'draft',
  'queued',
  'paused',
  'uploading',
  'processing',
  'succeeded',
  'failed',
  'cancelled'
]);
export type TargetLifecycleStatus = z.infer<typeof TargetLifecycleStatusSchema>;

export const WorkspaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  description: z.string().max(300).default(''),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#7C3AED'),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
});
export type Workspace = z.infer<typeof WorkspaceSchema>;

export const AccountCapabilitySchema = z.object({
  directPublish: z.boolean().default(true),
  inboxDraft: z.boolean().default(false),
  firstComment: z.boolean().default(false),
  collaborators: z.boolean().default(false),
  commercialDisclosure: z.boolean().default(false),
  aiLabel: z.boolean().default(false),
  nativeSchedule: z.boolean().default(false),
  auditStatus: z.enum(['audited', 'sandbox', 'draft_only', 'unknown']).default('unknown')
});
export type AccountCapability = z.infer<typeof AccountCapabilitySchema>;

export const AccountProSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1).default('ws_default'),
  platform: PlatformSchema,
  displayName: z.string().min(1),
  username: z.string().min(1),
  platformUserId: z.string().min(1),
  accountType: z.enum(['business', 'creator', 'personal', 'channel']).default('creator'),
  capabilities: AccountCapabilitySchema.default({}),
  tokenKeychainRef: z.string().nullable().default(null),
  tokenExpiresAt: z.number().int().nullable().default(null),
  scopes: z.array(z.string()).default([]),
  status: z.enum(['connected', 'reauth_required', 'disconnected']).default('connected'),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
});
export type AccountPro = z.infer<typeof AccountProSchema>;

export const MentionHandleSchema = z.object({
  platform: PlatformSchema,
  handleWithoutAt: z.string().min(1).max(60),
  verifiedNote: z.string().max(120).optional()
});
export type MentionHandle = z.infer<typeof MentionHandleSchema>;

export const MentionContactSchema = z.object({
  id: z.string().min(1),
  alias: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Alias hanya boleh huruf, angka, _, ., atau -'),
  displayName: z.string().min(1).max(80),
  category: z.string().max(40).default('Umum'),
  notes: z.string().max(240).default(''),
  handles: z.array(MentionHandleSchema).default([]),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
});
export type MentionContact = z.infer<typeof MentionContactSchema>;

export const HashtagPoolSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  niche: z.string().max(40).default('Umum'),
  tags: z.array(z.string().min(1)).default([]),
  pickCount: z.number().int().min(1).max(30).default(5),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
});
export type HashtagPool = z.infer<typeof HashtagPoolSchema>;

export const CopyTemplateProSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  category: z.string().max(40).default('Umum'),
  platformScope: z.enum(['all', 'instagram', 'tiktok', 'youtube']).default('all'),
  bodyTemplate: z.string().default(''),
  defaultFirstComment: z.string().default(''),
  variables: z.array(z.string()).default([]),
  hashtags: z.array(z.string()).default([]),
  createdAt: z.number().int(),
  updatedAt: z.number().int()
});
export type CopyTemplatePro = z.infer<typeof CopyTemplateProSchema>;

export const InstagramMetadataSchema = z.object({
  platform: z.literal('instagram'),
  shareToFeed: z.boolean().default(true),
  thumbOffsetMs: z.number().int().min(0).default(0),
  locationId: z.string().optional(), // VERIFY_API_PARAM
  collaborators: z.array(z.string()).max(5).default([]), // VERIFY_API_PARAM
  userTags: z.array(z.string()).max(20).default([]), // VERIFY_API_PARAM
  altText: z.string().max(1000).optional(), // VERIFY_API_PARAM
  firstCommentDelaySec: z.number().int().min(0).max(3600).default(10)
});
export type InstagramMetadata = z.infer<typeof InstagramMetadataSchema>;

export const TikTokPrivacyLevelSchema = z.enum([
  'PUBLIC_TO_EVERYONE',
  'MUTUAL_FOLLOW_FRIENDS',
  'FOLLOWER_OF_CREATOR',
  'SELF_ONLY',
  'INBOX_DRAFT'
]);
export type TikTokPrivacyLevel = z.infer<typeof TikTokPrivacyLevelSchema>;

export const TikTokMetadataSchema = z.object({
  platform: z.literal('tiktok'),
  privacyLevel: TikTokPrivacyLevelSchema.default('INBOX_DRAFT'),
  disableComment: z.boolean().default(false),
  disableDuet: z.boolean().default(false),
  disableStitch: z.boolean().default(false),
  videoCoverTimestampMs: z.number().int().min(0).default(0),
  brandContentToggle: z.boolean().default(false),
  brandOrganicToggle: z.boolean().default(false),
  isAigc: z.boolean().default(false),
  publishMode: z.enum(['INBOX_DRAFT', 'DIRECT_POST']).default('INBOX_DRAFT')
});
export type TikTokMetadata = z.infer<typeof TikTokMetadataSchema>;

export const YouTubeMetadataSchema = z.object({
  platform: z.literal('youtube'),
  title: z.string().max(100).default(''),
  tags: z.array(z.string()).max(30).default([]),
  categoryId: z.string().default('22'),
  privacyStatus: z.enum(['public', 'unlisted', 'private']).default('public'),
  publishAt: z.string().optional(), // ISO 8601 bila privacyStatus === 'private'
  selfDeclaredMadeForKids: z.boolean().default(false),
  defaultLanguage: z.string().default('id'),
  uploadCustomThumbnail: z.boolean().default(false), // thumbnails.set menambah kuota
  firstCommentDelaySec: z.number().int().min(0).max(3600).default(15)
});
export type YouTubeMetadata = z.infer<typeof YouTubeMetadataSchema>;

export const PlatformMetadataUnionSchema = z.discriminatedUnion('platform', [
  InstagramMetadataSchema,
  TikTokMetadataSchema,
  YouTubeMetadataSchema
]);
export type PlatformMetadataUnion = z.infer<typeof PlatformMetadataUnionSchema>;

export const UploadLogEntrySchema = z.object({
  id: z.string().min(1),
  postTargetId: z.string().min(1),
  level: z.enum(['info', 'warn', 'error', 'debug']),
  step: z.string().min(1),
  message: z.string().min(1),
  createdAt: z.number().int()
});
export type UploadLogEntry = z.infer<typeof UploadLogEntrySchema>;

export const CopyVariablesSchema = z.object({
  judul: z.string().default(''),
  brand: z.string().default(''),
  tanggal: z.string().default(''),
  hari: z.string().default(''),
  cta: z.string().default(''),
  link_bio: z.string().default(''),
  akun_pengirim: z.string().default(''),
  urutan_batch: z.string().default('1')
});
export type CopyVariables = z.infer<typeof CopyVariablesSchema>;

export const CopyTierLayerSchema = z.object({
  mode: OverrideModeSchema.default('inherit'),
  title: z.string().optional(),
  caption: z.string().optional(),
  firstComment: z.string().optional()
});
export type CopyTierLayer = z.infer<typeof CopyTierLayerSchema>;

export const CopyTargetInputSchema = z.object({
  targetId: z.string().min(1),
  accountId: z.string().min(1),
  accountHandle: z.string().min(1),
  platform: PlatformSchema,
  spintaxSeed: z.string().min(1),
  batchIndex: z.number().int().min(1).default(1),
  platformLayer: CopyTierLayerSchema.optional(),
  accountLayer: CopyTierLayerSchema.optional(),
  hashtagPoolIds: z.array(z.string()).default([]),
  hashtagPickCount: z.number().int().min(0).max(30).default(0),
  variablesOverride: CopyVariablesSchema.partial().optional()
});
export type CopyTargetInput = z.infer<typeof CopyTargetInputSchema>;

export const MissingMentionSchema = z.object({
  alias: z.string(),
  displayName: z.string().optional(),
  platform: PlatformSchema,
  reason: z.enum(['alias_not_found', 'missing_platform_handle'])
});
export type MissingMention = z.infer<typeof MissingMentionSchema>;

export const CopyBatchRequestSchema = z.object({
  globalLayer: z.object({
    title: z.string().default(''),
    caption: z.string().default(''),
    firstComment: z.string().default('')
  }),
  baseVariables: CopyVariablesSchema.partial().default({}),
  mentionContacts: z.array(MentionContactSchema).default([]),
  hashtagPools: z.array(HashtagPoolSchema).default([]),
  missingMentionPolicy: MissingMentionPolicySchema.default('fallback_display_name'),
  similarityThreshold: z.number().min(0).max(100).default(80),
  autoTruncate: z.boolean().default(false),
  targets: z.array(CopyTargetInputSchema).min(1)
});
export type CopyBatchRequest = z.infer<typeof CopyBatchRequestSchema>;

export const RenderedTargetCopySchema = z.object({
  targetId: z.string(),
  accountId: z.string(),
  accountHandle: z.string(),
  platform: PlatformSchema,
  spintaxSeed: z.string(),
  effectiveMode: OverrideModeSchema,
  inheritedFrom: z.enum(['global', 'platform', 'account']),
  resolvedTitle: z.string(),
  resolvedCaption: z.string(),
  resolvedFirstComment: z.string(),
  pickedHashtags: z.array(z.string()),
  resolvedMentions: z.array(
    z.object({ alias: z.string(), output: z.string() })
  ),
  missingMentions: z.array(MissingMentionSchema),
  hashtagCount: z.number().int(),
  mentionCount: z.number().int(),
  charLength: z.number().int(),
  maxCharLimit: z.number().int(),
  wasTruncated: z.boolean(),
  similarityScore: z.number().min(0).max(100),
  mostSimilarTargetId: z.string().nullable(),
  warnings: z.array(z.string()),
  blockers: z.array(z.string()),
  canPublish: z.boolean()
});
export type RenderedTargetCopy = z.infer<typeof RenderedTargetCopySchema>;

export const SimilarityPairSchema = z.object({
  targetA: z.string(),
  targetB: z.string(),
  score: z.number().min(0).max(100)
});
export type SimilarityPair = z.infer<typeof SimilarityPairSchema>;

export const CopyBatchResultSchema = z.object({
  targets: z.array(RenderedTargetCopySchema),
  similarityPairs: z.array(SimilarityPairSchema),
  maxSimilarity: z.number().min(0).max(100),
  hasBlockers: z.boolean(),
  hasWarnings: z.boolean()
});
export type CopyBatchResult = z.infer<typeof CopyBatchResultSchema>;
