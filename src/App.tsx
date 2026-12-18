import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Zap,
} from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AboutDialog } from './components/common/AboutDialog';
import { AlertsPanel } from './components/common/AlertsPanel';
import { ConfirmDialog, type ConfirmDialogProps } from './components/common/ConfirmDialog';
import { KpiStrip } from './components/common/KpiStrip';
import {
  QuickStartGuideDialog,
  hasSeenQuickStartGuide,
  markQuickStartGuideSeen,
} from './components/common/QuickStartGuideDialog';
import { CycleTimingBar } from './components/diagrams/CycleTimingBar';
import { JunctionDiagramSvg } from './components/diagrams/JunctionDiagramSvg';
import { StagePhasingSvg } from './components/diagrams/StagePhasingSvg';
import { HeaderBar, type AppViewMode } from './components/layout/HeaderBar';
import {
  applyDynamicPrintPageRule,
  loadPrintSettings,
  savePrintSettings,
  type PrintSettings,
} from './components/print/printLayoutPlanner';
import { PrintOptionsDialog } from './components/print/PrintOptionsDialog';
import { PrintReport } from './components/print/PrintReport';
import { QuickJunctionBuilderModal } from './components/wizard/QuickJunctionBuilderModal';
import { Step1JunctionFlows } from './components/wizard/Step1JunctionFlows';
import { Step2StagesTiming } from './components/wizard/Step2StagesTiming';
import { Step3LaneGroups } from './components/wizard/Step3LaneGroups';
import { Step4ResultsReview } from './components/wizard/Step4ResultsReview';
import {
  createBlankScenario,
  createCswrSampleProject,
  createTemplateProject,
} from './data/presets';
import {
  autoAllocateGreenTimes,
  autoBalanceAllArms,
  getScenarioFlowSyncSummary,
} from './engine/laneBalancer';
import { calculateScenario } from './engine/rcCalculator';
import { DICT } from './i18n/translations';
import {
  downloadProjectJson,
  loadLanguageFromStorage,
  loadProjectsFromStorage,
  parseImportedProjectJson,
  saveLanguageToStorage,
  saveProjectsToStorage,
} from './storage/projectStorage';
import type {
  JunctionTemplate,
  Language,
  ProjectMeta,
  RcProject,
  ScenarioData,
  ScenarioDiagramLayout,
} from './types/rc';

const ScenarioCompareView = lazy(() =>
  import('./components/compare/ScenarioCompareView').then((m) => ({
    default: m.ScenarioCompareView,
  })),
);

const ExpertTableView = lazy(() =>
  import('./components/expert/ExpertTableView').then((m) => ({
    default: m.ExpertTableView,
  })),
);

type ActiveDialog =
  | { kind: 'delete-project'; projectId: string; projectName: string }
  | { kind: 'reset-sample' }
  | { kind: 'unbalanced-export'; target: 'Excel' | 'PDF'; issues: string[]; canFix: boolean }
  | {
      kind: 'missing-share-notes';
      target: 'Excel' | 'PDF';
      missing: string[];
      projectSnapshot?: RcProject;
    }
  | { kind: 'import-error' };

