import { useEffect, useMemo } from 'react';
import { isStraightOnlyLane } from '../../engine/rcCalculator';
import {
  getLaneStageDisplayLabel,
  resolveControllingPedStageDuration,
} from '../../engine/stageTiming';
import type { RcProject, ScenarioData, ScenarioResult } from '../../types/rc';
import { CycleTimingBar } from '../diagrams/CycleTimingBar';
import { JunctionDiagramSvg } from '../diagrams/JunctionDiagramSvg';
import { StagePhasingSvg } from '../diagrams/StagePhasingSvg';
import {
  applyDynamicPrintPageRule,
  planPrintLayout,
  type PrintSettings,
} from './printLayoutPlanner';

interface PrintReportProps {
  project: RcProject;
  scenario: ScenarioData;
  result: ScenarioResult;
  printSettings: PrintSettings;
}

export function PrintReport({
  project,
  scenario,
  result,
  printSettings,
}: PrintReportProps) {
  const meta = project.meta;

  useEffect(() => {
    applyDynamicPrintPageRule(printSettings.paperSize);
  }, [printSettings.paperSize]);

  const plan = useMemo(
    () => planPrintLayout(printSettings, scenario, result),
    [printSettings, scenario, result],
  );

  const hasDemand = result.sumY > 0 || result.totalDemandPcu > 0;
  const rcCycleDisplay = hasDemand ? `${result.rcCyclePct.toFixed(1)}%` : '--';
  const rcUltDisplay = hasDemand ? `${result.rcUltPct.toFixed(1)}%` : '--';

  const shareLanes = scenario.laneGroups.filter((lg) => (lg.shareEffectPcu || 0) !== 0);
  const diagramTitle = `${meta.jcnNo ? `J${meta.jcnNo} · ` : ''}${meta.jcnName} — ${scenario.name}`;

  const renderCalculationTables = () => (
    <>
      <div className="print-grid-top">
        <table className="print-table">
          <thead>
            <tr>
              <th>Stage</th>
              <th>Type</th>
              <th className="num">Int/Clr (s)</th>
              <th className="num">Ped SG (s)</th>
              <th className="num">Ped FG (s)</th>
              <th className="num">Crit y</th>
              <th className="num">Eff. g (s)</th>
              <th className="num">Actual G (s)</th>
            </tr>
          </thead>
          <tbody>
            {scenario.stages.map((st, idx) => {
              const sr = result.stageResults[idx];
              const isPed = st.type === 'pedestrian';
              const pedCtrl = isPed ? resolveControllingPedStageDuration(st, scenario) : null;
              return (
                <tr key={st.id}>
                  <td>
                    <strong>{st.label}</strong>
                  </td>
                  <td>{isPed ? 'Crit. Ped' : 'Vehicle'}</td>
                  <td className="num">
                    {isPed
                      ? pedCtrl!.intergreenSec
                      : (sr.controllingIntergreenSec ?? st.intergreenSec)}
                  </td>
                  <td className="num">{isPed ? pedCtrl!.minSgSec : '-'}</td>
                  <td className="num">{isPed ? pedCtrl!.fgSec : '-'}</td>
                  <td className="num">{isPed ? '-' : sr.criticalY.toFixed(3)}</td>
                  <td className="num">{isPed ? '-' : sr.effectiveGreenSec}</td>
                  <td className="num">
                    <strong>{isPed ? '0' : sr.actualGreenSec}</strong>
                  </td>
                </tr>
              );
            })}
            <tr>
              <td colSpan={2}>
                <strong>Cycle Sum Check</strong>
              </td>
              <td className="num" colSpan={3}>
                <strong>ΣInt/Ped = {result.totalIntergreenAndPedSec}s</strong>
              </td>
              <td className="num">
                <strong>{result.sumY.toFixed(3)}</strong>
              </td>
              <td className="num">
                <strong>L = {result.lostTimeSec}s</strong>
              </td>
              <td className="num">
                <strong>
                  {result.allocatedCycleSumSec}s {result.cycleBalanced ? '(=C)' : ''}
                </strong>
              </td>
            </tr>
          </tbody>
        </table>

        <table className="print-table">
          <tbody>
            <tr>
              <th>Vehicle Stages (N)</th>
              <td className="num">{result.numVehicleStages}</td>
              <th>Cycle Time (C)</th>
              <td className="num">{result.cycleTimeSec} s</td>
            </tr>
            <tr>
              <th>Sum(y) = Y</th>
              <td className="num">{result.sumY.toFixed(3)}</td>
              <th>Loss Time (L)</th>
              <td className="num">{result.lostTimeSec} s</td>
            </tr>
            <tr>
              <th>Total Flow</th>
              <td className="num">{Math.round(result.totalFlowPcu).toLocaleString()} pcu</td>
              <th>Co / Cm / Cp</th>
              <td className="num">
                {Number.isFinite(result.coSec) ? result.coSec.toFixed(1) : '--'} /{' '}
                {Number.isFinite(result.cmSec) ? result.cmSec.toFixed(1) : '--'} /{' '}
                {Number.isFinite(result.cpSec) ? result.cpSec.toFixed(1) : '--'} s
              </td>
            </tr>
            <tr>
              <th>Ymax (at C)</th>
              <td className="num">{result.yMax.toFixed(3)}</td>
              <th>R.C.(C)</th>
              <td className="num">
                <strong>{rcCycleDisplay}</strong>
              </td>
            </tr>
            <tr>
              <th>Yult (Cmax={result.cMaxSec}s)</th>
              <td className="num">{result.yUlt.toFixed(3)}</td>
              <th>R.C.ult</th>
              <td className="num">
                <strong>{rcUltDisplay}</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {result.criticalPath && result.criticalPath.length > 0 && (
        <div className="print-crit-strip">
          <strong>Critical Path:</strong>{' '}
          {result.criticalPath
            .map((edge) => {
              const stTag = edge.stageIds.join('+');
              if (edge.isFloorLocked) return `${stTag}: ${edge.governedBy ?? edge.laneLabel}`;
              if (edge.isPed) return `${stTag}: ${edge.laneLabel} (${edge.lostTimeSec}s)`;
              return `${stTag}: ${edge.laneLabel || 'Stage'} (y=${edge.y.toFixed(3)}, I=${edge.intergreenSec}s)`;
            })
            .join('  →  ')}{' '}
          &nbsp;|&nbsp; <strong>Y = {result.sumY.toFixed(3)}</strong> ·{' '}
          <strong>L = {result.lostTimeSec}s</strong>
        </div>
      )}

      <table className="print-table">
        <thead>
          <tr>
            <th>Movement</th>
            <th>Stg</th>
            <th className="num">W (m)</th>
            <th className="num">Lns</th>
            <th className="num">r (m)</th>
            <th>O/N</th>
            {scenario.advancedOptions.enableGradient && <th className="num">Slope%</th>}
            <th className="num">Str Sat</th>
            <th className="num">L</th>
            <th className="num">S</th>
            <th className="num">R</th>
            <th className="num">Total</th>
            <th className="num">f</th>
            <th className="num">Flare</th>
            <th className="num">Share</th>
            <th className="num">Rev Sat</th>
            <th className="num">y</th>
            <th className="num">g(req)</th>
            <th className="num">I(s)</th>
            <th className="num">g(in)</th>
            <th className="num">X</th>
            <th className="num">Delay</th>
            <th className="num">Queue</th>
          </tr>
        </thead>
        <tbody>
          {scenario.laneGroups.map((lg, idx) => {
            const lr = result.laneResults[idx];
            const shareText = lg.shareEffectPcu
              ? `${lg.shareEffectPcu > 0 ? '+' : ''}${lg.shareEffectPcu}`
              : '-';
            return (
              <tr key={lg.id}>
                <td>
                  <strong>{lg.label}</strong>
                </td>
                <td>{getLaneStageDisplayLabel(lg, scenario)}</td>
                <td className="num">{lg.laneWidthM.toFixed(2)}</td>
                <td className="num">{lg.numLanes}</td>
                <td className="num">{isStraightOnlyLane(lg) ? '-' : lg.turningRadiusM}</td>
                <td>
                  {[lg.opposing ? 'O' : '', lg.nearside === 'none' ? '' : lg.nearside]
                    .filter(Boolean)
                    .join('/') || '-'}
                </td>
                {scenario.advancedOptions.enableGradient && (
                  <td className="num">
                    {lg.uphillGradientPct ? `${lg.uphillGradientPct}%` : '-'}
                  </td>
                )}
                <td className="num">{Math.round(lr.straightAheadSatFlow)}</td>
                <td className="num">{lg.flowLeft.toFixed(0)}</td>
                <td className="num">{lg.flowStraight.toFixed(0)}</td>
                <td className="num">{lg.flowRight.toFixed(0)}</td>
                <td className="num">{lr.totalFlow.toFixed(0)}</td>
                <td className="num">{lr.turningProportion.toFixed(2)}</td>
                <td className="num">{lg.flareLengthM || '-'}</td>
                <td className="num">{shareText}</td>
                <td className="num">{Math.round(lr.revisedSatFlow)}</td>
                <td className="num">
                  {lr.y.toFixed(3)}
                  {lr.isCriticalInStage ? '*' : ''}
                </td>
                <td className="num">{lr.requiredGreenSec.toFixed(1)}</td>
                <td className="num">{lr.intergreenSec ?? 5}</td>
                <td className="num">{lr.effectiveGreenSec}</td>
                <td className="num">
                  <strong>{lr.degreeOfSaturation.toFixed(3)}</strong>
                </td>
                <td className="num">
                  {lr.activeDelaySec.toFixed(1)}s ({lr.delayModelUsed === 'akcelik' ? 'A' : 'W'})
                </td>
                <td className="num">
                  <strong>{lr.activeQueueLenM.toFixed(0)}m</strong>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );

  const renderShareNotes = () => {
    if (shareLanes.length === 0) return null;
    return (
      <div
        style={{
          border: '1px solid #cbd5e1',
          padding: '4px 8px',
          marginBottom: 6,
          fontSize: '7.5pt',
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 2 }}>
          Share Effect Adjustments &amp; Notes
        </div>
        {shareLanes.map((lg) => {
          const signVal = `${lg.shareEffectPcu > 0 ? '+' : ''}${lg.shareEffectPcu}`;
          const note = (lg.shareEffectNote ?? '').trim();
          return (
            <div key={lg.id}>
              <strong>{lg.label}</strong> ({signVal} pcu/h):{' '}
              {note || '(No explanation provided)'}
            </div>
          );
        })}
      </div>
    );
  };

  const renderPedTable = () => {
    if (
      !scenario.advancedOptions.enablePedestrianCheck ||
      scenario.pedestrianCrossings.length === 0
    ) {
      return null;
    }
    return (
      <table className="print-table" style={{ marginTop: 4 }}>
        <thead>
          <tr>
            <th>Pedestrian Crossing</th>
            <th>Stage</th>
            <th className="num">Width (m)</th>
            <th className="num">Speed (m/s)</th>
            <th className="num">Req SG/FG (s)</th>
            <th className="num">Provided (s)</th>
            <th className="num">Capacity (ped/h)</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {scenario.pedestrianCrossings.map((ped, idx) => {
            const pr = result.pedestrianResults[idx];
            const stageDisplay = pr.stageLabel ?? ped.stageId;
            const sgBadge = pr.sgCode ?? ped.sgCode;
            const timingOk = (pr.windowAdequate ?? true) && pr.timingAdequate;
            return (
              <tr key={ped.id}>
                <td>{sgBadge ? `SG ${sgBadge} · ${ped.name}` : ped.name}</td>
                <td>{stageDisplay}</td>
                <td className="num">{ped.crossingWidthM}</td>
                <td className="num">{ped.walkingSpeedMs}</td>
                <td className="num">
                  {pr.reqSgSec} + {pr.reqFgSec} = {pr.reqTotalSec}s
                </td>
                <td className="num">
                  {pr.actualSgSec !== undefined && pr.providedFgSec !== undefined
                    ? `${pr.actualSgSec} + ${pr.providedFgSec} = ${pr.providedTotalSec}s`
                    : `${pr.providedTotalSec}s`}
                </td>
                <td className="num">{Math.round(pr.crossingCapacityPph)}</td>
                <td>{timingOk && pr.capacityAdequate ? 'PASS' : 'CHECK'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  };

  return (
    <div
      className={`print-only-container print-paper-${plan.paperSize.toLowerCase()} ${
        plan.compactTables ? 'print-density-compact' : ''
      }`}
      aria-hidden="true"
    >
      {plan.sheets.map((sheet, sheetIdx) => {
        const totalPages = plan.sheets.length;
        const pageNum = sheetIdx + 1;
        return (
          <section key={`${sheet.kind}-${sheetIdx}`} className="print-sheet">
            {sheetIdx === 0 ? (
              <div className="print-header">
                <div>
                  <div style={{ fontSize: '8.5pt', fontWeight: 700, color: '#1b4d7e' }}>
                    TPDM VOL. 4 · TRAFFIC SIGNAL CALCULATION SHEET
                  </div>
                  <div style={{ fontSize: '12.5pt', fontWeight: 700, marginTop: 1 }}>
                    JCN {meta.jcnNo || '-'}: {meta.jcnName || 'Junction'} — {scenario.name}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: '8pt' }}>
                  <div>
                    Prepared By: <strong>{meta.preparedBy || '-'}</strong> &nbsp;|&nbsp; Date:{' '}
                    <strong>{meta.dateStr || '-'}</strong> &nbsp;|&nbsp;{' '}
                    <strong>
                      {plan.paperSize} {plan.density === 'compact' ? 'Compact' : 'Landscape'}
                    </strong>
                  </div>
                </div>
              </div>
            ) : (
              <div className="print-header print-header-slim">
                <div>
                  <div style={{ fontSize: '8pt', fontWeight: 700, color: '#1b4d7e' }}>
                    TPDM VOL. 4 · {sheet.titleEn.toUpperCase()}
                  </div>
                  <div style={{ fontSize: '11pt', fontWeight: 700 }}>
                    JCN {meta.jcnNo || '-'}: {meta.jcnName || 'Junction'} — {scenario.name}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: '8pt', color: '#475569' }}>
                  Page {pageNum} / {totalPages} · {plan.paperSize} Landscape
                </div>
              </div>
            )}

            {sheet.includeLaneTable && renderCalculationTables()}
            {sheet.includeShareNotes && renderShareNotes()}

            {(sheet.kind === 'tables-and-diagrams' || sheet.kind === 'diagrams-2col') && (
              <>
                {sheet.kind === 'tables-and-diagrams' && sheet.includePedTable && renderPedTable()}
                <div className="print-diagrams-grid">
                  {sheet.diagramsLayout === 'flow-moc-left-ds2-right' ? (
                    <>
                      <div className="print-diagram-cell">
                        {sheet.junctionSize && (
                          <JunctionDiagramSvg
                            scenario={scenario}
                            result={result}
                            lang="en"
                            title={diagramTitle}
                            compact
                            printSizeMm={sheet.junctionSize}
                          />
                        )}
                        {sheet.mocSize && (
                          <div className="print-diagram-stack-gap">
                            <StagePhasingSvg
                              scenario={scenario}
                              result={result}
                              lang="en"
                              printSizeMm={sheet.mocSize}
                            />
                          </div>
                        )}
                      </div>
                      <div className="print-diagram-cell">
                        {sheet.ds2Size && (
                          <CycleTimingBar
                            scenario={scenario}
                            result={result}
                            lang="en"
                            title={diagramTitle}
                            compact
                            printSizeMm={sheet.ds2Size}
                          />
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="print-diagram-cell">
                        {sheet.junctionSize && (
                          <JunctionDiagramSvg
                            scenario={scenario}
                            result={result}
                            lang="en"
                            title={diagramTitle}
                            compact
                            printSizeMm={sheet.junctionSize}
                          />
                        )}
                      </div>
                      <div className="print-diagram-cell">
                        {sheet.ds2Size && (
                          <CycleTimingBar
                            scenario={scenario}
                            result={result}
                            lang="en"
                            title={diagramTitle}
                            compact
                            printSizeMm={sheet.ds2Size}
                          />
                        )}
                        {sheet.mocSize && (
                          <div className="print-diagram-stack-gap">
                            <StagePhasingSvg
                              scenario={scenario}
                              result={result}
                              lang="en"
                              printSizeMm={sheet.mocSize}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}

            {sheet.kind === 'flow-only' && sheet.junctionSize && (
              <div className="print-diagram-center">
                <JunctionDiagramSvg
                  scenario={scenario}
                  result={result}
                  lang="en"
                  title={diagramTitle}
                  compact
                  printSizeMm={sheet.junctionSize}
                />
              </div>
            )}

            {sheet.kind === 'ds2-only' && sheet.ds2Size && (
              <div className="print-diagram-center">
                <CycleTimingBar
                  scenario={scenario}
                  result={result}
                  lang="en"
                  title={diagramTitle}
                  compact
                  printSizeMm={sheet.ds2Size}
                />
              </div>
            )}

            {sheet.kind === 'moc-and-ped' && (
              <>
                {sheet.mocSize && (
                  <div className="print-diagram-center">
                    <StagePhasingSvg
                      scenario={scenario}
                      result={result}
                      lang="en"
                      printSizeMm={sheet.mocSize}
                    />
                  </div>
                )}
                {sheet.includePedTable && renderPedTable()}
              </>
            )}

            {sheet.kind === 'tables-only' && sheet.includePedTable && renderPedTable()}

            <div className="print-footer">
              <span>
                Based on TPDM Vol. 4 (Aug 2026) · Delay Model: Webster (X &lt; 0.90) / Corrected
                Akcelik (X ≥ 0.90) · PCU = {result.pcuFactorUsed} · Queue = 6.0m/veh
              </span>
              <span>
                Page {pageNum} / {totalPages} · {plan.paperSize} Landscape · HK Reserve Capacity Calculator
              </span>
            </div>
          </section>
        );
      })}
    </div>
  );
}
