export const Arrow = props => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" {...props}>
    <path d="M3 8h10M9 4l4 4-4 4" />
  </svg>
);

export const Phone = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 3h3l2 4-2 1a9 9 0 0 0 5 5l1-2 4 2v3a2 2 0 0 1-2 2A15 15 0 0 1 2 5a2 2 0 0 1 2-2z" />
  </svg>
);

export const Pin = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M10 18s6-5.5 6-10a6 6 0 0 0-12 0c0 4.5 6 10 6 10z" /><circle cx="10" cy="8" r="2" />
  </svg>
);

export const Mail = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="2" y="4" width="16" height="12" rx="2" /><path d="M2 6l8 5 8-5" />
  </svg>
);

const FEATURE_PATHS = {
  weather: <><path d="M7 17a5 5 0 1 1 2-9.6A7 7 0 0 1 22 10a4 4 0 0 1 0 8H7z" /><path d="M10 21l-1 3M15 21l-1 3M20 21l-1 3" /></>,
  shield: <><path d="M14 3l9 4v6c0 6-4 10-9 12-5-2-9-6-9-12V7z" /><path d="M10 14l3 3 5-6" /></>,
  home: <><path d="M4 22h20M6 22V12l8-6 8 6v10" /><path d="M11 22v-6h6v6" /></>,
  circles: <><circle cx="10" cy="11" r="5" /><circle cx="18" cy="11" r="5" /><circle cx="14" cy="18" r="5" /></>,
  leaf: <><path d="M6 22c0-9 6-15 17-16-1 11-7 17-16 17" /><path d="M6 22l8-8" /></>,
  brush: <><path d="M5 23l5-1L22 10l-4-4L6 18z" /><path d="M15 9l4 4" /></>,
};

export const FeatureIcon = ({ name }) => (
  <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {FEATURE_PATHS[name]}
  </svg>
);
