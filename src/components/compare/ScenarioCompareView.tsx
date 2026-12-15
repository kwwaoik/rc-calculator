import { Copy, Check } from 'lucide-react';
import { calculateScenario } from '../../engine/rcCalculator';
import type { Language, RcProject } from '../../types/rc';

interface ScenarioCompareViewProps {
  project: RcProject;
  lang: Language;
  onSelectScenario: (id: string) => void;
  onDuplicateScenario: (id: string) => void;
}

function getRcBadgeClass(rcPct: number, isNewJunction: boolean): string {
  if (!Number.isFinite(rcPct) || rcPct < 0) return 'badge-red';
  if (isNewJunction && rcPct < 25) return 'badge-amber';
  if (rcPct < 10) return 'badge-amber';
  return 'badge-green';
}

export function ScenarioCompareView({
  project,
  lang,
  onSelectScenario,
  onDuplicateScenario,
}: ScenarioCompareViewProps) {
  const isNewJunction = project.meta.isNewJunction;
  const rows = project.scenarios.map((sc) => ({
    scenario: sc,
    result: calculateScenario(sc, project.meta),
  }));

  const maxRc = Math.max(
    isNewJunction ? 25 : 15,
    ...rows.map((r) => Math.max(0, r.result.rcCyclePct, r.result.rcUltPct)),
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'zh'
                ? '多情境並排比較 Scenario Comparison'
                : 'Scenario Side-by-Side Comparison'}
            </h2>
            <p className="card-subtitle">
              {lang === 'zh'
                ? `同時比較各情境的儲備容量、飽和度及週期指標（${isNewJunction ? '新設路口門檻 ≥ 25%' : '現有路口參考門檻 ≥ 10%'}）`
                : `Compare Reserve Capacity, Sum(y), cycle timings, and saturation (${isNewJunction ? 'New junction target ≥ 25%' : 'Existing junction reference ≥ 10%'})`}
            </p>
          </div>
        </div>
        <div className="card-body">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{lang === 'zh' ? '情境 Scenario' : 'Scenario'}</th>
                  <th className="num">C (s)</th>
                  <th className="num">L (s)</th>
                  <th className="num">Total Flow</th>
                  <th className="num">Sum(y)</th>
                  <th className="num">Co (s)</th>
                  <th className="num">Cp (s)</th>
                  <th className="num">R.C.(C)</th>
                  <th className="num">R.C.ult</th>
                  <th className="num">Max X</th>
                  <th className="center">{lang === 'zh' ? '操作' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ scenario, result }) => {
                  const isActive = scenario.id === project.activeScenarioId;
                  return (
                    <tr
                      key={scenario.id}
                      style={{ background: isActive ? '#f4f8fd' : undefined }}
                    >
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <strong>{scenario.name}</strong>
                          {isActive && (
                            <span className="badge badge-navy">
                              <Check size={11} />
                              {lang === 'zh' ? '使用中' : 'Active'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="num">{result.cycleTimeSec}</td>
                      <td className="num">{result.lostTimeSec}</td>
                      <td className="num">{Math.round(result.totalFlowPcu).toLocaleString()}</td>
                      <td className="num">{result.sumY.toFixed(3)}</td>
                      <td className="num">
                        {Number.isFinite(result.coSec) ? result.coSec.toFixed(1) : '--'}
                      </td>
                      <td className="num">
                        {Number.isFinite(result.cpSec) ? result.cpSec.toFixed(1) : '--'}
                      </td>
                      <td className="num">
                        <span className={`badge ${getRcBadgeClass(result.rcCyclePct, isNewJunction)}`}>
                          {Number.isFinite(result.rcCyclePct) ? `${result.rcCyclePct.toFixed(1)}%` : '--'}
                        </span>
                      </td>
                      <td className="num">
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <span
                            className={`badge ${getRcBadgeClass(result.rcUltPct, isNewJunction)}`}
                            title={`Cmax = ${result.cMaxSec}s`}
                          >
                            {Number.isFinite(result.rcUltPct) ? `${result.rcUltPct.toFixed(1)}%` : '--'}
                          </span>
                          <span style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
                            ({result.cMaxSec}s)
                          </span>
                        </div>
                      </td>
                      <td className="num">
                        <span
                          className={`badge ${
                            result.maxDegreeOfSaturation >= 1
                              ? 'badge-red'
                              : result.maxDegreeOfSaturation > 0.9
                                ? 'badge-amber'
                                : 'badge-muted'
                          }`}
                        >
                          {result.maxDegreeOfSaturation.toFixed(3)}
                        </span>
                      </td>
                      <td className="center">
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onSelectScenario(scenario.id)}
                          >
                            {isActive
                              ? lang === 'zh'
                                ? '返回編輯'
                                : 'Open'
                              : lang === 'zh'
                                ? '編輯'
                                : 'Edit'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onDuplicateScenario(scenario.id)}
                            title={lang === 'zh' ? '複製情境（保留幾何只改流量）' : 'Duplicate scenario'}
                          >
                            <Copy size={13} />
                            {lang === 'zh' ? '複製' : 'Clone'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Visual Bar Comparison */}
          <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink-primary)' }}>
                {lang === 'zh'
                  ? '各情境儲備容量 R.C.(C) vs R.C.ult 圖示比較'
                  : 'Visual Reserve Capacity Comparison'}
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  fontSize: 11.5,
                  color: 'var(--ink-secondary)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: '#1b4d7e', display: 'inline-block' }} />
                  R.C.(C)
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: '#137a4b', display: 'inline-block' }} />
                  R.C.ult
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: '#c52828', display: 'inline-block' }} />
                  {lang === 'zh' ? '超負荷 (< 0%)' : 'Overloaded (< 0%)'}
                </span>
              </div>
            </div>
            {rows.map(({ scenario, result }) => {
              const wCycle = result.rcCyclePct < 0
                ? 6
                : Math.max(2, Math.min(100, (result.rcCyclePct / maxRc) * 100));
              const wUlt = result.rcUltPct < 0
                ? 6
                : Math.max(2, Math.min(100, (result.rcUltPct / maxRc) * 100));
              return (
                <div
                  key={`bar-${scenario.id}`}
                  style={{
                    padding: '10px 12px',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-sm)',
                    background: '#fcfdff',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: 12.5 }}>
                    <strong>{scenario.name}</strong>
                    <span className="tabular-nums">
                      R.C.(C):{' '}
                      <strong style={{ color: result.rcCyclePct < 0 ? '#c52828' : undefined }}>
                        {Number.isFinite(result.rcCyclePct) ? `${result.rcCyclePct.toFixed(1)}%` : '--'}
                      </strong>{' '}
                      · R.C.ult ({result.cMaxSec}s):{' '}
                      <strong style={{ color: result.rcUltPct < 0 ? '#c52828' : undefined }}>
                        {Number.isFinite(result.rcUltPct) ? `${result.rcUltPct.toFixed(1)}%` : '--'}
                      </strong>
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ height: 10, background: 'var(--bg-subtle)', borderRadius: 4, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${wCycle}%`,
                          height: '100%',
                          background: result.rcCyclePct < 0 ? '#c52828' : '#1b4d7e',
                        }}
                      />
                    </div>
                    <div style={{ height: 10, background: 'var(--bg-subtle)', borderRadius: 4, overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${wUlt}%`,
                          height: '100%',
                          background: result.rcUltPct < 0 ? '#c52828' : '#137a4b',
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
