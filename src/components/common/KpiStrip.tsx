import { AlertTriangle, Zap } from 'lucide-react';
import type { Language, ScenarioResult } from '../../types/rc';
import { Tooltip } from './Tooltip';

interface KpiStripProps {
  result: ScenarioResult;
  lang: Language;
  isNewJunction?: boolean;
  compact?: boolean;
  flowMismatch?: boolean;
  yImbalance?: boolean;
  canAutoBalance?: boolean;
  onQuickBalance?: () => void;
  onJumpToStep3?: () => void;
}

function getRcStatus(rc: number, isNewJunction?: boolean): 'ok' | 'warn' | 'bad' {
  if (!Number.isFinite(rc) || rc < 0) return 'bad';
  if (isNewJunction && rc < 25) return 'warn';
  if (rc < 10) return 'warn';
  return 'ok';
}

function getXStatus(maxX: number): 'ok' | 'warn' | 'bad' {
  if (maxX >= 1) return 'bad';
  if (maxX > 0.9) return 'warn';
  return 'ok';
}

export function KpiStrip({
  result,
  lang,
  isNewJunction,
  compact = false,
  flowMismatch = false,
  yImbalance = false,
  canAutoBalance = false,
  onQuickBalance,
  onJumpToStep3,
}: KpiStripProps) {
  const isBlank =
    result.laneResults.length === 0 ||
    result.cycleTimeSec <= 0 ||
    (result.sumY <= 0 && result.totalDemandPcu <= 0);
  const rcCycleStatus = isBlank ? 'ok' : getRcStatus(result.rcCyclePct, isNewJunction);
  const rcUltStatus = isBlank ? 'ok' : getRcStatus(result.rcUltPct, isNewJunction);
  const xStatus = isBlank ? 'ok' : getXStatus(result.maxDegreeOfSaturation);
  const hasSyncAlert = !isBlank && (flowMismatch || yImbalance);

  return (
    <div className={compact ? 'mobile-kpi-wrap' : 'kpi-wrap'}>
      {hasSyncAlert && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '7px 10px',
            borderRadius: 'var(--radius-sm)',
            background: flowMismatch ? 'var(--sig-red-bg)' : 'var(--sig-amber-bg)',
            border: `1px solid ${flowMismatch ? 'var(--sig-red-border)' : 'var(--sig-amber-border)'}`,
            color: flowMismatch ? 'var(--sig-red)' : 'var(--sig-amber)',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
            <span>
              {flowMismatch
                ? lang === 'zh'
                  ? '車道流量與需求不符，下方 R.C. 尚未準確'
                  : 'Lane flows mismatch demand — R.C. below is stale'
                : lang === 'zh'
                  ? '並列共用車道 y 值未平衡'
                  : 'Parallel shared lanes have unbalanced y'}
            </span>
          </span>
          {canAutoBalance && onQuickBalance ? (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ padding: '2px 8px', fontSize: 11.5 }}
              onClick={onQuickBalance}
            >
              <Zap size={11} />
              {lang === 'zh' ? '立即平衡' : 'Balance'}
            </button>
          ) : onJumpToStep3 ? (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: '2px 8px', fontSize: 11.5 }}
              onClick={onJumpToStep3}
            >
              {lang === 'zh' ? '前往步驟 3' : 'Go to Step 3'}
            </button>
          ) : null}
        </div>
      )}
      <div className={compact ? 'mobile-kpi-strip' : 'kpi-grid'}>
        <div className={`kpi-tile ${rcCycleStatus}`}>
        <div className="kpi-label">
          <span>{lang === 'zh' ? '現行週期 R.C.(C)' : 'R.C.(C)'}</span>
          {!compact && <Tooltip tipKey="reserveCapacity" lang={lang} />}
        </div>
        <div className="kpi-value">
          {!isBlank && Number.isFinite(result.rcCyclePct)
            ? `${result.rcCyclePct.toFixed(1)}%`
            : '--'}
        </div>
        <div className="kpi-sub">
          Ymax = {result.yMax.toFixed(3)} · C = {result.cycleTimeSec > 0 ? `${result.cycleTimeSec}s` : '--'}
        </div>
      </div>

      <div className={`kpi-tile ${rcUltStatus}`}>
        <div className="kpi-label">
          <span>
            {lang === 'zh'
              ? `極限 R.C.ult (${result.cMaxSec}s)`
              : `R.C.ult (${result.cMaxSec}s)`}
          </span>
        </div>
        <div className="kpi-value">
          {!isBlank && Number.isFinite(result.rcUltPct)
            ? `${result.rcUltPct.toFixed(1)}%`
            : '--'}
        </div>
        <div className="kpi-sub">Yult = {result.yUlt.toFixed(3)}</div>
      </div>

      <div className={`kpi-tile ${result.sumY >= 0.9 ? 'bad' : ''}`}>
        <div className="kpi-label">
          <span>{lang === 'zh' ? '總流率比 Sum(y)' : 'Sum(y) = Y'}</span>
          {!compact && <Tooltip tipKey="flowFactorY" lang={lang} />}
        </div>
        <div className="kpi-value">{result.sumY.toFixed(3)}</div>
        <div className="kpi-sub">
          {lang === 'zh' ? `損失時間 L = ${result.lostTimeSec}s` : `Loss time L = ${result.lostTimeSec}s`}
        </div>
      </div>

      <div className={`kpi-tile ${xStatus}`}>
        <div className="kpi-label">
          <span>{lang === 'zh' ? '最高飽和度 Max X' : 'Max Deg. Sat. X'}</span>
          {!compact && <Tooltip tipKey="degreeOfSaturation" lang={lang} />}
        </div>
        <div className="kpi-value">
          {!isBlank && Number.isFinite(result.maxDegreeOfSaturation)
            ? result.maxDegreeOfSaturation.toFixed(3)
            : '--'}
        </div>
        <div className="kpi-sub">
          {lang === 'zh'
            ? `總流量 ${Math.round(result.totalFlowPcu).toLocaleString()} pcu`
            : `Total ${Math.round(result.totalFlowPcu).toLocaleString()} pcu`}
        </div>
      </div>
    </div>
    </div>
  );
}
