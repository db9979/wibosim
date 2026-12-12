// Verzeichnis der Motivsätze je Kategorie.
import { energie, politik, krise, technik } from './a.js';
import { boerse, wetter, handel, gesundheit } from './b.js';
import { konsum, bau, agrar, verkehr } from './c.js';
import { firmen, sport, proteste, generic } from './d.js';
import { firmenX, boerseX, energieX, technikX, politikX, verkehrX } from './e.js';

// Zusatzmotive (e.js) hinten anhängen: bestehende Motive behalten ihre Lage
export const MOTIFS = {
  energie: [...energie, ...energieX], politik: [...politik, ...politikX], krise, technik: [...technik, ...technikX], boerse: [...boerse, ...boerseX], wetter, handel, gesundheit,
  konsum, bau, agrar, verkehr: [...verkehr, ...verkehrX], firmen: [...firmen, ...firmenX], sport, proteste, generic,
};
export const CATEGORIES = Object.keys(MOTIFS);
export const CAT_LABEL = {
  energie: 'Energie', politik: 'Politik', krise: 'Krise und Konflikt', technik: 'Technik', boerse: 'Börse und Finanzen', wetter: 'Wetter und Klima',
  handel: 'Handel und Logistik', gesundheit: 'Gesundheit', konsum: 'Konsum', bau: 'Bau und Immobilien', agrar: 'Agrar', verkehr: 'Verkehr',
  firmen: 'Unternehmen', sport: 'Sport und Turniere', proteste: 'Proteste', generic: 'Allgemein',
};
