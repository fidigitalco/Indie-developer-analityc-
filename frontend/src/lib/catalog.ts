import type { Platform } from './types'

export const PLATFORMS: { value: Platform; label: string }[] = [
  { value: 'ios', label: 'iOS' },
  { value: 'android', label: 'Android' },
  { value: 'web', label: 'Web' },
  { value: 'macos', label: 'macOS' },
  { value: 'windows', label: 'Windows' },
]
export const CATEGORIES = [
  'Productivity',
  'Photo & Video',
  'Finance',
  'Games',
  'Health & Fitness',
  'Education',
  'Lifestyle',
  'Music',
  'Social',
  'Utilities',
  'Developer Tools',
]
