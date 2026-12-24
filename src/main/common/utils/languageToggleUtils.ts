export const getLng = (lang?: string): string => {
  return lang ? String(lang) : 'en';
};
