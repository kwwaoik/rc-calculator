import type { Language, ScenarioResult } from '../../types/rc';
import { Tooltip } from './Tooltip';

interface KpiStripProps {
  result: ScenarioResult;
  lang: Language;
  isNewJunction?: boolean;
  compact?: boolean;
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

export function KpiStrip({ result, lang, isNewJunction, compact = false }: KpiStripProps) {
  const isBlank = result.laneResults.length === 0 || result.cycleTimeSec <= 0;
  const rcCycleStatus = isBlank ? 'ok' : getRcStatus(result.rcCyclePct, isNewJunction);
  const rcUltStatus = isBlank ? 'ok' : getRcStatus(result.rcUltPct, isNewJunction);
  const xStatus = isBlank ? 'ok' : getXStatus(result.maxDegreeOfSaturation);

  return (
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
        <div className="kpi-value">{result.maxDegreeOfSaturation.toFixed(3)}</div>
        <div className="kpi-sub">
          {lang === 'zh'
            ? `總流量 ${Math.round(result.totalFlowPcu).toLocaleString()} pcu`
            : `Total ${Math.round(result.totalFlowPcu).toLocaleString()} pcu`}
        </div>
      </div>
    </div>
  );
}
