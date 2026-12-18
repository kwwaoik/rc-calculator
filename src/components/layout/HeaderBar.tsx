import {
  Activity,
  Copy,
  FileSpreadsheet,
  FolderPlus,
  GitCompare,
  Globe,
  HelpCircle,
  Info,
  ListChecks,
  Plus,
  Printer,
  Table2,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type { ChangeEvent } from 'react';
import { DICT } from '../../i18n/translations';
import type { JunctionTemplate, Language, RcProject } from '../../types/rc';

export type AppViewMode = 'wizard' | 'expert' | 'compare';

interface HeaderBarProps {
  projects: RcProject[];
  activeProject: RcProject;
  lang: Language;
  viewMode: AppViewMode;
  onChangeLang: (lang: Language) => void;
  onChangeView: (mode: AppViewMode) => void;
  onSelectProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onCreateTemplateProject: (tpl: JunctionTemplate) => void;
  onOpenQuickBuilder: () => void;
  onResetCswrSample: () => void;
  onSelectScenario: (id: string) => void;
  onAddScenario: () => void;
  onDuplicateScenario: (id: string) => void;
  onDeleteScenario: (id: string) => void;
  onExportExcel: () => void;
  onPrintPdf: () => void;
  onSaveJson: () => void;
  onImportJson: (raw: string) => void;
  onOpenAbout: () => void;
  onOpenGuide: () => void;
}

export function HeaderBar({
  projects,
  activeProject,
  lang,
  viewMode,
  onChangeLang,
  onChangeView,
  onSelectProject,
  onDeleteProject,
  onCreateTemplateProject,
  onOpenQuickBuilder,
  onResetCswrSample,
  onSelectScenario,
  onAddScenario,
  onDuplicateScenario,
  onDeleteScenario,
  onExportExcel,
  onPrintPdf,
  onSaveJson,
  onImportJson,
  onOpenAbout,
  onOpenGuide,
}: HeaderBarProps) {
  const t = DICT[lang];

  const handleJsonUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header className="header-bar no-print">
      <div className="header-inner">
        <div className="header-top-row">
          {/* Brand */}
          <div className="brand-group">
            <div className="brand-mark">
              <Activity size={20} />
            </div>
            <div>
              <h1 className="brand-title">{t.appTitle}</h1>
              <p className="brand-subtitle">{t.appSubtitle}</p>
            </div>
          </div>

          {/* Project & Global Actions */}
          <div className="header-actions">
            <select
              className="select input-sm"
              style={{ width: 'auto', minWidth: 190, fontWeight: 600 }}
              aria-label={t.projectLabel}
              value={activeProject.id}
              onChange={(e) => onSelectProject(e.target.value)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.meta.jcnNo ? `J${p.meta.jcnNo}: ` : ''}
                  {p.meta.jcnName}
                </option>
              ))}
            </select>
            {projects.length > 1 && (
              <button
                type="button"
                className="btn btn-sm btn-danger-ghost"
                style={{ padding: '4px 6px' }}
                onClick={() => onDeleteProject(activeProject.id)}
                title={lang === 'zh' ? '刪除目前專案' : 'Delete active project'}
                aria-label={lang === 'zh' ? '刪除目前專案' : 'Delete active project'}
              >
                <Trash2 size={13} />
              </button>
            )}

            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={onOpenQuickBuilder}
              title={
                lang === 'zh'
                  ? '3 步視覺化快速建立新路口'
                  : 'Build a new junction in 3 visual steps'
              }
            >
              <Wand2 size={13} />
              {lang === 'zh' ? '快速起路口' : 'Quick Build'}
            </button>

            <select
              className="select input-sm"
              style={{ width: 'auto' }}
              value=""
              aria-label={t.newFromTemplate}
              onChange={(e) => {
                const v = e.target.value as JunctionTemplate | 'sample' | '';
                if (!v) return;
                if (v === 'sample') onResetCswrSample();
                else onCreateTemplateProject(v);
              }}
            >
              <option value="">+ {t.newFromTemplate}...</option>
              <optgroup label={lang === 'zh' ? '空白／預設骨架 (3m / r=10 / 0車流)' : 'Starter Templates (3m / r=10 / 0-Flow)'}>
                <option value="t-junction">
                  {lang === 'zh' ? 'T 字路口骨架 (3 臂 · 0 車流)' : '3-Arm T-Junction (Blank)'}
                </option>
                <option value="crossroad">
                  {lang === 'zh' ? '十字路口骨架 (4 臂 · 0 車流)' : '4-Arm Crossroad (Blank)'}
                </option>
                <option value="custom">
                  {lang === 'zh' ? '空白自訂路口 (2 臂 · 0 車流)' : 'Blank Custom Junction'}
                </option>
              </optgroup>
              <optgroup label={lang === 'zh' ? '示範參考路口 (含真實車流)' : 'Worked Sample Junctions'}>
                <option value="sample">{t.loadSampleCswr}</option>
                <option value="j1361">
                  {lang === 'zh'
                    ? '孭仔燈示範：J1361 柯士甸道 / 覺士道 (4期 9燈組)'
                    : "Filter Arrow Sample: J1361 Austin Rd / Cox's Rd (4-Stage, 9 SGs)"}
                </option>
                <option value="j3101">
                  {lang === 'zh'
                    ? '複雜示範：J3101 南昌街 / 歌和老街 (4期 16燈組)'
                    : 'Complex Sample: J3101 Nam Cheong St / Cornwall St (4-Stage, 16 SGs)'}
                </option>
              </optgroup>
            </select>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onChangeLang(lang === 'zh' ? 'en' : 'zh')}
            >
              <Globe size={14} />
              {t.langToggle}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onOpenGuide}
              title={lang === 'zh' ? '查看快速上手指南（Excel 對照）' : 'Quick Start Guide (Excel mapping)'}
              aria-label={lang === 'zh' ? '使用指南' : 'Guide'}
            >
              <HelpCircle size={14} />
              {lang === 'zh' ? '使用指南' : 'Guide'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={onOpenAbout}
              title={lang === 'zh' ? '關於本系統與版本資訊' : 'About & Version Info'}
              aria-label={lang === 'zh' ? '關於' : 'About'}
            >
              <Info size={14} />
              {lang === 'zh' ? '關於' : 'About'}
            </button>
          </div>
        </div>

        <div className="header-sub-row">
          {/* Scenario Tabs */}
          <div className="scenario-bar">
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-muted)' }}>
              {t.scenarioLabel}:
            </span>
            {activeProject.scenarios.map((sc) => {
              const active = sc.id === activeProject.activeScenarioId;
              return (
                <div
                  key={sc.id}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}
                >
                  <button
                    type="button"
                    className={`scenario-tab ${active ? 'active' : ''}`}
                    onClick={() => onSelectScenario(sc.id)}
                  >
                    <span>{sc.name}</span>
                  </button>
                  {activeProject.scenarios.length > 1 && active && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger-ghost"
                      style={{ padding: '4px 5px' }}
                      onClick={() => onDeleteScenario(sc.id)}
                      title={t.deleteScenario}
                      aria-label={t.deleteScenario}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onDuplicateScenario(activeProject.activeScenarioId)}
              title={t.duplicateScenario}
            >
              <Copy size={13} />
              {lang === 'zh' ? '複製情境' : 'Clone'}
            </button>
            <button type="button" className="btn btn-sm" onClick={onAddScenario}>
              <Plus size={13} />
              {lang === 'zh' ? '新情境' : 'Add'}
            </button>
          </div>

          {/* Mode Switcher + Export Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="view-switcher" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'wizard'}
                className={`view-tab ${viewMode === 'wizard' ? 'active' : ''}`}
                onClick={() => onChangeView('wizard')}
              >
                <ListChecks size={14} />
                {t.navWizard}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'expert'}
                className={`view-tab ${viewMode === 'expert' ? 'active' : ''}`}
                onClick={() => onChangeView('expert')}
              >
                <Table2 size={14} />
                {t.navExpert}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'compare'}
                className={`view-tab ${viewMode === 'compare' ? 'active' : ''}`}
                onClick={() => onChangeView('compare')}
              >
                <GitCompare size={14} />
                {t.navCompare}
              </button>
            </div>

            <button type="button" className="btn btn-sm btn-primary" onClick={onExportExcel}>
              <FileSpreadsheet size={14} />
              Excel
            </button>
            <button type="button" className="btn btn-sm" onClick={onPrintPdf}>
              <Printer size={14} />
              PDF
            </button>
            <button type="button" className="btn btn-sm" onClick={onSaveJson} title={t.saveJson}>
              <FolderPlus size={14} />
              JSON
            </button>
            <label className="btn btn-sm" style={{ cursor: 'pointer' }} title={t.loadJson}>
              <Upload size={14} />
              {lang === 'zh' ? '匯入' : 'Import'}
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleJsonUpload}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>
      </div>
    </header>
  );
}
