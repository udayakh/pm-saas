# Project Prompt

> The prompt used to generate this project.

---

Build a production-style mini project management SaaS application similar to Linear, ClickUp, or Asana.

This is NOT a frontend-only prototype. Focus heavily on backend architecture, scalability, maintainability, relational data modeling, permissions, and real-world SaaS patterns.

## Tech Stack

Next.js with TypeScript, Node.js API routes/server actions, PostgreSQL, Prisma ORM, JWT or session-based authentication, local or cloud-compatible file storage abstraction, realtime support if possible, clean folder structure, production-style code organization.

## Authentication

User signup, login, logout, password hashing, session handling, forgot password flow, protected routes.

## Organizations / Workspaces

Users can create organizations, invite members via email, organization-based data isolation, multi-tenant architecture.

## Role-Based Access Control

Roles include Owner, Admin, Member, Guest. Permissions include admins can invite/remove users, guests can only view assigned tasks, members can create/edit tasks, owners can delete projects.

## Projects

Each organization can have multiple projects with fields including name, description, status, createdBy, timestamps.

## Task System

Tasks should support title, description, status, priority, due date, labels/tags, assignee, attachments, subtasks, comments, activity history.

## Task Relationships

Tasks belong to projects, tasks belong to organizations, tasks can have multiple labels, tasks can have multiple comments, users can watch tasks.

## Realtime Collaboration

Live task updates, live comments, typing indicators if possible.

## Notifications

Notification system for task assignment, mentions, comments, due dates, unread/read states, notification center.

## Activity Log / Audit Trail

Track task created, task updated, status changed, user invited, file uploaded. Store actor, action, timestamp, metadata.

## Search & Filtering

Search by title, filter by status, filter by assignee, filter by priority, filter by labels, sorting.

## API Design

Proper REST architecture, validation, middleware, authorization checks, pagination, error handling.

## Database Design

Scalable relational Prisma/Postgres schema with indexes, foreign keys, many-to-many relations, soft deletes if needed.

## File Uploads

Upload, delete, preview metadata for task attachments.

## UI Requirements

Clean modern UI with sidebar navigation, dashboard, kanban board, task modal, activity feed, responsive layout.
