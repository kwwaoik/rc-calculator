import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBlankScenario } from '../../data/presets';
import type { RcProject } from '../../types/rc';
import {
  loadLanguageFromStorage,
  loadProjectsFromStorage,
  migrateAndNormalizeScenario,
  parseImportedProjectJson,
  saveLanguageToStorage,
} from '../projectStorage';

describe('Project Storage Legacy Migration (:v4 -> :v5)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('migrates custom user projects from v4 to v5 while refreshing proj-cswr-3380 sample', () => {
    const store = new Map<string, string>();
    const mockStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k: string) => store.get(k) ?? null,
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      removeItem: (k: string) => {
        store.delete(k);
      },
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    vi.stubGlobal('localStorage', mockStorage);

    const legacySample: RcProject = {
      id: 'proj-cswr-3380',
      meta: {
        jcnNo: '3380',
        jcnName: 'Old Stale Sample',
        preparedBy: '',
        dateStr: '2024',
        isNewJunction: false,
      },
      scenarios: [createBlankScenario('Old AM')],
      activeScenarioId: '',
      updatedAt: '2024-01-01T00:00:00.000Z',
    };
    const customSc = createBlankScenario('Custom Peak');
    // Omit enableDetailedPedPhases and filterArrowDeductRedAmber intentionally to test normalization
    delete (customSc.advancedOptions as { enableDetailedPedPhases?: boolean }).enableDetailedPedPhases;
    delete (customSc.advancedOptions as { filterArrowDeductRedAmber?: boolean }).filterArrowDeductRedAmber;
    const legacyCustom: RcProject = {
      id: 'proj-user-custom-1',
      meta: {
        jcnNo: '9999',
        jcnName: 'User Custom Junction',
        preparedBy: 'Engineer',
        dateStr: '2026-01-01',
        isNewJunction: true,
      },
      scenarios: [customSc],
      activeScenarioId: customSc.id,
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    mockStorage.setItem(
      'hk-rc-calculator:projects:v4',
      JSON.stringify([legacySample, legacyCustom]),
    );
    mockStorage.setItem('hk-rc-calculator:activeProjectId:v4', 'proj-user-custom-1');

    const loaded = loadProjectsFromStorage();
    expect(loaded.activeProjectId).toBe('proj-user-custom-1');
    expect(loaded.projects).toHaveLength(2);

    const refreshedSample = loaded.projects.find((p) => p.id === 'proj-cswr-3380')!;
    expect(refreshedSample.scenarios[0].pedestrianCrossings).toHaveLength(6);

    const migratedCustom = loaded.projects.find((p) => p.id === 'proj-user-custom-1')!;
    expect(migratedCustom.meta.jcnName).toBe('User Custom Junction');
    expect(migratedCustom.scenarios[0].advancedOptions.enableDetailedPedPhases).toBe(false);
    expect(migratedCustom.scenarios[0].advancedOptions.filterArrowDeductRedAmber).toBe(false);
    expect(migratedCustom.scenarios[0].advancedOptions.autoBalanceFlows).toBe(true);
    expect(migratedCustom.scenarios[0].advancedOptions.autoBalanceInteger).toBe(true);

    // Persisted immediately to v5
    expect(mockStorage.getItem('hk-rc-calculator:projects:v5')).toBeTruthy();
    expect(mockStorage.getItem('hk-rc-calculator:activeProjectId:v5')).toBe(
      'proj-user-custom-1',
    );
  });

  it('preserves enforceMinStageGreens, minVehicleActualGreenSec, filterArrowDeductRedAmber, autoBalanceFlows, and autoBalanceInteger across normalization and JSON import', () => {
    const sc = createBlankScenario('Gmin & AutoBalance Check');
    sc.advancedOptions.enforceMinStageGreens = false;
    sc.advancedOptions.minVehicleActualGreenSec = 7;
    sc.advancedOptions.filterArrowDeductRedAmber = true;
    sc.advancedOptions.autoBalanceFlows = false;
    sc.advancedOptions.autoBalanceInteger = false;

    const normalized = migrateAndNormalizeScenario(sc);
    expect(normalized.advancedOptions.enforceMinStageGreens).toBe(false);
    expect(normalized.advancedOptions.minVehicleActualGreenSec).toBe(7);
    expect(normalized.advancedOptions.filterArrowDeductRedAmber).toBe(true);
    expect(normalized.advancedOptions.autoBalanceFlows).toBe(false);
    expect(normalized.advancedOptions.autoBalanceInteger).toBe(false);

    const proj: RcProject = {
      id: 'proj-gmin-test',
      meta: {
        jcnNo: '8888',
        jcnName: 'Test Gmin',
        preparedBy: 'QA',
        dateStr: '2026-12-14',
        isNewJunction: false,
      },
      scenarios: [sc],
      activeScenarioId: sc.id,
      updatedAt: '2026-12-14T00:00:00.000Z',
    };
    const imported = parseImportedProjectJson(JSON.stringify(proj));
    expect(imported.scenarios[0].advancedOptions.enforceMinStageGreens).toBe(false);
    expect(imported.scenarios[0].advancedOptions.minVehicleActualGreenSec).toBe(7);
    expect(imported.scenarios[0].advancedOptions.filterArrowDeductRedAmber).toBe(true);
    expect(imported.scenarios[0].advancedOptions.autoBalanceFlows).toBe(false);
    expect(imported.scenarios[0].advancedOptions.autoBalanceInteger).toBe(false);
  });

  it('defaults UI language to English (en) when unset and persists user language selection', () => {
    const store = new Map<string, string>();
    const mockStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k: string) => store.get(k) ?? null,
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      removeItem: (k: string) => {
        store.delete(k);
      },
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    vi.stubGlobal('localStorage', mockStorage);

    expect(loadLanguageFromStorage()).toBe('en');
    saveLanguageToStorage('zh');
    expect(loadLanguageFromStorage()).toBe('zh');
    saveLanguageToStorage('en');
    expect(loadLanguageFromStorage()).toBe('en');
  });
});
