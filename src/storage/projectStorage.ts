import { createCswrSampleProject } from '../data/presets';
import type { Language, RcProject, ScenarioData } from '../types/rc';

const STORAGE_KEY = 'hk-rc-calculator:projects:v5';
const ACTIVE_PROJECT_KEY = 'hk-rc-calculator:activeProjectId:v5';
const LANG_STORAGE_KEY = 'hk-rc-calculator:lang:v1';
const LEGACY_KEYS = [
  { projects: 'hk-rc-calculator:projects:v4', active: 'hk-rc-calculator:activeProjectId:v4' },
  { projects: 'hk-rc-calculator:projects:v3', active: 'hk-rc-calculator:activeProjectId:v3' },
];

export function loadLanguageFromStorage(): Language {
  try {
    const raw = localStorage.getItem(LANG_STORAGE_KEY);
    if (raw === 'zh') return 'zh';
  } catch {
    // Fallback to English when storage is unavailable
  }
  return 'en';
}

export function saveLanguageToStorage(lang: Language): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function migrateAndNormalizeScenario(sc: ScenarioData): ScenarioData {
  return {
    ...sc,
    arms: Array.isArray(sc.arms) ? sc.arms : [],
    stages: Array.isArray(sc.stages) ? sc.stages : [],
    laneGroups: Array.isArray(sc.laneGroups) ? sc.laneGroups : [],
    pedestrianCrossings: Array.isArray(sc.pedestrianCrossings) ? sc.pedestrianCrossings : [],
    advancedOptions: {
      enableGradient: Boolean(sc.advancedOptions?.enableGradient),
      enablePedestrianCheck: Boolean(sc.advancedOptions?.enablePedestrianCheck),
      enableDetailedPedPhases: Boolean(sc.advancedOptions?.enableDetailedPedPhases ?? false),
      enforceMinStageGreens: sc.advancedOptions?.enforceMinStageGreens ?? true,
      minVehicleActualGreenSec: sc.advancedOptions?.minVehicleActualGreenSec ?? 5,
      filterArrowDeductRedAmber: Boolean(sc.advancedOptions?.filterArrowDeductRedAmber ?? false),
      enableCustomCmax: Boolean(sc.advancedOptions?.enableCustomCmax),
      cMaxSec: sc.advancedOptions?.cMaxSec || 120,
      enableCustomPcuFactor: Boolean(sc.advancedOptions?.enableCustomPcuFactor),
      pcuFactor: sc.advancedOptions?.pcuFactor || 1.2,
      akcelikFlowPeriodHr: sc.advancedOptions?.akcelikFlowPeriodHr || 0.5,
      autoBalanceFlows: sc.advancedOptions?.autoBalanceFlows ?? true,
      autoBalanceInteger: sc.advancedOptions?.autoBalanceInteger ?? true,
    },
  };
}

export function migrateAndNormalizeProject(proj: RcProject): RcProject {
  const normalizedScenarios = (proj.scenarios ?? []).map(migrateAndNormalizeScenario);
  const validActive = normalizedScenarios.some((s) => s.id === proj.activeScenarioId)
    ? proj.activeScenarioId
    : normalizedScenarios[0]?.id ?? '';
  return {
    ...proj,
    meta: proj.meta,
    scenarios: normalizedScenarios,
    activeScenarioId: validActive,
  };
}

export function loadProjectsFromStorage(): {
  projects: RcProject[];
  activeProjectId: string;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const activeId = localStorage.getItem(ACTIVE_PROJECT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RcProject[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const normalized = parsed.map(migrateAndNormalizeProject);
        const validActive = normalized.some((p) => p.id === activeId)
          ? activeId!
          : normalized[0].id;
        return { projects: normalized, activeProjectId: validActive };
      }
    }

    // Check legacy storage versions and migrate custom user projects automatically
    for (const legacy of LEGACY_KEYS) {
      const legacyRaw = localStorage.getItem(legacy.projects);
      if (!legacyRaw) continue;
      const legacyParsed = JSON.parse(legacyRaw) as RcProject[];
      if (Array.isArray(legacyParsed) && legacyParsed.length > 0) {
        const customProjects = legacyParsed
          .filter(
            (p) =>
              p &&
              p.id !== 'proj-cswr-3380' &&
              Array.isArray(p.scenarios) &&
              p.scenarios.length > 0,
          )
          .map(migrateAndNormalizeProject);
        const sample = createCswrSampleProject();
        const migrated = [sample, ...customProjects];
        const legacyActive = localStorage.getItem(legacy.active);
        const validActive = migrated.some((p) => p.id === legacyActive)
          ? legacyActive!
          : sample.id;
        saveProjectsToStorage(migrated, validActive);
        return { projects: migrated, activeProjectId: validActive };
      }
    }
  } catch {
    // Fallback to CSWR sample on corrupt storage
  }
  const sample = createCswrSampleProject();
  return { projects: [sample], activeProjectId: sample.id };
}

export function saveProjectsToStorage(projects: RcProject[], activeProjectId: string): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
    localStorage.setItem(ACTIVE_PROJECT_KEY, activeProjectId);
    return true;
  } catch {
    return false;
  }
}

export function downloadProjectJson(project: RcProject): void {
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safe = `${project.meta.jcnNo || 'RC'}_${project.meta.jcnName || 'Project'}`.replace(
    /[^A-Za-z0-9_-]+/g,
    '_',
  );
  a.href = url;
  a.download = `${safe}.rc.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseImportedProjectJson(rawText: string): RcProject {
  const parsed = JSON.parse(rawText) as RcProject;
  if (!parsed || !parsed.meta || !Array.isArray(parsed.scenarios) || parsed.scenarios.length === 0) {
    throw new Error('Invalid RC project JSON structure');
  }
  const suffix = Date.now().toString(36);
  return migrateAndNormalizeProject({
    ...parsed,
    id: `${parsed.id || 'proj'}-${suffix}`,
    updatedAt: new Date().toISOString(),
  });
}
