import { describe, expect, it } from 'vitest'
import { shortStudyName, studyName } from '@/lib/studyNames'
import type { FeaturedSeries } from '@/types/featured'

describe('study names', () => {
  it.each<[string, FeaturedSeries['kind'], string, string]>([
    ['X-ray Frontal', 'single', 'X-ray', 'XR'],
    ['CT Axial C+ portal venous phase', 'stack', 'CT', 'CT'],
    ['MRI Axial T2 fat sat', 'stack', 'MRI', 'MR'],
    ['Ultrasound Transverse', 'single', 'Ultrasound', 'US'],
    ['Nuclear medicine Axial PET/CT', 'stack', 'Nuclear', 'NM'],
    ['Fluoroscopy Frontal', 'single', 'Fluoro', 'Fluoro'],
    ['Mammography MLO', 'single', 'Mammography', 'Mammo'],
    ['PET-CT', 'stack', 'PET-CT', 'PET-CT'],
    ['SPECT/CT, axial', 'stack', 'SPECT/CT', 'SPECT/CT'],
    ['ERCP images', 'single', 'ERCP', 'ERCP'],
    ['10x Immunohistochemistry', 'pathology', 'Slide', 'Slide'],
    ['Gross specimen', 'gross', 'Specimen', 'Specimen'],
    ['Ulcer on an invented wall', 'single', 'Photo', 'Photo'],
  ])('%s', (label, kind, name, short) => {
    expect(studyName({ label, kind })).toBe(name)
    expect(shortStudyName({ label, kind })).toBe(short)
  })
})
