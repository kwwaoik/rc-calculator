import type { Language } from '../types/rc';

export interface TooltipInfo {
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  clause?: string;
}

export const TOOLTIPS: Record<string, TooltipInfo> = {
  cycleTime: {
    titleZh: '週期時間 Cycle Time (C)',
    titleEn: 'Cycle Time (C)',
    clause: 'TPDM Cl. 2.4.6.4 / 2.4.9.2',
    bodyZh: '完整燈號循環一週所需的總秒數。香港一般市區現有路口上限為 120 秒；新建路口建議不超過 90 秒，並應不少於 Cm。',
    bodyEn: 'Total duration of one complete signal sequence. Maximum 120s for existing urban junctions (90s recommended limit for new junctions).',
  },
  intergreen: {
    titleZh: '燈期轉換綠燈間隔 Intergreen (I)',
    titleEn: 'Intergreen Period (I)',
    clause: 'TPDM Cl. 2.3.2.6 & Table I/II',
    bodyZh: '上一車流綠燈結束至下一車流綠燈開始之間的秒數（含 3s 黃燈 + 2s 紅黃燈 + 全紅清場）。一般最少 5 秒，實際失去時間為 (I - 1) 秒。',
    bodyEn: 'Time between end of green in one stage and start of green in next stage (3s amber + 2s red/amber + all-red). Minimum 5s; lost time contribution is (I - 1)s.',
  },
  critPed: {
    titleZh: '關鍵行人過路期 Critical Pedestrian Stage',
    titleEn: 'Critical Pedestrian Stage',
    clause: 'TPDM Cl. 2.4.4.2 & 3.2.5',
    bodyZh: '全行人過路階段（所有車流紅燈）。由安全過路清場時間、Steady Green (SG, 最少 5s) 及 Flashing Green (FG = 過路闊度 / 1.2m/s) 組成，全數計入損失時間 L。',
    bodyEn: 'All-red pedestrian phase. Total block = Clearance + Steady Green (min 5s) + Flashing Green (width / 1.2 m/s). Entire duration is lost time to vehicles.',
  },
  laneWidth: {
    titleZh: '行車線闊度 Lane Width (w)',
    titleEn: 'Lane Width (w)',
    clause: 'TPDM Cl. 2.4.2.1 & Table 2.2.3.2',
    bodyZh: '停止線處每條行車線的闊度（米）。TPDM 正常範圍 3.0m – 3.6m（市區可低至 2.7m）。基準 3.25m 每增減 1m，飽和流增減 100 pcu/h/線。',
    bodyEn: 'Lane width at stopline (m). Standard TPDM range is 3.0–3.6m (2.7m min in constrained urban areas). Adjusts base saturation flow by ±100 pcu/h per metre from 3.25m.',
  },
  nearside: {
    titleZh: '靠左行車線 / 單線入口 Nearside (N / NN)',
    titleEn: 'Nearside / Single-Lane Entry (N / NN)',
    clause: 'TPDM Cl. 2.4.2.1(ii)',
    bodyZh: '最靠路邊行車線或單線入口受路邊摩擦影響，飽和流基準由 2080 降至 1940 pcu/h（即 N: -140 pcu/h）；若合併兩條受影響靠左車道則選 NN (-280 pcu/h)。',
    bodyEn: 'Kerbside (nearside) or single-lane entry reduces base saturation flow from 2080 to 1940 pcu/h (-140 for N; -280 for NN).',
  },
  opposing: {
    titleZh: '對頭車阻礙 Opposing Traffic (O)',
    titleEn: 'Opposing Traffic Interference (O)',
    clause: 'TPDM Cl. 2.4.2.4–2.4.2.5',
    bodyZh: '右轉車流須於同一燈期讓路予對頭直行／左轉車流（未設獨立右轉保護燈期）。每條車道須扣減 230 pcu/h。',
    bodyEn: 'Permitted right-turn lane facing opposing traffic within the same stage. Deducts 230 pcu/h per lane.',
  },
  turningRadius: {
    titleZh: '轉彎半徑 Turning Radius (r)',
    titleEn: 'Turning Radius (r)',
    clause: 'TPDM Cl. 2.4.2.4–2.4.2.5',
    bodyZh: '轉向車輛軌跡半徑（米），常見為 10–15m。只影響含左轉或右轉車流之車道，按 1 / (1 + 1.5f / r) 折減飽和流量。',
    bodyEn: 'Radius of curvature (m) of turning vehicle path, typically 10–15m. Reduces saturation flow via 1 / (1 + 1.5f / r).',
  },
  flareLength: {
    titleZh: '儲車線長度 Flare Lane Length',
    titleEn: 'Flare Lane Storage Length',
    clause: 'TPDM Cl. 2.4.2.1(iii) & 2.5.2.5',
    bodyZh: '路口前局部擴闊之短儲車線長度（米）。按每輛車 6m 計，每週期最多可儲放 L/6 輛車，即最高可疏導流量上限為 (L/6)×(3600/C) pcu/h。',
    bodyEn: 'Short widened bay near stopline (m). Caps capacity at (Flare_Length / 6) × (3600 / C) pcu/h assuming 6 m/veh queue spacing.',
  },
  shareEffect: {
    titleZh: '共用／合併修正 Share Effect',
    titleEn: 'Share Effect (pcu/h)',
    clause: 'TPDM Vol. 4',
    bodyZh: '如有特殊場地因素或相鄰車道分流修正（pcu/h），可輸入正值或負值直接加減於轉向飽和流量之上；一般填 0。輸入非零數值時須填寫說明，方便日後查閱所考慮因素。',
    bodyEn: 'Optional site adjustment (pcu/h) added directly to turning-adjusted saturation flow (default 0). When non-zero, an explanation note is required to document the engineering factors considered.',
  },
  flowFactorY: {
    titleZh: '流率比 Flow Factor (y) 與總和 Y',
    titleEn: 'Flow Factor (y) & Sum(y)',
    clause: 'TPDM Cl. 2.4.5',
    bodyZh: 'y = 車道總流量 / 修正飽和流量。每個燈期取最高一條車道為「關鍵 y」，所有燈期的關鍵 y 總和即為 Y（衡量路口整體負荷）。',
    bodyEn: 'y = Q / S_rev. Stage critical y is the highest y among lanes in that stage. Y = sum of critical y across all vehicle stages.',
  },
  reserveCapacity: {
    titleZh: '儲備容量 Reserve Capacity (R.C.)',
    titleEn: 'Reserve Capacity (R.C.ult & R.C.(C))',
    clause: 'TPDM Cl. 2.4.9 & 2.6.1.7',
    bodyZh: '衡量路口仍有幾多百分比車流增長空間（以 90% 飽和度作實用上限）。R.C.(C) 基於現行週期 C；R.C.ult 基於最大週期 C_max（預設 120s）。新建路口建議 ≥ 25%。',
    bodyEn: 'Percentage spare capacity before reaching 90% practical load. R.C.(C) uses current C; R.C.ult uses C_max (120s). Minimum 25% recommended for new junctions.',
  },
  degreeOfSaturation: {
    titleZh: '飽和度 Degree of Saturation (X)',
    titleEn: 'Degree of Saturation (X)',
    clause: 'TPDM Cl. 2.4.8 & 2.5.2.4',
    bodyZh: 'X = 實際流量 / 車道實際容量 = y × C / g。建議控制於 ≤ 0.90；若 X > 0.90 延誤將急劇上升，系統會自動改用 Akcelik 模型估算。',
    bodyEn: 'X = flow / capacity = y × C / g. Target ≤ 0.90; above 0.90 delays rise steeply and the Akcelik model is automatically applied.',
  },
  gradient: {
    titleZh: '上坡坡度修正 Uphill Gradient',
    titleEn: 'Uphill Gradient Correction',
    clause: 'TPDM Cl. 2.4.2.2',
    bodyZh: '停止線前 60m 平均上坡坡度（%）。每 1% 上坡每條車道扣減 42 pcu/h 飽和流量；下坡無影響（填 0）。',
    bodyEn: 'Average uphill slope (%) over 60m before stopline. Reduces saturation flow by 42 pcu/h per lane per 1% uphill (downhill = 0).',
  },
};

