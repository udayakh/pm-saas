import { z } from "zod";
import { ProjectStatus, TaskStatus, TaskPriority, MembershipRole } from "@prisma/client";

// ---- Auth -----------------------------------------------------------

export const signupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(200),
  organizationName: z.string().trim().min(1).max(80).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(200),
});

// ---- Organizations --------------------------------------------------

export const createOrgSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/).optional(),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.nativeEnum(MembershipRole).default(MembershipRole.MEMBER),
});

export const updateMemberSchema = z.object({
  role: z.nativeEnum(MembershipRole),
});

// ---- Projects -------------------------------------------------------

export const createProjectSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(2000).optional(),
  status: z.nativeEnum(ProjectStatus).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

export const updateProjectSchema = createProjectSchema.partial().omit({ organizationId: true });

// ---- Tasks ----------------------------------------------------------

export const createTaskSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  dueDate: z.coerce.date().optional().nullable(),
  assigneeId: z.string().nullable().optional(),
  labelIds: z.array(z.string()).optional(),
  parentTaskId: z.string().nullable().optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(20000).optional().nullable(),
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  dueDate: z.coerce.date().optional().nullable(),
  assigneeId: z.string().nullable().optional(),
  position: z.number().int().optional(),
  labelIds: z.array(z.string()).optional(),
});

export const taskListQuerySchema = z.object({
  projectId: z.string().optional(),
  organizationId: z.string().optional(),
  status: z.union([z.nativeEnum(TaskStatus), z.array(z.nativeEnum(TaskStatus))]).optional(),
  priority: z.union([z.nativeEnum(TaskPriority), z.array(z.nativeEnum(TaskPriority))]).optional(),
  assigneeId: z.string().optional(),
  labelId: z.string().optional(),
  search: z.string().optional(),
  sortBy: z.enum(["createdAt", "updatedAt", "dueDate", "priority", "position"]).default("position"),
  sortDir: z.enum(["asc", "desc"]).default("asc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

// ---- Comments -------------------------------------------------------

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(20000),
});
