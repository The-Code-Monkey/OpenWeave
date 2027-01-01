import { STORAGE_KEY, canvasKeyForProject } from './persistence';
import { DESIGN_STORAGE_KEY, designKeyForProject } from './designDocument';
import { PROJECT_IMAGES_KEY, imagesKeyForProject } from './projectAssets';

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

export const PROJECTS_KEY = 'openweave.projects.v1';
const MIGRATION_KEY = 'openweave.migrated.v1';

/** Session-only project list for when storage writes fail; null when storage
 * is authoritative. */
let memoryProjects: ProjectMeta[] | null = null;

export const loadProjects = (): ProjectMeta[] => {
  if (memoryProjects) return memoryProjects;
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is ProjectMeta =>
        !!p &&
        typeof p === 'object' &&
        typeof (p as ProjectMeta).id === 'string' &&
        typeof (p as ProjectMeta).name === 'string',
    );
  } catch {
    return [];
  }
};

export const saveProjects = (projects: ProjectMeta[]): void => {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    memoryProjects = null;
  } catch {
    // Storage unavailable/full: keep the session's list in memory so callers
    // still see the projects they created or renamed this session.
    memoryProjects = projects;
  }
};

const deriveLegacyProjectName = (): string => {
  try {
    const designRaw = localStorage.getItem(DESIGN_STORAGE_KEY);
    if (designRaw) {
      const doc = JSON.parse(designRaw) as { content?: unknown };
      if (typeof doc.content === 'string') {
        const name = doc.content.match(/^name:\s*(.+)$/m)?.[1]?.trim();
        if (name) return name;
      }
    }
    const canvasRaw = localStorage.getItem(STORAGE_KEY);
    if (canvasRaw) {
      const parsed = JSON.parse(canvasRaw) as { nodes?: Array<{ data?: { title?: unknown } }> };
      const title = parsed.nodes?.find((n) => typeof n.data?.title === 'string')?.data?.title;
      if (typeof title === 'string' && title.trim()) return title.trim();
    }
  } catch {
    // fall through to the default name
  }
  return 'Untitled project';
};

/**
 * Ensures at least one project exists. On first run, any legacy
 * single-project data (canvas/DESIGN.md/images) is copied into the new
 * project's keys so the existing workspace carries over untouched.
 */
export const ensureInitialProject = (): { projects: ProjectMeta[]; activeId: string } => {
  let projects = loadProjects();
  if (projects.length === 0) {
    const id = crypto.randomUUID();
    const now = Date.now();
    try {
      // Record the migration once: the legacy keys outlive it, so an
      // intentionally emptied project list must not re-import the old
      // workspace on every reload.
      if (localStorage.getItem(MIGRATION_KEY) !== '1') {
        const legacyCopies: Array<[string, string]> = [
          [STORAGE_KEY, canvasKeyForProject(id)],
          [DESIGN_STORAGE_KEY, designKeyForProject(id)],
          [PROJECT_IMAGES_KEY, imagesKeyForProject(id)],
        ];
        for (const [from, to] of legacyCopies) {
          const value = localStorage.getItem(from);
          if (value !== null) localStorage.setItem(to, value);
        }
        localStorage.setItem(MIGRATION_KEY, '1');
      }
    } catch {
      // Storage blocked or full: carry on without the legacy copy rather than
      // failing app startup; the legacy keys stay for a later attempt.
    }
    projects = [{ id, name: deriveLegacyProjectName(), createdAt: now, updatedAt: now }];
    saveProjects(projects);
  }
  const sorted = [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
  return { projects, activeId: sorted[0].id };
};

export const createProject = (name: string): ProjectMeta => {
  const now = Date.now();
  const meta: ProjectMeta = {
    id: crypto.randomUUID(),
    name: name.trim() || 'Untitled project',
    createdAt: now,
    updatedAt: now,
  };
  saveProjects([...loadProjects(), meta]);
  return meta;
};

export const renameProject = (id: string, name: string): void => {
  const trimmed = name.trim();
  if (!trimmed) return;
  saveProjects(loadProjects().map((p) => (p.id === id ? { ...p, name: trimmed } : p)));
};

export const deleteProject = (id: string): void => {
  saveProjects(loadProjects().filter((p) => p.id !== id));
  localStorage.removeItem(canvasKeyForProject(id));
  localStorage.removeItem(designKeyForProject(id));
  localStorage.removeItem(imagesKeyForProject(id));
};

/** Bumps a project's updatedAt (throttled) when its canvas persists. */
export const touchProject = (id: string): void => {
  const projects = loadProjects();
  const target = projects.find((p) => p.id === id);
  if (!target) return;
  const now = Date.now();
  if (now - target.updatedAt < 60_000) return;
  target.updatedAt = now;
  saveProjects(projects);
};

/** Screen count for project list display; 0 when unreadable. */
export const screenCountForProject = (id: string): number => {
  try {
    const parsed = JSON.parse(localStorage.getItem(canvasKeyForProject(id)) ?? '{}') as {
      nodes?: unknown[];
    };
    return Array.isArray(parsed.nodes) ? parsed.nodes.length : 0;
  } catch {
    return 0;
  }
};
