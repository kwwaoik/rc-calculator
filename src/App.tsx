import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { AboutDialog } from './components/common/AboutDialog';
import { AlertsPanel } from './components/common/AlertsPanel';
import { ConfirmDialog, type ConfirmDialogProps } from './components/common/ConfirmDialog';
import { KpiStrip } from './components/common/KpiStrip';
import { CycleTimingBar } from './components/diagrams/CycleTimingBar';
import { JunctionDiagramSvg } from './components/diagrams/JunctionDiagramSvg';
import { StagePhasingSvg } from './components/diagrams/StagePhasingSvg';
import { HeaderBar, type AppViewMode } from './components/layout/HeaderBar';
import { PrintReport } from './components/print/PrintReport';
import { Step1JunctionFlows } from './components/wizard/Step1JunctionFlows';
import { Step2StagesTiming } from './components/wizard/Step2StagesTiming';
import { Step3LaneGroups } from './components/wizard/Step3LaneGroups';
import { Step4ResultsReview } from './components/wizard/Step4ResultsReview';
import {
  createBlankScenario,
  createCswrSampleProject,
  createTemplateProject,
} from './data/presets';
import { calculateScenario } from './engine/rcCalculator';
import { DICT } from './i18n/translations';
import {
  downloadProjectJson,
  loadProjectsFromStorage,
  parseImportedProjectJson,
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
  | { kind: 'missing-share-notes'; target: 'Excel' | 'PDF'; missing: string[] }
  | { kind: 'import-error' };

export function App() {
  const initial = useMemo(() => loadProjectsFromStorage(), []);
  const [projects, setProjects] = useState<RcProject[]>(initial.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initial.activeProjectId);
  const [lang, setLang] = useState<Language>('zh');
  const [viewMode, setViewMode] = useState<AppViewMode>('wizard');
  const [wizardStep, setWizardStep] = useState<number>(0);
  const [selectedArmId, setSelectedArmId] = useState<string | undefined>(undefined);
  const [activeDialog, setActiveDialog] = useState<ActiveDialog | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);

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

  useEffect(() => {
    setStorageWarning(!saveProjectsToStorage(projects, activeProjectId));
  }, [projects, activeProjectId]);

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

  const runExportExcel = async () => {
    const { downloadProjectExcel } = await import('./export/excelExporter');
    await downloadProjectExcel(activeProject);
  };

  const handleExportExcel = async () => {
    const missing = getMissingShareNoteLanes(activeProject.scenarios);
    if (missing.length > 0) {
      setActiveDialog({ kind: 'missing-share-notes', target: 'Excel', missing });
      return;
    }
    await runExportExcel();
  };

  const handlePrintPdf = () => {
    const missing = getMissingShareNoteLanes([activeScenario]);
    if (missing.length > 0) {
      setActiveDialog({ kind: 'missing-share-notes', target: 'PDF', missing });
      return;
    }
    window.print();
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
          setActiveDialog(null);
          if (target === 'Excel') {
            void runExportExcel();
          } else {
            requestAnimationFrame(() => window.print());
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
              />

              {/* 4-Step Progress Stepper */}
              <nav className="stepper" aria-label="Calculation Steps">
                {t.wizardSteps.map((stepTitle, idx) => {
                  const active = wizardStep === idx;
                  const done = wizardStep > idx;
                  return (
                    <button
                      key={stepTitle}
                      type="button"
                      className={`step-btn ${active ? 'active' : done ? 'done' : ''}`}
                      onClick={() => setWizardStep(idx)}
                    >
                      <span className="step-title">{stepTitle}</span>
                      <span className="step-desc">{t.wizardStepDescs[idx]}</span>
                    </button>
                  );
                })}
              </nav>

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
                  onClick={() => setWizardStep((s) => Math.max(0, s - 1))}
                >
                  <ArrowLeft size={15} />
                  {t.back}
                </button>
                <span style={{ fontSize: 12.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  {wizardStep + 1} / 4 — {t.wizardSteps[wizardStep]}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={wizardStep === 3}
                  onClick={() => setWizardStep((s) => Math.min(3, s + 1))}
                >
                  {t.next}
                  <ArrowRight size={15} />
                </button>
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

      <PrintReport project={activeProject} scenario={activeScenario} result={result} />

      {dialogProps && (
        <ConfirmDialog
          open
          onCancel={() => setActiveDialog(null)}
          {...dialogProps}
        />
      )}

      <AboutDialog
        open={aboutOpen}
        lang={lang}
        onClose={() => setAboutOpen(false)}
      />
    </div>
  );
}

export default App;
