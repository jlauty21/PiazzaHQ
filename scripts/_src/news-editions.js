'use strict';
// Google News country editions: which country's headlines the news feeds ask for. Setting `news_edition` holds one of the codes below, or '' to
// match the household language (the default: en -> US, de -> Germany, fr -> France, es -> Spain). The same edition is used for National, World,
// Local and Keywords, and for the briefing email. The app's "News from" list (public/js/app/settings/01-build-content-markup.js) must offer the same codes
// (test/unit/news-editions.test.js checks that).
const EDITIONS = {
  US: { label: 'United States', q: 'hl=en-US&gl=US&ceid=US:en' },
  GB: { label: 'United Kingdom', q: 'hl=en-GB&gl=GB&ceid=GB:en' },
  CA: { label: 'Canada (English)', q: 'hl=en-CA&gl=CA&ceid=CA:en' },
  'CA-fr': { label: 'Canada (French)', q: 'hl=fr-CA&gl=CA&ceid=CA:fr' },
  AU: { label: 'Australia', q: 'hl=en-AU&gl=AU&ceid=AU:en' },
  IE: { label: 'Ireland', q: 'hl=en-IE&gl=IE&ceid=IE:en' },
  NZ: { label: 'New Zealand', q: 'hl=en-NZ&gl=NZ&ceid=NZ:en' },
  IN: { label: 'India', q: 'hl=en-IN&gl=IN&ceid=IN:en' },
  ZA: { label: 'South Africa', q: 'hl=en-ZA&gl=ZA&ceid=ZA:en' },
  DE: { label: 'Germany', q: 'hl=de&gl=DE&ceid=DE:de' },
  AT: { label: 'Austria', q: 'hl=de&gl=AT&ceid=AT:de' },
  CH: { label: 'Switzerland (German)', q: 'hl=de&gl=CH&ceid=CH:de' },
  'CH-fr': { label: 'Switzerland (French)', q: 'hl=fr&gl=CH&ceid=CH:fr' },
  FR: { label: 'France', q: 'hl=fr&gl=FR&ceid=FR:fr' },
  BE: { label: 'Belgium (French)', q: 'hl=fr&gl=BE&ceid=BE:fr' },
  ES: { label: 'Spain', q: 'hl=es&gl=ES&ceid=ES:es' },
  MX: { label: 'Mexico', q: 'hl=es-419&gl=MX&ceid=MX:es-419' },
  AR: { label: 'Argentina', q: 'hl=es-419&gl=AR&ceid=AR:es-419' },
  CO: { label: 'Colombia', q: 'hl=es-419&gl=CO&ceid=CO:es-419' },
  CL: { label: 'Chile', q: 'hl=es-419&gl=CL&ceid=CL:es-419' },
  'US-es': { label: 'United States (Spanish)', q: 'hl=es-419&gl=US&ceid=US:es-419' },
  IT: { label: 'Italy', q: 'hl=it&gl=IT&ceid=IT:it' },
  NL: { label: 'Netherlands', q: 'hl=nl&gl=NL&ceid=NL:nl' },
  PT: { label: 'Portugal', q: 'hl=pt-PT&gl=PT&ceid=PT:pt-150' },
  BR: { label: 'Brazil', q: 'hl=pt-BR&gl=BR&ceid=BR:pt-419' },
};
const BY_LANGUAGE = { en: 'US', de: 'DE', fr: 'FR', es: 'ES' };
// The query string for the household's choice: the chosen country, else the one that matches the household language, else the US.
function editionQuery(edition, language) {
  const e = EDITIONS[String(edition || '')] || EDITIONS[BY_LANGUAGE[String(language || 'en')] || 'US'];
  return e.q;
}
module.exports = { EDITIONS, BY_LANGUAGE, editionQuery };
