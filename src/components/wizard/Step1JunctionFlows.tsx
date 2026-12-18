import { Plus, Trash2 } from 'lucide-react';
import { applyLiveAutoBalance } from '../../engine/laneBalancer';
import { syncArmLanesWithMovements } from '../../engine/stageTiming';
import type {
  ApproachArm,
  CompassDir,
  LaneGroup,
  Language,
  MovementDemand,
  ProjectMeta,
  ScenarioData,
  TurningType,
} from '../../types/rc';
import { NumericInput } from '../common/NumericInput';

interface Step1Props {
  meta: ProjectMeta;
  scenario: ScenarioData;
  lang: Language;
  selectedArmId?: string;
  onSelectArm: (armId: string) => void;
  onUpdateMeta: (patch: Partial<ProjectMeta>) => void;
  onUpdateScenario: (updater: (prev: ScenarioData) => ScenarioData) => void;
}

const COMPASS_OPTIONS: CompassDir[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function Step1JunctionFlows({
  meta,
  scenario,
  lang,
  selectedArmId,
  onSelectArm,
  onUpdateMeta,
  onUpdateScenario,
}: Step1Props) {

  const addArm = () => {
    const nextIdx = scenario.arms.length + 1;
    const usedDirs = new Set(scenario.arms.map((a) => a.direction));
    const fallbackDir = COMPASS_OPTIONS.find((d) => !usedDirs.has(d)) ?? 'S';
    const armId = `arm-${Date.now().toString(36)}`;
    const newArm: ApproachArm = {
      id: armId,
      name: `${lang === 'zh' ? '來車方向' : 'Approach'} ${nextIdx}`,
      shortCode: String(nextIdx),
      direction: fallbackDir,
      movements: [
        { id: `${nextIdx}a`, sgCode: String(nextIdx), turn: 'L', flowPcu: 0 },
        { id: `${nextIdx}b`, sgCode: String(nextIdx), turn: 'S', flowPcu: 0 },
      ],
    };
    onUpdateScenario((prev) => {
      const firstVehStageId =
        prev.stages.find((s) => s.type === 'vehicle')?.id ?? prev.stages[0]?.id ?? 'A';
      const defaultLane: LaneGroup = {
        id: `lg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        armId,
        label: `${nextIdx}a${nextIdx}b`,
        stageId: firstVehStageId,
        stageIds: [firstVehStageId],
        laneWidthM: 3.0,
        numLanes: 1,
        turningRadiusM: 10,
        opposing: false,
        nearside: 'N',
        uphillGradientPct: 0,
        flareLengthM: 0,
        shareEffectPcu: 0,
        allowedTurns: ['L', 'S'],
        flowLeft: 0,
        flowStraight: 0,
        flowRight: 0,
        greenOffsetSec: 0,
      };
      return {
        ...prev,
        arms: [...prev.arms, newArm],
        laneGroups: [...prev.laneGroups, defaultLane],
      };
    });
    onSelectArm(armId);
  };

  const removeArm = (armId: string) => {
    onUpdateScenario((prev) => {
      let nextDiagramLayout = prev.diagramLayout;
      if (prev.diagramLayout) {
        const nextArms = { ...prev.diagramLayout.arms };
        delete nextArms[armId];
        const nextMvs = { ...prev.diagramLayout.movements };
        const prefix = `${armId}::`;
        for (const k of Object.keys(nextMvs)) {
          if (k.startsWith(prefix)) delete nextMvs[k];
        }
        nextDiagramLayout = {
          ...prev.diagramLayout,
          arms: nextArms,
          movements: nextMvs,
        };
      }
      return {
        ...prev,
        arms: prev.arms.filter((a) => a.id !== armId),
        laneGroups: prev.laneGroups.filter((lg) => lg.armId !== armId),
        diagramLayout: nextDiagramLayout,
      };
    });
  };

  const updateArm = (armId: string, patch: Partial<ApproachArm>) => {
    onUpdateScenario((prev) => ({
      ...prev,
      arms: prev.arms.map((a) => (a.id === armId ? { ...a, ...patch } : a)),
    }));
  };

  const addMovement = (armId: string) => {
    onUpdateScenario((prev) => {
      const next: ScenarioData = {
        ...prev,
        arms: prev.arms.map((a) => {
          if (a.id !== armId) return a;
          const used = new Set(a.movements.map((m) => m.turn));
          const nextTurn: TurningType =
            (['L', 'S', 'R'] as TurningType[]).find((t) => !used.has(t)) ?? 'S';
          const suffix = String.fromCharCode(97 + a.movements.length);
          return {
            ...a,
            movements: [
              ...a.movements,
              { id: `${a.shortCode}${suffix}`, sgCode: a.shortCode, turn: nextTurn, flowPcu: 0 },
            ],
          };
        }),
      };
      return applyLiveAutoBalance(next, [armId]);
    });
  };

  const updateMovement = (armId: string, mvIdx: number, patch: Partial<MovementDemand>) => {
    onUpdateScenario((prev) => {
      let nextDiagramLayout = prev.diagramLayout;
      if (patch.id !== undefined && prev.diagramLayout) {
        const targetArm = prev.arms.find((a) => a.id === armId);
        const oldId = targetArm?.movements[mvIdx]?.id;
        if (oldId && oldId !== patch.id) {
          const oldKey = `${armId}::${oldId}`;
          const newKey = `${armId}::${patch.id}`;
          if (prev.diagramLayout.movements[oldKey] && !prev.diagramLayout.movements[newKey]) {
            const nextMvs = { ...prev.diagramLayout.movements };
            nextMvs[newKey] = nextMvs[oldKey];
            delete nextMvs[oldKey];
            nextDiagramLayout = { ...prev.diagramLayout, movements: nextMvs };
          }
        }
      }
      const next: ScenarioData = {
        ...prev,
        arms: prev.arms.map((a) => {
          if (a.id !== armId) return a;
          return {
            ...a,
            movements: a.movements.map((m, idx) => (idx === mvIdx ? { ...m, ...patch } : m)),
          };
        }),
        diagramLayout: nextDiagramLayout,
      };
      const synced = patch.turn !== undefined ? syncArmLanesWithMovements(next, armId) : next;
      return patch.flowPcu !== undefined || patch.turn !== undefined
        ? applyLiveAutoBalance(synced, [armId])
        : synced;
    });
  };

  const removeMovement = (armId: string, mvIdx: number) => {
    onUpdateScenario((prev) => {
      let nextDiagramLayout = prev.diagramLayout;
      if (prev.diagramLayout) {
        const targetArm = prev.arms.find((a) => a.id === armId);
        const removedId = targetArm?.movements[mvIdx]?.id;
        if (removedId) {
          const key = `${armId}::${removedId}`;
          if (prev.diagramLayout.movements[key]) {
            const nextMvs = { ...prev.diagramLayout.movements };
            delete nextMvs[key];
            nextDiagramLayout = { ...prev.diagramLayout, movements: nextMvs };
          }
        }
      }
      const next: ScenarioData = {
        ...prev,
        arms: prev.arms.map((a) => {
          if (a.id !== armId) return a;
          return {
            ...a,
            movements: a.movements.filter((_, idx) => idx !== mvIdx),
          };
        }),
        diagramLayout: nextDiagramLayout,
      };
      return applyLiveAutoBalance(syncArmLanesWithMovements(next, armId), [armId]);
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Project Metadata Card */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh' ? '1A. 路口基本資料' : '1A. Junction Metadata'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? '此資料會自動帶入匯出的 Excel 計算表及 PDF (A4 / A3) 列印報告表頭'
                : 'Appears in exported Excel calculation sheet and PDF (A4 / A3) engineering report'}
            </p>
          </div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={meta.isNewJunction}
              onChange={(e) => onUpdateMeta({ isNewJunction: e.target.checked })}
            />
            {lang === 'zh' ? '新設路口（啟用 25% R.C. / 90s 檢核）' : 'New Junction (25% RC / 90s check)'}
          </label>
        </div>
        <div className="card-body">
          <div className="form-grid">
            <label className="field">
              <span className="field-label">JCN No.</span>
              <input
                className="input"
                value={meta.jcnNo}
                onChange={(e) => onUpdateMeta({ jcnNo: e.target.value })}
                placeholder="e.g. 1234"
              />
            </label>
            <label className="field field-wide">
              <span className="field-label">{lang === 'zh' ? '路口名稱 JCN Name' : 'Junction Name'}</span>
              <input
                className="input"
                value={meta.jcnName}
                onChange={(e) => onUpdateMeta({ jcnName: e.target.value })}
                placeholder="e.g. Main Road / Side Street"
              />
            </label>
            <label className="field">
              <span className="field-label">{lang === 'zh' ? '情境名稱 Scenario' : 'Scenario Name'}</span>
              <input
                className="input"
                value={scenario.name}
                onChange={(e) =>
                  onUpdateScenario((prev) => ({ ...prev, name: e.target.value }))
                }
              />
            </label>
            <label className="field">
              <span className="field-label">{lang === 'zh' ? '編製 Prepared By' : 'Prepared By'}</span>
              <input
                className="input"
                value={meta.preparedBy}
                onChange={(e) => onUpdateMeta({ preparedBy: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">{lang === 'zh' ? '日期 Date' : 'Date'}</span>
              <input
                className="input"
                value={meta.dateStr}
                onChange={(e) => onUpdateMeta({ dateStr: e.target.value })}
                placeholder="YYYY-MM-DD"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Approach Arms & Movement Flows */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '1B. 各方向來車路臂與轉向車流 (pcu/h)'
                : '1B. Approach Arms & Turning Flow Demands (pcu/h)'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? '輸入路口每個方向的左轉 (L)、直行 (S)、右轉 (R) 總車流（已換算為 pcu/h）；修改後系統會自動同步至車道與右側 R.C. 結果'
                : 'Enter Left (L), Straight (S), and Right (R) traffic demands in pcu/h; edits auto-sync into lanes and live R.C.'}
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={addArm}>
            <Plus size={14} />
            {lang === 'zh' ? '新增來車方向' : 'Add Approach Arm'}
          </button>
        </div>

        <div className="card-body">
          {scenario.arms.length === 0 ? (
            <div
              style={{
                padding: '24px 16px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-subtle)',
                border: '1px dashed var(--border-strong)',
                textAlign: 'center',
                color: 'var(--ink-muted)',
                fontSize: 13.5,
              }}
            >
              {lang === 'zh'
                ? '此空白情境尚未建立來車方向。請點擊右上角「+ 新增來車方向」開始填寫各方向流量。'
                : 'This blank scenario has no approach arms yet. Click "+ Add Approach Arm" above to start entering traffic demands.'}
            </div>
          ) : (
            <div className="arm-list">
            {scenario.arms.map((arm) => {
              const armTotal = arm.movements.reduce((acc, m) => acc + (m.flowPcu || 0), 0);
              const isSelected = selectedArmId === arm.id;
              return (
                <div
                  key={arm.id}
                  className="arm-box"
                  style={{
                    borderColor: isSelected ? 'var(--accent-primary)' : undefined,
                    background: isSelected ? '#f8fbff' : undefined,
                  }}
                  onClick={() => onSelectArm(arm.id)}
                >
                  <div className="arm-box-head">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: 1 }}>
                      <input
                        className="input input-sm"
                        style={{ width: 52, textAlign: 'center', fontWeight: 700 }}
                        value={arm.shortCode}
                        title={lang === 'zh' ? '路臂代號' : 'Arm Code'}
                        onChange={(e) => updateArm(arm.id, { shortCode: e.target.value })}
                      />
                      <input
                        className="input input-sm"
                        style={{ minWidth: 180, maxWidth: 260, fontWeight: 600 }}
                        value={arm.name}
                        onChange={(e) => updateArm(arm.id, { name: e.target.value })}
                      />
                      <select
                        className="select input-sm"
                        style={{ width: 108 }}
                        value={arm.direction}
                        onChange={(e) =>
                          updateArm(arm.id, { direction: e.target.value as CompassDir })
                        }
                      >
                        {COMPASS_OPTIONS.map((d) => (
                          <option key={d} value={d}>
                            {lang === 'zh' ? `由 ${d} 駛入` : `From ${d}`}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="badge badge-navy tabular-nums">
                        {lang === 'zh' ? '總計' : 'Sum'}: {Math.round(armTotal).toLocaleString()} pcu/h
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => addMovement(arm.id)}
                      >
                        <Plus size={13} />
                        {lang === 'zh' ? '新流向' : 'Movement'}
                      </button>
                      {scenario.arms.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-ghost"
                          onClick={() => removeArm(arm.id)}
                          aria-label="Remove arm"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th style={{ width: 110 }}>{lang === 'zh' ? '流向編號 ID' : 'Movement ID'}</th>
                          <th style={{ width: 150 }}>{lang === 'zh' ? '轉向類別' : 'Turn Direction'}</th>
                          <th className="num" style={{ width: 150 }}>
                            {lang === 'zh' ? '流量 Demand (pcu/h)' : 'Demand (pcu/h)'}
                          </th>
                          <th>{lang === 'zh' ? '備註 Label' : 'Label'}</th>
                          <th style={{ width: 46 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {arm.movements.map((mv, mvIdx) => (
                          <tr key={`${arm.id}-${mvIdx}`}>
                            <td>
                              <input
                                className="input input-sm"
                                value={mv.id}
                                onChange={(e) =>
                                  updateMovement(arm.id, mvIdx, { id: e.target.value })
                                }
                              />
                            </td>
                            <td>
                              <select
                                className="select input-sm"
                                value={mv.turn}
                                onChange={(e) =>
                                  updateMovement(arm.id, mvIdx, {
                                    turn: e.target.value as TurningType,
                                  })
                                }
                              >
                                <option value="L">{lang === 'zh' ? 'L — 左轉 Left' : 'L — Left'}</option>
                                <option value="S">
                                  {lang === 'zh' ? 'S — 直行 Straight' : 'S — Straight'}
                                </option>
                                <option value="R">
                                  {lang === 'zh' ? 'R — 右轉 Right' : 'R — Right'}
                                </option>
                              </select>
                            </td>
                            <td>
                              <NumericInput
                                min={0}
                                fallback={0}
                                className="input input-sm input-num"
                                aria-label={`Movement ${mv.id} demand`}
                                value={mv.flowPcu}
                                onValueChange={(val) =>
                                  updateMovement(arm.id, mvIdx, { flowPcu: val })
                                }
                              />
                            </td>
                            <td>
                              <input
                                className="input input-sm"
                                value={mv.label ?? ''}
                                placeholder={lang === 'zh' ? '選填說明' : 'Optional note'}
                                onChange={(e) =>
                                  updateMovement(arm.id, mvIdx, { label: e.target.value })
                                }
                              />
                            </td>
                            <td className="center">
                              {arm.movements.length > 1 && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-danger-ghost"
                                  onClick={() => removeMovement(arm.id, mvIdx)}
                                  aria-label="Remove movement"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