export interface Dictionary {
  appTitle: string;
  appSubtitle: string;
  navWizard: string;
  navExpert: string;
  navCompare: string;
  wizardSteps: [string, string, string, string];
  wizardStepDescs: [string, string, string, string];
  projectLabel: string;
  newFromTemplate: string;
  loadSampleCswr: string;
  scenarioLabel: string;
  duplicateScenario: string;
  deleteScenario: string;
  exportExcel: string;
  exportPdf: string;
  saveJson: string;
  loadJson: string;
  langToggle: string;
  back: string;
  next: string;
  summaryTitle: string;
  alertsTitle: string;
  noAlerts: string;
  autoBalanceY: string;
  autoBalanceInteger: string;
  autoAllocateGreen: string;
  tpdmAdvancedTitle: string;
  junctionDiagramTitle: string;
  cycleTimingTitle: string;
}

export const DICT: Record<Language, Dictionary> = {
  zh: {
    appTitle: 'Reserve Capacity 交通燈號計算系統',
    appSubtitle: '依據 TPDM Vol. 4 交通燈號計算標準',
    navWizard: '4 步引導模式',
    navExpert: '熟手總覽表',
    navCompare: '情境並排比較',
    wizardSteps: ['1. 路口與流量', '2. 燈期與週期', '3. 車道與 y 平衡', '4. 結果與微調'],
    wizardStepDescs: [
      '設定路口基本資料、各方向來車及轉向車流 (pcu/h)',
      '配置燈期次序 (Stage)、綠燈間隔、週期時間 C 及進階 TPDM 選項',
      '設定每條行車線幾何參數；系統預設即時自動平衡共用車道 y 值',
      '檢視儲備容量 R.C.、飽和度 X、排隊長度，微調綠燈及匯出報告',
    ],
    projectLabel: '目前路口專案',
    newFromTemplate: '新增範本路口',
    loadSampleCswr: '重設 / 載入內置示範路口',
    scenarioLabel: '分析情境 Scenario',
    duplicateScenario: '複製目前情境',
    deleteScenario: '刪除情境',
    exportExcel: '匯出 Excel (.xlsx)',
    exportPdf: '列印 / 匯出 PDF (A4 / A3)',
    saveJson: '儲存專案檔 (.json)',
    loadJson: '匯入專案檔',
    langToggle: 'EN / 繁中',
    back: '上一步',
    next: '下一步',
    summaryTitle: '即時計算摘要 Live KPIs',
    alertsTitle: '工程檢核警示 Engineering Checks',
    noAlerts: '所有基本幾何、週期閉合及飽和度檢核均正常。',
    autoBalanceY: '一鍵自動平衡 y 值',
    autoBalanceInteger: '平衡並取整數流量',
    autoAllocateGreen: '自動按比例分配綠燈時間 g',
    tpdmAdvancedTitle: 'TPDM Vol. 4 進階檢核選項（按需啟用）',
    junctionDiagramTitle: '路口流向示意圖 Junction Flow Diagram',
    cycleTimingTitle: 'DS-2 時序圖與燈期放行圖 (Cycle Time & MOC)',
  },
  en: {
    appTitle: 'Reserve Capacity Signal Calculator',
    appSubtitle: 'Traffic Signal Capacity & Timing Tool · Based on TPDM Vol. 4',
    navWizard: 'Guided Wizard',
    navExpert: 'Expert Table',
    navCompare: 'Scenario Compare',
    wizardSteps: ['1. Junction & Flows', '2. Stages & Cycle', '3. Lanes & y-Balance', '4. Results & Timing'],
    wizardStepDescs: [
      'Configure junction metadata, approach arms, and turning demands (pcu/h)',
      'Configure signal stages, intergreens, cycle time C, and optional TPDM checks',
      'Define lane groups; Live Auto-Balance y across shared lanes is ON by default',
      'Review R.C.(C), R.C.ult, saturation X, queues, fine-tune green, and export',
    ],
    projectLabel: 'Active Project',
    newFromTemplate: 'New from Template',
    loadSampleCswr: 'Reset / Load Sample Junction',
    scenarioLabel: 'Scenario',
    duplicateScenario: 'Duplicate Scenario',
    deleteScenario: 'Delete',
    exportExcel: 'Export Excel (.xlsx)',
    exportPdf: 'Print / PDF (A4 / A3)',
    saveJson: 'Save JSON',
    loadJson: 'Load JSON',
    langToggle: '繁中 / EN',
    back: 'Previous',
    next: 'Next Step',
    summaryTitle: 'Live Calculation Summary',
    alertsTitle: 'Engineering Checks & Alerts',
    noAlerts: 'All geometry, cycle balance, and saturation checks look healthy.',
    autoBalanceY: 'Auto-Balance y',
    autoBalanceInteger: 'Balance (Round to Integers)',
    autoAllocateGreen: 'Auto-Allocate Green Times g',
    tpdmAdvancedTitle: 'TPDM Vol. 4 Optional Checks (Enable as Needed)',
    junctionDiagramTitle: 'Junction Flow Diagram',
    cycleTimingTitle: 'DS-2 Cycle Time & MOC Diagram',
  },
};
