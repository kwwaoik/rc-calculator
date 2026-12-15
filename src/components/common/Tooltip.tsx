import { useState } from 'react';
import { TOOLTIPS } from '../../i18n/translations';
import type { Language } from '../../types/rc';

interface TooltipProps {
  tipKey: string;
  lang: Language;
}

export function Tooltip({ tipKey, lang }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const info = TOOLTIPS[tipKey];
  if (!info) return null;

  return (
    <span
      className="tooltip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="tooltip-trigger"
        aria-label={lang === 'zh' ? info.titleZh : info.titleEn}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        ?
      </button>
      {open && (
        <div className="tooltip-popover" role="tooltip">
          <div className="tooltip-title">{lang === 'zh' ? info.titleZh : info.titleEn}</div>
          <div>{lang === 'zh' ? info.bodyZh : info.bodyEn}</div>
          {info.clause && <div className="tooltip-clause">{info.clause}</div>}
        </div>
      )}
    </span>
  );
}
