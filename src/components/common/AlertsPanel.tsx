import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { DICT } from '../../i18n/translations';
import type { EngineeringAlert, Language } from '../../types/rc';

interface AlertsPanelProps {
  alerts: EngineeringAlert[];
  lang: Language;
}

export function AlertsPanel({ alerts, lang }: AlertsPanelProps) {
  const t = DICT[lang];

  if (alerts.length === 0) {
    return (
      <div className="alert-item info" style={{ background: 'var(--sig-green-bg)', borderColor: 'var(--sig-green-border)', color: 'var(--sig-green)' }}>
        <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>{t.noAlerts}</span>
      </div>
    );
  }

  return (
    <div className="alert-list">
      {alerts.map((al) => (
        <div key={al.id} className={`alert-item ${al.severity}`}>
          {al.severity === 'error' ? (
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          ) : al.severity === 'warning' ? (
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          ) : (
            <Info size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          )}
          <div>
            <div>{lang === 'zh' ? al.messageZh : al.messageEn}</div>
            {al.clauseRef && (
              <div style={{ fontSize: 11, opacity: 0.8, marginTop: 2, fontFamily: 'var(--font-mono)' }}>
                {al.clauseRef}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
