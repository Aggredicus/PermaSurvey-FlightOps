import { sampleProject } from '../data/sampleProject';
import type { SurveyProject } from '../domain/types';

const STORAGE_KEY = 'permasurvey-flightops-current-project';

// GitHub Pages project sites share an origin; do not persist client records there.
export function isHostedDemo(): boolean {
  return typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');
}

export function loadProject(): SurveyProject {
  if (typeof window === 'undefined' || isHostedDemo()) return structuredClone(sampleProject);

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(sampleProject);
    const project = JSON.parse(raw) as SurveyProject;
    // Preserve legacy local records; only the hosted demo ignores old storage.
    return project;
  } catch {
    return structuredClone(sampleProject);
  }
}

export function saveProject(project: SurveyProject): void {
  if (typeof window === 'undefined' || isHostedDemo()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(project, null, 2));
  } catch {
    // Storage may be unavailable; the current project remains in memory.
  }
}

export function resetProject(): SurveyProject {
  if (typeof window !== 'undefined' && !isHostedDemo()) {
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* Storage unavailable. */ }
  }
  return structuredClone(sampleProject);
}

export function importProjectJson(rawJson: string): SurveyProject {
  const project = JSON.parse(rawJson) as SurveyProject;

  if (!project.project_id || !project.site || !Array.isArray(project.fleet) || !Array.isArray(project.missions)) {
    throw new Error('Invalid PermaSurvey project JSON.');
  }

  saveProject(project);
  return project;
}
