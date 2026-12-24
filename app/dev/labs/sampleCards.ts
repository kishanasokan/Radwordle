import type { FeaturedLabPanel, FeaturedLabValue } from '@/types/featured';

export interface SampleCard {
  title: string;
  panels: FeaturedLabPanel[];
}

type Sample = Partial<FeaturedLabValue> & { test: string };

function panel(name: string, values: Sample[]): FeaturedLabPanel {
  return {
    id: name,
    name,
    stage_order: 0,
    values: values.map((value) => ({
      id: value.test,
      value: null,
      value_text: null,
      unit: null,
      ref_low: null,
      ref_high: null,
      ref_text: null,
      flag: null,
      ...value,
    })),
  };
}

/** Invented results for /dev/labs. The first two cards are the prototype's (LabPanel.dc.html). */
export const SAMPLE_CARDS: SampleCard[] = [
  {
    title: 'Infection',
    panels: [
      panel('Complete blood count', [
        { test: 'White cells', value: 9.6, unit: '×10⁹/L', ref_low: 4, ref_high: 11 },
        { test: 'Hemoglobin', value: 11.2, unit: 'g/dL', ref_low: 13.5, ref_high: 17.5 },
        { test: 'Platelets', value: 412, unit: '×10⁹/L', ref_low: 150, ref_high: 400 },
      ]),
      panel('Inflammatory markers and chemistry', [
        { test: 'CRP', value: 64, unit: 'mg/L', ref_low: 0, ref_high: 5, ref_text: '< 5' },
        { test: 'ESR', value: 78, unit: 'mm/h', ref_low: 0, ref_high: 20, ref_text: '< 20' },
        { test: 'Sodium', value: 131, unit: 'mmol/L', ref_low: 135, ref_high: 145 },
      ]),
      panel('Microbiology', [{ test: 'Sputum culture', value_text: 'Pending' }]),
    ],
  },
  {
    title: 'Stroke',
    panels: [
      panel('Coagulation', [
        { test: 'INR', value: 1, ref_low: 0.8, ref_high: 1.2 },
        { test: 'aPTT', value: 31, unit: 's', ref_low: 25, ref_high: 35 },
      ]),
      panel('Chemistry', [
        { test: 'Glucose', value: 8.4, unit: 'mmol/L', ref_low: 3.9, ref_high: 7.8 },
        { test: 'Creatinine', value: 92, unit: 'µmol/L', ref_low: 60, ref_high: 110 },
        { test: 'Platelets', value: 238, unit: '×10⁹/L', ref_low: 150, ref_high: 400 },
      ]),
    ],
  },
  {
    title: 'Unusual results',
    panels: [
      panel('Results with a limit sign', [
        { test: 'Hormone', value_text: '<2', unit: 'uIU/mL', ref_low: 2, ref_high: 20 },
        { test: 'Pregnancy test', value_text: '<2', unit: 'mIU/mL', ref_low: 0, ref_high: 5 },
        { test: 'Ratio', value: 14, ref_text: '< 10' },
        { test: 'Filtration rate', value: 72, unit: 'mL/min', ref_text: '> 60' },
      ]),
      panel('Notes and words', [
        { test: 'Thyroid hormone', value: 0.2, unit: 'mIU/L', ref_low: 0.4, ref_high: 4, ref_text: 'On suppression therapy' },
        { test: 'Fluid triglycerides', value: 420, unit: 'mg/dL', ref_text: '>110 supports chyle' },
        { test: 'Blood culture', value_text: 'Klebsiella pneumoniae', ref_text: 'No growth' },
        { test: 'Gene test with a long name (tissue biopsy)', value_text: 'Positive (low avidity)', ref_text: 'Negative' },
      ]),
      panel('Far outside the range', [{ test: 'Tumor marker', value: 1140, unit: 'x10^3/uL', ref_low: 1.5, ref_high: 38.5 }]),
    ],
  },
];
