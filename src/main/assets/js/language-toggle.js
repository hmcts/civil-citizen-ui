document.addEventListener('DOMContentLoaded', function () {
  const languageElement = document.querySelector('a.language');

  if (!languageElement) {
    return;
  }

  const lang = document.documentElement.lang === 'cy' ? 'cy' : 'en';
  const toggleLang = lang === 'en' ? 'cy' : 'en';
  const query = new URLSearchParams(window.location.search);

  query.set('lang', toggleLang);

  languageElement.href = `?${query.toString()}`;
  languageElement.textContent = lang === 'en' ? 'Cymraeg' : 'English';
});
