import { Download, FileSpreadsheet, Printer, RotateCcw, Wand2 } from 'lucide-react';
import { autoAllocateGreenTimes } from '../../engine/laneBalancer';
import { getLaneStageDisplayLabel } from '../../engine/stageTiming';
import { DICT } from '../../i18n/translations';
import type { Language, ScenarioData, ScenarioResult } from '../../types/rc';
import { CycleTimingBar } from '../diagrams/CycleTimingBar';
import { StagePhasingSvg } from '../diagrams/StagePhasingSvg';

interface Step4Props {
  scenario: ScenarioData;
  result: ScenarioResult;
  lang: Language;
  onUpdateScenario: (updater: (prev: ScenarioData) => ScenarioData) => void;
  onExportExcel: () => void;
  onPrintPdf: () => void;
  onSaveJson: () => void;
}

export function Step4ResultsReview({
  scenario,
  result,
  lang,
  onUpdateScenario,
  onExportExcel,
  onPrintPdf,
  onSaveJson,
}: Step4Props) {
  const t = DICT[lang];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* TD Summary Metrics Card */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '4A. 儲備容量與週期計算總結 (Summary)'
                : '4A. Reserve Capacity & Cycle Metrics Summary'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? '依 TPDM Vol. 4 標準彙整各項儲備容量、流率比與週期指標'
                : 'Summary of Reserve Capacity, flow ratios, and cycle metrics per TPDM Vol. 4'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={onExportExcel}>
              <FileSpreadsheet size={14} />
              {t.exportExcel}
            </button>
            <button type="button" className="btn btn-sm" onClick={onPrintPdf}>
              <Printer size={14} />
              {t.exportPdf}
            </button>
            <button type="button" className="btn btn-sm" onClick={onSaveJson}>
              <Download size={14} />
              {t.saveJson}
            </button>
          </div>
        </div>
        <div className="card-body">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: 10,
            }}
          >
            {[
              { label: 'Stages (Total / Veh)', val: `${result.stageResults.length} / ${result.numVehicleStages}` },
              { label: 'Cycle Time C', val: `${result.cycleTimeSec} s` },
              { label: 'Sum(y) = Y', val: result.sumY.toFixed(3) },
              { label: 'Loss Time L', val: `${result.lostTimeSec} s` },
              { label: 'Total Flow', val: `${Math.round(result.totalFlowPcu).toLocaleString()} pcu` },
              {
                label: 'Co (Optimum)',
                val: Number.isFinite(result.coSec) ? `${result.coSec.toFixed(1)} s` : '--',
              },
              {
                label: 'Cm (Minimum)',
                val: Number.isFinite(result.cmSec) ? `${result.cmSec.toFixed(1)} s` : '--',
              },
              {
                label: 'Cp (90% Prac)',
                val: Number.isFinite(result.cpSec) ? `${result.cpSec.toFixed(1)} s` : '--',
              },
              { label: `Yult (Cmax=${result.cMaxSec}s)`, val: result.yUlt.toFixed(3) },
              {
                label: 'R.C.ult',
                val:
                  result.laneResults.length > 0 &&
                  result.cycleTimeSec > 0 &&
                  (result.sumY > 0 || result.totalDemandPcu > 0) &&
                  Number.isFinite(result.rcUltPct)
                    ? `${result.rcUltPct.toFixed(1)}%`
                    : '--',
                accent:
                  result.laneResults.length > 0 &&
                  result.cycleTimeSec > 0 &&
                  (result.sumY > 0 || result.totalDemandPcu > 0)
                    ? result.rcUltPct < 0
                      ? 'var(--sig-red)'
                      : 'var(--sig-green)'
                    : undefined,
              },
              { label: 'Ymax (at C)', val: result.yMax.toFixed(3) },
              {
                label: 'R.C.(C)',
                val:
                  result.laneResults.length > 0 &&
                  result.cycleTimeSec > 0 &&
                  (result.sumY > 0 || result.totalDemandPcu > 0) &&
                  Number.isFinite(result.rcCyclePct)
                    ? `${result.rcCyclePct.toFixed(1)}%`
                    : '--',
                accent:
                  result.laneResults.length > 0 &&
                  result.cycleTimeSec > 0 &&
                  (result.sumY > 0 || result.totalDemandPcu > 0)
                    ? result.rcCyclePct < 0
                      ? 'var(--sig-red)'
                      : 'var(--sig-green)'
                    : undefined,
              },
            ].map((item) => (
              <div
                key={item.label}
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  {item.label}
                </div>
                <div
                  className="tabular-nums"
                  style={{
                    fontSize: 16,
                    fontWeight: 700,
                    marginTop: 2,
                    color: item.accent ?? 'var(--ink-primary)',
                  }}
                >
                  {item.val}
                </div>
              </div>
            ))}
          </div>

          {result.criticalPath && result.criticalPath.length > 0 && (
            <div
              style={{
                marginTop: 12,
                padding: '9px 11px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
              }}
            >
              <strong style={{ color: 'var(--ink-primary)', marginRight: 4 }}>
                {lang === 'zh' ? '關鍵路徑 (Critical Path):' : 'Critical Path:'}
              </strong>
              {result.criticalPath.map((edge, eIdx) => {
                const stTag = edge.stageIds.join('+');
                const pillClass = edge.isFloorLocked
                  ? 'badge badge-amber'
                  : edge.isPed
                    ? 'badge badge-ped'
                    : 'badge badge-navy';
                const text = edge.isFloorLocked
                  ? `${stTag}: ${edge.governedBy ?? edge.laneLabel}`
                  : edge.isPed
                    ? `${stTag}: ${edge.laneLabel} (${edge.lostTimeSec}s)`
                    : `${stTag}: ${edge.laneLabel || 'Stage'} (y=${edge.y.toFixed(3)}, I=${edge.intergreenSec}s)`;
                return (
                  <span
                    key={`${stTag}-${eIdx}`}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                  >
                    {eIdx > 0 && <span style={{ color: 'var(--ink-muted)' }}>→</span>}
                    <span className={pillClass} style={{ fontSize: 11.2, padding: '2px 7px' }}>
                      {text}
                    </span>
                  </span>
                );
              })}
              <span
                className="badge badge-muted tabular-nums"
                style={{ marginLeft: 'auto', fontSize: 11.2, fontWeight: 700 }}
              >
                Y = {result.sumY.toFixed(3)} · L = {result.lostTimeSec}s
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Stage Green Allocation & Timing Diagram */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '4B. 綠燈時間分配 (g) 與人工微調'
                : '4B. Green Time Allocation & Manual Stage Tuning'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? '系統預設按 y 比例自動分配並閉合週期 C；若需微調各燈期綠燈可於下表設定（各流向 LS / ECO 請於「2B-2」調整）'
                : 'Auto-allocates effective green proportionally to y (closing cycle sum to C); override stage greens below if needed (LS / ECO is set in Step 2B-2)'}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onUpdateScenario((prev) => autoAllocateGreenTimes(prev))}
          >
            <Wand2 size={14} />
            {t.autoAllocateGreen}
          </button>
        </div>
        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Stage</th>
                  <th>{lang === 'zh' ? '類型' : 'Type'}</th>
                  <th className="num">Critical y</th>
                  <th className="num">g (req)</th>
                  <th className="num">Auto g</th>
                  <th className="num">{lang === 'zh' ? '設定有效綠燈 g (s)' : 'Set Eff. g (s)'}</th>
                  <th className="num">{lang === 'zh' ? '實際綠燈 G = g-1' : 'Actual G'}</th>
                  <th className="num">Int / Ped</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {scenario.stages.map((st, idx) => {
                  const sr = result.stageResults[idx];
                  const isPed = st.type === 'pedestrian';
                  return (
                    <tr key={st.id}>
                      <td>
                        <strong>{st.label}</strong>
                      </td>
                      <td>
                        <span className={`badge ${isPed ? 'badge-ped' : 'badge-navy'}`}>
                          {isPed ? 'Crit. Ped' : 'Vehicle'}
                        </span>
                        {!isPed && sr.isFloorLocked && sr.governedBy && (
                          <div style={{ marginTop: 3 }}>
                            <span className="badge badge-amber" style={{ fontSize: 10 }}>
                              {sr.governedBy}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="num">
                        {isPed ? (
                          '--'
                        ) : (
                          <div>
                            <div>{sr.criticalY.toFixed(3)}</div>
                            {sr.criticalLaneLabel && !sr.isFloorLocked && (
                              <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                                {sr.criticalLaneLabel}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="num">{isPed ? '--' : sr.requiredGreenSec.toFixed(1)}</td>
                      <td className="num">{isPed ? '--' : `${sr.autoEffectiveGreenSec}s`}</td>
                      <td className="num">
                        {isPed ? (
                          '--'
                        ) : (
                          <input
                            type="number"
                            min={1}
                            max={scenario.cycleTimeSec}
                            className="input input-sm input-num"
                            style={{ width: 74, display: 'inline-block' }}
                            value={st.manualGreenSec ?? sr.effectiveGreenSec}
                            onChange={(e) => {
                              const v = parseInt(e.target.value, 10);
                              onUpdateScenario((prev) => ({
                                ...prev,
                                stages: prev.stages.map((s) =>
                                  s.id === st.id
                                    ? { ...s, manualGreenSec: Number.isNaN(v) ? undefined : Math.max(0, v) }
                                    : s,
                                ),
                              }));
                            }}
                          />
                        )}
                      </td>
                      <td className="num" style={{ fontWeight: 700 }}>
                        {isPed ? '0s' : `${sr.actualGreenSec}s`}
                      </td>
                      <td className="num">{sr.intergreenTotalSec}s</td>
                      <td className="center">
                        {!isPed && st.manualGreenSec !== undefined && (
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            title={lang === 'zh' ? '重設為自動值' : 'Reset to auto'}
                            onClick={() =>
                              onUpdateScenario((prev) => ({
                                ...prev,
                                stages: prev.stages.map((s) =>
                                  s.id === st.id ? { ...s, manualGreenSec: undefined } : s,
                                ),
                              }))
                            }
                          >
                            <RotateCcw size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={6}>
                    {lang === 'zh'
                      ? `週期閉合驗算 (ΣG + ΣInt/Ped vs C = ${result.cycleTimeSec}s)`
                      : `Cycle Closure Check (ΣG + ΣInt/Ped vs C = ${result.cycleTimeSec}s)`}
                  </td>
                  <td className="num">
                    {result.stageResults.reduce((acc, r) => acc + r.actualGreenSec, 0)}s
                  </td>
                  <td className="num">
                    {result.stageResults.reduce((acc, r) => acc + r.intergreenTotalSec, 0)}s
                  </td>
                  <td className="center">
                    <span className={`badge ${result.cycleBalanced ? 'badge-green' : 'badge-red'}`}>
                      {result.allocatedCycleSumSec}s {result.cycleBalanced ? '✓' : '≠ C'}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <CycleTimingBar
            scenario={scenario}
            result={result}
            lang={lang}
            title={`${scenario.name} — DS2 Cycle Time Diagram`}
          />
          <StagePhasingSvg scenario={scenario} result={result} lang={lang} />
        </div>
      </section>

      {/* Complete Lane Performance, Delay & Queue Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '4C. 各車道組飽和度 (X)、延誤 (d) 及排隊長度明細'
                : '4C. Lane Group Saturation (X), Delay & Queue Length Table'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? 'W = Webster（X < 0.90）；A = TPDM 修正版 Akcelik（X ≥ 0.90 自動切換）。'
                : 'W = Webster (X < 0.90); A = TPDM-corrected Akcelik (X ≥ 0.90).'}
            </p>
          </div>
        </div>
        <div className="card-body">
          <div className="table-wrap">
            <table className="data-table" style={{ fontSize: 12 }}>
              <thead>
                <tr>
                  <th
                    style={{
                      padding: '6px 6px',
                      position: 'sticky',
                      left: 0,
                      zIndex: 2,
                      background: 'var(--bg-subtle)',
                    }}
                  >
                    {lang === 'zh' ? '流向' : 'Mvmt'}
                  </th>
                  <th style={{ padding: '6px 5px' }}>Stage</th>
                  <th className="num" style={{ padding: '6px 5px' }}>
                    {lang === 'zh' ? '線' : 'Ln'}
                  </th>
                  <th className="num" style={{ padding: '6px 5px' }}>
                    {lang === 'zh' ? '流量' : 'Flow'}
                  </th>
                  <th className="num" style={{ padding: '6px 5px' }}>
                    {lang === 'zh' ? '飽和流' : 'Rev Sat'}
                  </th>
                  <th className="num" style={{ padding: '6px 5px' }}>y</th>
                  <th className="num" style={{ padding: '6px 5px' }}>g(req)</th>
                  <th className="num" style={{ padding: '6px 5px' }}>I(s)</th>
                  <th className="num" style={{ padding: '6px 5px' }}>g(in)</th>
                  <th className="num" style={{ padding: '6px 5px' }}>X</th>
                  <th className="num" style={{ padding: '6px 5px' }}>
                    {lang === 'zh' ? '延誤 d' : 'Delay'}
                  </th>
                  <th className="num" style={{ padding: '6px 6px' }}>
                    {lang === 'zh' ? '排隊' : 'Queue'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {scenario.laneGroups.map((lg, idx) => {
                  const lr = result.laneResults[idx];
                  const xBadge =
                    lr.degreeOfSaturation >= 1
                      ? 'badge-red'
                      : lr.degreeOfSaturation > 0.9
                        ? 'badge-amber'
                        : 'badge-green';
                  const modelTag = lr.delayModelUsed === 'akcelik' ? 'A' : 'W';
                  const modelTitle =
                    lr.delayModelUsed === 'akcelik'
                      ? 'Akcelik (TPDM Cl. 2.5.3)'
                      : 'Webster (TPDM Cl. 2.5.2)';

                  return (
                    <tr key={lg.id}>
                      <td
                        style={{
                          padding: '6px 6px',
                          position: 'sticky',
                          left: 0,
                          zIndex: 1,
                          background: '#ffffff',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <strong>{lg.label}</strong>
                      </td>
                      <td style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>
                        {getLaneStageDisplayLabel(lg, scenario)}
                      </td>
                      <td className="num" style={{ padding: '6px 5px' }}>{lg.numLanes}</td>
                      <td className="num" style={{ padding: '6px 5px' }}>{lr.totalFlow.toFixed(0)}</td>
                      <td className="num" style={{ padding: '6px 5px' }}>
                        {Math.round(lr.revisedSatFlow).toLocaleString()}
                      </td>
                      <td className="num" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>
                        {lr.y.toFixed(3)}
                        {lr.isCriticalInStage ? '*' : ''}
                      </td>
                      <td className="num" style={{ padding: '6px 5px' }}>
                        {lr.requiredGreenSec.toFixed(1)}
                      </td>
                      <td className="num tabular-nums" style={{ padding: '6px 5px' }}>
                        {lr.intergreenSec ?? 5}s
                      </td>
                      <td className="num" style={{ padding: '6px 5px', fontWeight: 700 }}>
                        {lr.effectiveGreenSec}s
                      </td>
                      <td className="num" style={{ padding: '6px 5px' }}>
                        <span className={`badge ${xBadge}`} style={{ fontSize: 11, padding: '2px 6px' }}>
                          {lr.degreeOfSaturation.toFixed(3)}
                        </span>
                      </td>
                      <td className="num tabular-nums" style={{ padding: '6px 5px', whiteSpace: 'nowrap' }}>
                        <span>{lr.activeDelaySec.toFixed(1)}s</span>{' '}
                        <span
                          className={`badge ${lr.delayModelUsed === 'akcelik' ? 'badge-amber' : 'badge-muted'}`}
                          style={{ fontSize: 10, padding: '1px 4px' }}
                          title={modelTitle}
                        >
                          {modelTag}
                        </span>
                      </td>
                      <td className="num" style={{ padding: '6px 6px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {lr.activeQueueLenM.toFixed(0)}m
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(() => {
            const shareLanes = scenario.laneGroups.filter((lg) => (lg.shareEffectPcu || 0) !== 0);
            if (shareLanes.length === 0) return null;
            return (
              <div
                style={{
                  marginTop: 12,
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12.5,
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 6, color: 'var(--ink-primary)' }}>
                  {lang === 'zh' ? 'Share Effect 調整說明' : 'Share Effect Notes'}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {shareLanes.map((lg) => {
                    const signVal = `${lg.shareEffectPcu > 0 ? '+' : ''}${lg.shareEffectPcu}`;
                    const note = (lg.shareEffectNote ?? '').trim();
                    return (
                      <div key={lg.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>
                          {lg.label} ({signVal} pcu/h):
                        </strong>
                        {note ? (
                          <span style={{ color: 'var(--ink-secondary)' }}>{note}</span>
                        ) : (
                          <span className="badge badge-amber">
                            {lang === 'zh'
                              ? '⚠ 尚未填寫說明，請返回步驟 3 補充'
                              : '⚠ Missing explanation — add in Step 3'}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      </section>
    </div>
  );
}