export function App() {
  const initial = useMemo(() => loadProjectsFromStorage(), []);
  const [projects, setProjects] = useState<RcProject[]>(initial.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initial.activeProjectId);
  const [lang, setLang] = useState<Language>(() => loadLanguageFromStorage());
  const [viewMode, setViewMode] = useState<AppViewMode>('wizard');
  const [wizardStep, setWizardStep] = useState<number>(0);
  const [selectedArmId, setSelectedArmId] = useState<string | undefined>(undefined);
  const [activeDialog, setActiveDialog] = useState<ActiveDialog | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(() => !hasSeenQuickStartGuide());
  const [quickBuilderOpen, setQuickBuilderOpen] = useState(false);
  const [quickCreatedProjectId, setQuickCreatedProjectId] = useState<string | null>(null);
  const [printSettings, setPrintSettings] = useState<PrintSettings>(() => loadPrintSettings());
  const [printOptionsOpen, setPrintOptionsOpen] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);

  useEffect(() => {
    savePrintSettings(printSettings);
    applyDynamicPrintPageRule(printSettings.paperSize);
  }, [printSettings]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId],
  );

  const activeScenario = useMemo(
    () =>
      activeProject.scenarios.find((s) => s.id === activeProject.activeScenarioId) ??
      activeProject.scenarios[0],
    [activeProject],
  );

  const result = useMemo(
    () => calculateScenario(activeScenario, activeProject.meta),
    [activeScenario, activeProject.meta],
  );

  const flowSync = useMemo(
    () => getScenarioFlowSyncSummary(activeScenario, result),
    [activeScenario, result],
  );

  useEffect(() => {
    setStorageWarning(!saveProjectsToStorage(projects, activeProjectId));
  }, [projects, activeProjectId]);

  useEffect(() => {
    saveLanguageToStorage(lang);
    document.documentElement.lang = lang === 'zh' ? 'zh-HK' : 'en';
  }, [lang]);

  const t = DICT[lang];

  const updateActiveProject = (updater: (prev: RcProject) => RcProject) => {
    setProjects((prevList) =>
      prevList.map((proj) =>
        proj.id === activeProject.id
          ? { ...updater(proj), updatedAt: new Date().toISOString() }
          : proj,
      ),
    );
  };

  const updateMeta = (patch: Partial<ProjectMeta>) => {
    updateActiveProject((proj) => ({
      ...proj,
      meta: { ...proj.meta, ...patch },
    }));
  };

  const updateActiveScenario = (updater: (prev: ScenarioData) => ScenarioData) => {
    updateActiveProject((proj) => ({
      ...proj,
      scenarios: proj.scenarios.map((sc) =>
        sc.id === activeScenario.id ? updater(sc) : sc,
      ),
    }));
  };

  const handleUpdateDiagramLayout = (
    layout: ScenarioDiagramLayout,
    syncAllScenarios: boolean,
  ) => {
    updateActiveProject((proj) => ({
      ...proj,
      scenarios: proj.scenarios.map((sc) =>
        syncAllScenarios || sc.id === activeScenario.id
          ? { ...sc, diagramLayout: JSON.parse(JSON.stringify(layout)) as ScenarioDiagramLayout }
          : sc,
      ),
    }));
  };

  const handleCreateTemplateProject = (tpl: JunctionTemplate) => {
    const proj = createTemplateProject(tpl);
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    setWizardStep(0);
    setViewMode('wizard');
  };

  const handleCreateQuickProject = (proj: RcProject) => {
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    setSelectedArmId(undefined);
    setViewMode('wizard');
    setWizardStep(0);
    setQuickBuilderOpen(false);
    setQuickCreatedProjectId(proj.id);
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  };

  const handleDeleteProject = (id: string) => {
    if (projects.length <= 1) return;
    const target = projects.find((p) => p.id === id);
    setActiveDialog({
      kind: 'delete-project',
      projectId: id,
      projectName: target?.meta.jcnName || id,
    });
  };

  const executeDeleteProject = (id: string) => {
    const remaining = projects.filter((p) => p.id !== id);
    if (remaining.length === 0) return;
    setProjects(remaining);
    if (activeProjectId === id || !remaining.some((p) => p.id === activeProjectId)) {
      setActiveProjectId(remaining[0].id);
      setSelectedArmId(undefined);
    }
  };

  const executeResetCswrSample = () => {
    const existing = projects.find((p) => p.id === 'proj-cswr-3380');
    const fresh = createCswrSampleProject();
    if (existing) {
      setProjects((prev) => prev.map((p) => (p.id === 'proj-cswr-3380' ? fresh : p)));
    } else {
      setProjects((prev) => [fresh, ...prev]);
    }
    setActiveProjectId(fresh.id);
    setSelectedArmId(undefined);
    setWizardStep(0);
  };

  const handleResetCswrSample = () => {
    if (projects.some((p) => p.id === 'proj-cswr-3380')) {
      setActiveDialog({ kind: 'reset-sample' });
    } else {
      executeResetCswrSample();
    }
  };

  const handleAddScenario = () => {
    const sc = createBlankScenario(`Scenario ${activeProject.scenarios.length + 1}`);
    updateActiveProject((proj) => ({
      ...proj,
      scenarios: [...proj.scenarios, sc],
      activeScenarioId: sc.id,
    }));
    setSelectedArmId(undefined);
    if (viewMode === 'wizard') setWizardStep(0);
  };

  const handleDuplicateScenario = (sourceId: string) => {
    const source = activeProject.scenarios.find((s) => s.id === sourceId) ?? activeScenario;
    const newId = `sc-${Date.now().toString(36)}`;
    const cloned: ScenarioData = JSON.parse(JSON.stringify(source));
    cloned.id = newId;
    cloned.name = `${source.name} (Copy)`;
    updateActiveProject((proj) => ({
      ...proj,
      scenarios: [...proj.scenarios, cloned],
      activeScenarioId: newId,
    }));
  };

  const handleDeleteScenario = (id: string) => {
    if (activeProject.scenarios.length <= 1) return;
    updateActiveProject((proj) => {
      const remaining = proj.scenarios.filter((s) => s.id !== id);
      return {
        ...proj,
        scenarios: remaining,
        activeScenarioId: remaining[0].id,
      };
    });
  };

  const handleImportJson = (raw: string) => {
    try {
      const imported = parseImportedProjectJson(raw);
      setProjects((prev) => [imported, ...prev]);
      setActiveProjectId(imported.id);
    } catch {
      setActiveDialog({ kind: 'import-error' });
    }
  };

  const handleCloseGuide = () => {
    markQuickStartGuideSeen();
    setGuideOpen(false);
  };

  const goToWizardStep = (step: number) => {
    setWizardStep(step);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleJumpToStep3 = (armId?: string) => {
    if (armId) setSelectedArmId(armId);
    setViewMode('wizard');
    setWizardStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickBalanceScenario = () => {
    updateActiveScenario((prev) =>
      autoBalanceAllArms(prev, prev.advancedOptions?.autoBalanceInteger ?? true),
    );
  };

  const getMissingShareNoteLanes = (scenariosToCheck: ScenarioData[]): string[] => {
    const missing: string[] = [];
    for (const sc of scenariosToCheck) {
      for (const lg of sc.laneGroups) {
        if ((lg.shareEffectPcu || 0) !== 0 && !(lg.shareEffectNote ?? '').trim()) {
          const signVal = `${lg.shareEffectPcu > 0 ? '+' : ''}${lg.shareEffectPcu}`;
          const prefix = scenariosToCheck.length > 1 ? `${sc.name} — ` : '';
          missing.push(`${prefix}${lg.label} (${signVal} pcu/h)`);
        }
      }
    }
    return missing;
  };

  const getProjectBalanceIssues = (
    scenariosToCheck: ScenarioData[],
  ): { issues: string[]; canFix: boolean } => {
    const issues: string[] = [];
    let canFix = false;
    for (const sc of scenariosToCheck) {
      const scRes = calculateScenario(sc, activeProject.meta);
      const sync = getScenarioFlowSyncSummary(sc, scRes);
      const prefix = scenariosToCheck.length > 1 ? `${sc.name} — ` : '';
      for (const ab of sync.mismatchArms) {
        issues.push(
          lang === 'zh'
            ? `${prefix}${ab.armName}：車道分配總流量與需求不符`
            : `${prefix}${ab.armName}: assigned lane flows mismatch demand`,
        );
      }
      for (const ab of sync.imbalancedArms) {
        issues.push(
          lang === 'zh'
            ? `${prefix}${ab.armName}：並列共用車道 y 值未平衡 (Δy=${ab.ySpread.toFixed(3)})`
            : `${prefix}${ab.armName}: parallel lane y imbalanced (Δy=${ab.ySpread.toFixed(3)})`,
        );
      }
      if (sync.canFixWithAutoBalance) canFix = true;
    }
    return { issues, canFix };
  };

  const runExportExcel = async (projOverride?: RcProject) => {
    const { downloadProjectExcel } = await import('./export/excelExporter');
    await downloadProjectExcel(projOverride ?? activeProject);
  };

  const proceedExportAfterBalance = async (
    target: 'Excel' | 'PDF',
    projOverride?: RcProject,
  ) => {
    const proj = projOverride ?? activeProject;
    const targetScenarios =
      target === 'Excel'
        ? proj.scenarios
        : [proj.scenarios.find((s) => s.id === proj.activeScenarioId) ?? proj.scenarios[0]];
    const missing = getMissingShareNoteLanes(targetScenarios);
    if (missing.length > 0) {
      setActiveDialog({
        kind: 'missing-share-notes',
        target,
        missing,
        projectSnapshot: proj,
      });
      return;
    }
    if (target === 'Excel') {
      await runExportExcel(proj);
    } else {
      setPrintOptionsOpen(true);
    }
  };

  const handleConfirmPrint = () => {
    applyDynamicPrintPageRule(printSettings.paperSize);
    setPrintOptionsOpen(false);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => window.print());
    });
  };

  const handleExportExcel = async () => {
    const { issues, canFix } = getProjectBalanceIssues(activeProject.scenarios);
    if (issues.length > 0) {
      setActiveDialog({ kind: 'unbalanced-export', target: 'Excel', issues, canFix });
      return;
    }
    await proceedExportAfterBalance('Excel');
  };

  const handlePrintPdf = () => {
    const { issues, canFix } = getProjectBalanceIssues([activeScenario]);
    if (issues.length > 0) {
      setActiveDialog({ kind: 'unbalanced-export', target: 'PDF', issues, canFix });
      return;
    }
    void proceedExportAfterBalance('PDF');
  };

  const dialogProps: Omit<ConfirmDialogProps, 'open' | 'onCancel'> | null = (() => {
    if (!activeDialog) return null;
    if (activeDialog.kind === 'delete-project') {
      return {
        mode: 'confirm',
        tone: 'danger',
        title: lang === 'zh' ? '刪除專案' : 'Delete Project',
        message:
          lang === 'zh'
            ? `確定要刪除專案「${activeDialog.projectName}」嗎？此操作無法還原。`
            : `Delete project "${activeDialog.projectName}"? This action cannot be undone.`,
        confirmLabel: lang === 'zh' ? '確認刪除' : 'Delete Project',
        cancelLabel: lang === 'zh' ? '取消' : 'Cancel',
        onConfirm: () => {
          const targetId = activeDialog.projectId;
          setActiveDialog(null);
          executeDeleteProject(targetId);
        },
      };
    }
    if (activeDialog.kind === 'unbalanced-export') {
      return {
        mode: 'confirm',
        tone: 'warning',
        title:
          lang === 'zh'
            ? '車道流量尚未平衡'
            : 'Unbalanced Lane Flows Detected',
        message:
          lang === 'zh'
            ? `以下路臂的車道分配尚未與輸入需求同步，直接匯出 ${activeDialog.target} 會導致 R.C. 數值不準確：`
            : `The following arm(s) have unsynchronized lane flows. Exporting ${activeDialog.target} now may show inaccurate R.C.:`,
        bullets: activeDialog.issues,
        footerNote: activeDialog.canFix
          ? lang === 'zh'
            ? '建議點擊「自動平衡並繼續匯出」立即修正再輸出；如屬特定設計亦可選擇仍直接匯出。'
            : 'Click "Auto-Balance & Continue" to balance all unlocked lanes cleanly before exporting.'
          : lang === 'zh'
            ? '部分路臂缺少允許轉向車道或已全數鎖定車流，建議前往步驟 3 補齊車道箭咀後再匯出。'
            : 'Some arms lack matching lane turn arrows or have all lanes locked. Review Step 3 before exporting.',
        confirmLabel: activeDialog.canFix
          ? lang === 'zh'
            ? '自動平衡並繼續匯出'
            : 'Auto-Balance & Continue'
          : lang === 'zh'
            ? '前往步驟 3 修正'
            : 'Go to Step 3',
        secondaryLabel: lang === 'zh' ? '仍直接匯出' : 'Export Anyway',
        cancelLabel: lang === 'zh' ? '返回檢查' : 'Go Back',
        onConfirm: () => {
          const target = activeDialog.target;
          const canFix = activeDialog.canFix;
          setActiveDialog(null);
          if (!canFix) {
            handleJumpToStep3(flowSync.missingCoverageArmIds[0] ?? flowSync.mismatchArms[0]?.armId);
            return;
          }
          const balancedProject: RcProject = {
            ...activeProject,
            updatedAt: new Date().toISOString(),
            scenarios: activeProject.scenarios.map((sc) =>
              autoBalanceAllArms(sc, sc.advancedOptions?.autoBalanceInteger ?? true),
            ),
          };
          setProjects((prev) =>
            prev.map((proj) => (proj.id === activeProject.id ? balancedProject : proj)),
          );
          void proceedExportAfterBalance(target, balancedProject);
        },
        onSecondary: () => {
          const target = activeDialog.target;
          setActiveDialog(null);
          void proceedExportAfterBalance(target);
        },
      };
    }
    if (activeDialog.kind === 'missing-share-notes') {
      return {
        mode: 'confirm',
        tone: 'warning',
        title:
          lang === 'zh'
            ? 'Share Effect 尚未填寫調整說明'
            : 'Missing Share Effect Notes',
        message:
          lang === 'zh'
            ? '以下車道已設定 Share Effect，但尚未填寫調整說明：'
            : 'The following lane(s) have a Share Effect adjustment without an explanation note:',
        bullets: activeDialog.missing,
        footerNote:
          lang === 'zh'
            ? `建議先補充考慮因素方便日後查閱。仍要繼續匯出 ${activeDialog.target} 嗎？`
            : `Recording the engineering factors is recommended. Continue exporting ${activeDialog.target}?`,
        confirmLabel:
          lang === 'zh'
            ? `仍要匯出 ${activeDialog.target}`
            : `Export ${activeDialog.target} Anyway`,
        cancelLabel: lang === 'zh' ? '返回補充' : 'Go Back',
        onConfirm: () => {
          const target = activeDialog.target;
          const snapshot = activeDialog.projectSnapshot;
          setActiveDialog(null);
          if (target === 'Excel') {
            void runExportExcel(snapshot);
          } else {
            setPrintOptionsOpen(true);
          }
        },
      };
    }
    if (activeDialog.kind === 'reset-sample') {
      return {
        mode: 'confirm',
        tone: 'warning',
        title: lang === 'zh' ? '重設內置示範路口' : 'Reset Built-in Sample Junction',
        message:
          lang === 'zh'
            ? '「J3380 Cheung Sha Wan Rd / Tai Nan West St」已存在。重設將會以預設示範資料覆蓋你對該專案的修改，確定要繼續嗎？'
            : '"J3380 Cheung Sha Wan Rd / Tai Nan West St" already exists. Resetting will overwrite your changes to that project. Continue?',
        confirmLabel: lang === 'zh' ? '重設為預設' : 'Reset Sample',
        cancelLabel: lang === 'zh' ? '取消' : 'Cancel',
        onConfirm: () => {
          setActiveDialog(null);
          executeResetCswrSample();
        },
      };
    }
    return {
      mode: 'alert',
      tone: 'danger',
      title: lang === 'zh' ? '匯入失敗' : 'Import Failed',
      message:
        lang === 'zh'
          ? '匯入失敗：請確認檔案為本系統匯出的 .rc.json 格式。'
          : 'Failed to import JSON: invalid RC project file.',
      confirmLabel: lang === 'zh' ? '知道了' : 'OK',
      cancelLabel: lang === 'zh' ? '關閉' : 'Close',
      onConfirm: () => setActiveDialog(null),
    };
  })();

  return (
    <div className="app-shell">
      <HeaderBar
        projects={projects}
        activeProject={activeProject}
        lang={lang}
        viewMode={viewMode}
        onChangeLang={setLang}
        onChangeView={setViewMode}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setSelectedArmId(undefined);
        }}
        onDeleteProject={handleDeleteProject}
        onCreateTemplateProject={handleCreateTemplateProject}
        onOpenQuickBuilder={() => setQuickBuilderOpen(true)}
        onResetCswrSample={handleResetCswrSample}
        onSelectScenario={(id) =>
          updateActiveProject((proj) => ({ ...proj, activeScenarioId: id }))
        }
        onAddScenario={handleAddScenario}
        onDuplicateScenario={handleDuplicateScenario}
        onDeleteScenario={handleDeleteScenario}
        onExportExcel={handleExportExcel}
        onPrintPdf={handlePrintPdf}
        onSaveJson={() => downloadProjectJson(activeProject)}
        onImportJson={handleImportJson}
        onOpenAbout={() => setAboutOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
      />

      {storageWarning && (
        <div
          className="no-print"
          role="alert"
          style={{
            background: '#fffbeb',
            borderBottom: '1px solid #fcd34d',
            color: '#92400e',
            padding: '8px 20px',
            fontSize: 12.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span>
            {lang === 'zh'
              ? '瀏覽器本地儲存空間（localStorage）可能已滿或受限，最新修改未必能自動保留，建議立即使用「匯出 JSON」備份。'
              : 'Local browser storage (localStorage) may be full or restricted — latest changes may not persist automatically. Please export JSON as backup.'}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setStorageWarning(false)}
          >
            {lang === 'zh' ? '知道了' : 'Dismiss'}
          </button>
        </div>
      )}

      <main className="main-container no-print">
        {viewMode !== 'compare' &&
          (flowSync.hasAnyFlowIssue || (flowSync.cycleMismatch && result.totalDemandPcu > 0)) && (
          <div
            className={`guardrail-banner ${flowSync.hasFlowMismatch ? 'error' : 'warning'}`}
            role="status"
          >
            {flowSync.hasAnyFlowIssue ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <AlertTriangle size={17} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>
                      {flowSync.hasFlowMismatch
                        ? lang === 'zh'
                          ? '車道流量尚未與需求同步，目前顯示的 R.C. / 飽和度可能尚未準確'
                          : 'Lane flows do not match approach demand — displayed R.C. & saturation may be stale'
                        : lang === 'zh'
                          ? '並列共用車道 y 值尚未平衡 (Δy > 0.015)'
                          : 'Parallel shared lane y-values are unbalanced (Δy > 0.015)'}
                    </strong>
                    <div style={{ fontSize: 12, opacity: 0.92, marginTop: 2 }}>
                      {lang === 'zh' ? '影響路臂：' : 'Affected arm(s): '}
                      {[...flowSync.mismatchArms, ...flowSync.imbalancedArms]
                        .map((a) => a.armName)
                        .join(lang === 'zh' ? '、' : ', ')}
                      {flowSync.missingCoverageArms.length > 0 &&
                        (lang === 'zh'
                          ? '（部分路臂尚未設定對應轉向箭咀或車道全數鎖定）'
                          : ' (missing matching lane arrow coverage or all lanes locked)')}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {flowSync.canFixWithAutoBalance && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={handleQuickBalanceScenario}
                    >
                      <Zap size={13} />
                      {lang === 'zh' ? '⚡ 立即自動平衡所有車道' : '⚡ Auto-Balance All Arms'}
                    </button>
                  )}
                  {(flowSync.missingCoverageArms.length > 0 || !flowSync.canFixWithAutoBalance) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        handleJumpToStep3(
                          flowSync.missingCoverageArmIds[0] ?? flowSync.mismatchArms[0]?.armId,
                        )
                      }
                    >
                      {lang === 'zh' ? '前往步驟 3 檢查車道箭咀' : 'Check Lane Arrows (Step 3)'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={17} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>
                      {lang === 'zh'
                        ? `綠燈＋間隔總和 (${result.allocatedCycleSumSec.toFixed(0)}s) 與週期 C (${result.cycleTimeSec}s) 未閉合`
                        : `Stage greens + intergreens (${result.allocatedCycleSumSec.toFixed(0)}s) ≠ Cycle C (${result.cycleTimeSec}s)`}
                    </strong>
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => updateActiveScenario((prev) => autoAllocateGreenTimes(prev))}
                >
                  <Zap size={13} />
                  {lang === 'zh' ? '⚡ 自動分配綠燈時間' : '⚡ Auto-Allocate Green'}
                </button>
              </>
            )}
          </div>
        )}

        {viewMode === 'wizard' && (
          <div className="wizard-layout">
            {/* Left Primary Wizard Content */}
            <div className="wizard-main">
              {/* Mobile KPI Strip */}
              <KpiStrip
                result={result}
                lang={lang}
                isNewJunction={activeProject.meta.isNewJunction}
                compact
                flowMismatch={flowSync.hasFlowMismatch}
                yImbalance={flowSync.hasYImbalance}
                canAutoBalance={flowSync.canFixWithAutoBalance}
                onQuickBalance={handleQuickBalanceScenario}
                onJumpToStep3={() =>
                  handleJumpToStep3(
                    flowSync.missingCoverageArmIds[0] ?? flowSync.mismatchArms[0]?.armId,
                  )
                }
              />

              {/* 4-Step Progress Stepper */}
              <nav className="stepper" aria-label="Calculation Steps">
                {t.wizardSteps.map((stepTitle, idx) => {
                  const active = wizardStep === idx;
                  const done = wizardStep > idx;
                  const stepStatus: 'ok' | 'warn' | 'error' = (() => {
                    if (idx === 0) {
                      return activeScenario.arms.length === 0 || result.totalDemandPcu <= 0
                        ? 'warn'
                        : 'ok';
                    }
                    if (idx === 1) {
                      return activeScenario.cycleTimeSec <= 0 || activeScenario.stages.length === 0
                        ? 'warn'
                        : 'ok';
                    }
                    if (idx === 2) {
                      if (flowSync.hasFlowMismatch) return 'error';
                      if (flowSync.hasYImbalance || activeScenario.laneGroups.length === 0) {
                        return 'warn';
                      }
                      return 'ok';
                    }
                    return flowSync.cycleMismatch ? 'warn' : 'ok';
                  })();
                  return (
                    <button
                      key={stepTitle}
                      type="button"
                      className={`step-btn ${active ? 'active' : done ? 'done' : ''}`}
                      onClick={() => goToWizardStep(idx)}
                    >
                      <span className="step-title">{stepTitle}</span>
                      {stepStatus !== 'ok' ? (
                        <span
                          className={`step-status-pill ${stepStatus}`}
                          aria-label={stepStatus === 'error' ? 'Error' : 'Attention'}
                        >
                          !
                        </span>
                      ) : !active ? (
                        <span className="step-status-pill ok" aria-hidden="true">
                          ✓
                        </span>
                      ) : null}
                      <span className="step-desc">{t.wizardStepDescs[idx]}</span>
                    </button>
                  );
                })}
              </nav>

              {wizardStep === 0 &&
                quickCreatedProjectId === activeProject.id &&
                result.totalDemandPcu === 0 && (
                  <div className="qjb-created-banner" role="status">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                      <span>
                        {lang === 'zh'
                          ? '新路口架構已建立！請於下方「1B」輸入各方向轉向車流（pcu/h），系統會即時自動平衡車道並計算 R.C.。'
                          : 'Junction skeleton created! Enter turning flows (pcu/h) in 1B below — lanes & Live R.C. will auto-balance automatically.'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      onClick={() => setQuickCreatedProjectId(null)}
                    >
                      {lang === 'zh' ? '知道了' : 'Dismiss'}
                    </button>
                  </div>
                )}

              {wizardStep === 0 && (
                <Step1JunctionFlows
                  meta={activeProject.meta}
                  scenario={activeScenario}
                  lang={lang}
                  selectedArmId={selectedArmId}
                  onSelectArm={setSelectedArmId}
                  onUpdateMeta={updateMeta}
                  onUpdateScenario={updateActiveScenario}
                />
              )}

              {wizardStep === 1 && (
                <Step2StagesTiming
                  scenario={activeScenario}
                  result={result}
                  lang={lang}
                  onUpdateScenario={updateActiveScenario}
                />
              )}

              {wizardStep === 2 && (
                <Step3LaneGroups
                  scenario={activeScenario}
                  result={result}
                  lang={lang}
                  selectedArmId={selectedArmId}
                  onSelectArm={setSelectedArmId}
                  onUpdateScenario={updateActiveScenario}
                />
              )}

              {wizardStep === 3 && (
                <Step4ResultsReview
                  scenario={activeScenario}
                  result={result}
                  lang={lang}
                  onUpdateScenario={updateActiveScenario}
                  onExportExcel={handleExportExcel}
                  onPrintPdf={handlePrintPdf}
                  onSaveJson={() => downloadProjectJson(activeProject)}
                />
              )}

              {/* Bottom Step Footer */}
              <div className="wizard-footer">
                <button
                  type="button"
                  className="btn"
                  disabled={wizardStep === 0}
                  onClick={() => goToWizardStep(Math.max(0, wizardStep - 1))}
                >
                  <ArrowLeft size={15} />
                  {t.back}
                </button>
                <span style={{ fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  {wizardStep + 1} / 4 — {t.wizardSteps[wizardStep]}
                </span>
                {wizardStep < 3 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => goToWizardStep(wizardStep + 1)}
                  >
                    {lang === 'zh'
                      ? [
                          '下一步：設定燈期與週期',
                          '下一步：設定行車線幾何',
                          '下一步：檢視結果與匯出',
                        ][wizardStep]
                      : [
                          'Next: Stages & Cycle',
                          'Next: Lanes & y-Balance',
                          'Next: Results & Export',
                        ][wizardStep]}
                    <ArrowRight size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleExportExcel}
                  >
                    <FileSpreadsheet size={15} />
                    {t.exportExcel}
                  </button>
                )}
              </div>
            </div>

            {/* Right Sticky Live Engineering Panel */}
            <aside className="wizard-sidebar">
              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">{t.summaryTitle}</h2>
                  <span className="badge badge-muted">
                    {activeProject.meta.jcnNo || 'JCN'} · {activeScenario.name}
                  </span>
                </div>
                <div className="card-body">
                  <KpiStrip
                    result={result}
                    lang={lang}
                    isNewJunction={activeProject.meta.isNewJunction}
                    flowMismatch={flowSync.hasFlowMismatch}
                    yImbalance={flowSync.hasYImbalance}
                    canAutoBalance={flowSync.canFixWithAutoBalance}
                    onQuickBalance={handleQuickBalanceScenario}
                    onJumpToStep3={() =>
                      handleJumpToStep3(
                        flowSync.missingCoverageArmIds[0] ?? flowSync.mismatchArms[0]?.armId,
                      )
                    }
                  />
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">{t.junctionDiagramTitle}</h2>
                </div>
                <div className="card-body">
                  <JunctionDiagramSvg
                    scenario={activeScenario}
                    result={result}
                    lang={lang}
                    title={`${activeProject.meta.jcnNo ? `J${activeProject.meta.jcnNo} · ` : ''}${activeProject.meta.jcnName} — ${activeScenario.name}`}
                    selectedArmId={selectedArmId}
                    onSelectArm={setSelectedArmId}
                    onUpdateLayout={handleUpdateDiagramLayout}
                    scenarioCount={activeProject.scenarios.length}
                  />
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">{t.cycleTimingTitle}</h2>
                </div>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <CycleTimingBar
                    scenario={activeScenario}
                    result={result}
                    lang={lang}
                    title={`${activeProject.meta.jcnNo ? `J${activeProject.meta.jcnNo} · ` : ''}${activeProject.meta.jcnName} — ${activeScenario.name}`}
                  />
                  <StagePhasingSvg scenario={activeScenario} result={result} lang={lang} />
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <h2 className="card-title">{t.alertsTitle}</h2>
                  <span className="badge badge-muted">{result.alerts.length}</span>
                </div>
                <div className="card-body">
                  <AlertsPanel alerts={result.alerts} lang={lang} />
                </div>
              </div>
            </aside>
          </div>
        )}

        {viewMode === 'expert' && (
          <Suspense
            fallback={
              <div className="card">
                <div className="card-body" style={{ color: 'var(--ink-muted)' }}>
                  {lang === 'zh' ? '正在載入專家總表...' : 'Loading Expert Table...'}
                </div>
              </div>
            }
          >
            <ExpertTableView
              meta={activeProject.meta}
              scenario={activeScenario}
              result={result}
              lang={lang}
              onUpdateScenario={updateActiveScenario}
            />
          </Suspense>
        )}

        {viewMode === 'compare' && (
          <Suspense
            fallback={
              <div className="card">
                <div className="card-body" style={{ color: 'var(--ink-muted)' }}>
                  {lang === 'zh' ? '正在載入情境比較...' : 'Loading Scenario Comparison...'}
                </div>
              </div>
            }
          >
            <ScenarioCompareView
              project={activeProject}
              lang={lang}
              onSelectScenario={(id) => {
                updateActiveProject((proj) => ({ ...proj, activeScenarioId: id }));
                setViewMode('wizard');
              }}
              onDuplicateScenario={handleDuplicateScenario}
            />
          </Suspense>
        )}
      </main>

      <PrintReport
        project={activeProject}
        scenario={activeScenario}
        result={result}
        printSettings={printSettings}
      />

      <PrintOptionsDialog
        open={printOptionsOpen}
        lang={lang}
        scenario={activeScenario}
        result={result}
        settings={printSettings}
        onChangeSettings={setPrintSettings}
        onConfirmPrint={handleConfirmPrint}
        onClose={() => setPrintOptionsOpen(false)}
      />

      {dialogProps && (
        <ConfirmDialog
          open
          onCancel={() => setActiveDialog(null)}
          {...dialogProps}
        />
      )}

      <QuickStartGuideDialog
        open={guideOpen}
        lang={lang}
        onClose={handleCloseGuide}
        onOpenQuickBuild={() => {
          handleCloseGuide();
          setQuickBuilderOpen(true);
        }}
      />

      <QuickJunctionBuilderModal
        open={quickBuilderOpen}
        lang={lang}
        onClose={() => setQuickBuilderOpen(false)}
        onCreateProject={handleCreateQuickProject}
      />

      <AboutDialog
        open={aboutOpen}
        lang={lang}
        onClose={() => setAboutOpen(false)}
      />
    </div>
  );
}

export default App;
