/** Finnish + English searchable emoji catalog for Driver Lounge (inspired by DigiKaveri). */

export interface EmojiEntry {
  emoji: string;
  fi: string;
  en: string;
}

export const LOUNGE_EMOJIS: readonly EmojiEntry[] = [
  { emoji: '⛽', fi: 'bensa tankki asema polttoaine diesel mittari', en: 'fuel gas pump station diesel' },
  { emoji: '🔥', fi: 'tuli liekki kuuma kova hyvä', en: 'fire hot lit flame' },
  { emoji: '💀', fi: 'kallo kuollut kallis järkyttävä', en: 'skull dead expensive rip' },
  { emoji: '😂', fi: 'nauru itkunauru hauska lol', en: 'laugh joy funny lol tears' },
  { emoji: '💸', fi: 'raha lentää kallis maksaa euro', en: 'money fly expensive cash euro' },
  { emoji: '🚗', fi: 'auto henkilöauto ajaminen', en: 'car drive vehicle' },
  { emoji: '🚙', fi: 'maasturi auto suv', en: 'suv car blue' },
  { emoji: '🏎️', fi: 'kilpa-auto nopea sportti', en: 'racecar fast sport' },
  { emoji: '🚛', fi: 'rekka kuorma-auto diesel', en: 'truck lorry diesel' },
  { emoji: '🛣️', fi: 'tie moottoritie matka reitti', en: 'highway road trip route' },
  { emoji: '📉', fi: 'lasku halpa alaspäin hinta', en: 'down chart cheap drop price' },
  { emoji: '📈', fi: 'nousu kallis ylöspäin hinta', en: 'up chart expensive rise price' },
  { emoji: '💰', fi: 'säästö raha potti halpa', en: 'money bag save cash' },
  { emoji: '👑', fi: 'kruunu kuningas ykkönen paras', en: 'crown king best rank' },
  { emoji: '🏆', fi: 'pokaali voitto liiga', en: 'trophy win league' },
  { emoji: '🎯', fi: 'osuma tarkka täysosuma', en: 'target bullseye exact' },
  { emoji: '⚡', fi: 'salama sähkö nopea', en: 'bolt lightning fast ev' },
  { emoji: '❄️', fi: 'talvi lumi pakkanen kylmä jää', en: 'winter snow cold frost ice' },
  { emoji: '☀️', fi: 'aurinko kesä lämmin', en: 'sun summer warm' },
  { emoji: '🌧️', fi: 'sade märkä keli', en: 'rain wet weather' },
  { emoji: '☕', fi: 'kahvi taukopaikka tauko', en: 'coffee break cafe' },
  { emoji: '🍩', fi: 'munkki donitsi huoltoasema', en: 'donut snack station' },
  { emoji: '👍', fi: 'peukku ok hyvä kiitos', en: 'thumbs up ok good thanks' },
  { emoji: '👎', fi: 'alas huono ei', en: 'thumbs down bad no' },
  { emoji: '👏', fi: 'taputus hieno bravo', en: 'clap bravo nice' },
  { emoji: '🙏', fi: 'kiitos pliis toivottavasti', en: 'please thanks pray' },
  { emoji: '🤝', fi: 'kättely diili sopimus', en: 'handshake deal agree' },
  { emoji: '🫡', fi: 'tervehdys kunnia kuitti', en: 'salute respect roger' },
  { emoji: '😎', fi: 'cool aurinkolasit siisti', en: 'cool sunglasses chill' },
  { emoji: '😭', fi: 'itku suru kallis apua', en: 'cry sob expensive sad' },
  { emoji: '🤯', fi: 'räjähtää uskomaton shokki', en: 'mindblown shock crazy' },
  { emoji: '🤬', fi: 'kiroilu vihainen raivo kallis', en: 'angry mad furious' },
  { emoji: '👀', fi: 'silmät katso huomio tutka', en: 'eyes look watch radar' },
  { emoji: '🤔', fi: 'miettii pohdinta kysymys', en: 'thinking hmm question' },
  { emoji: '🎉', fi: 'juhla bileet halpa jee', en: 'party celebrate hooray' },
  { emoji: '🚨', fi: 'hälytys varoitus huomio poliisi', en: 'alert siren warning' },
  { emoji: '🛠️', fi: 'huolto korjaus työkalu autotalli', en: 'wrench repair garage tool' },
  { emoji: '🧽', fi: 'pesu autopesu puhdas', en: 'wash clean sponge' },
  { emoji: '🇫🇮', fi: 'suomi finland lippu', en: 'finland flag suomi' },
  { emoji: '💯', fi: 'sata täydellinen totta', en: 'hundred perfect facts' },
];

export function searchLoungeEmojis(query: string): readonly EmojiEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return LOUNGE_EMOJIS;
  return LOUNGE_EMOJIS.filter(
    (entry) =>
      entry.emoji.includes(q) ||
      entry.fi.includes(q) ||
      entry.en.includes(q)
  );
}
