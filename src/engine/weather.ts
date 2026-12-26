/** Driving weather & Winter Mode (+12%) smart hints (adapted from DigiKaveri weather.js). */
import type { Language } from '../i18n/translations';

export interface LiveWeather {
  temp: number;
  code: number;
  wind: number;
  isDay: boolean;
}

export interface DrivingWeatherSummary {
  temp: number;
  label: string;
  tip: string;
  suggestWinter: boolean;
  suggestSummer: boolean;
  kind: 'clear' | 'partly' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm';
}

const WEATHER_KINDS: Array<{
  codes: number[];
  kind: DrivingWeatherSummary['kind'];
  fi: string;
  en: string;
}> = [
  { codes: [0], kind: 'clear', fi: 'Selkeää', en: 'Clear' },
  { codes: [1, 2], kind: 'partly', fi: 'Puolipilvistä', en: 'Partly cloudy' },
  { codes: [3], kind: 'cloudy', fi: 'Pilvistä', en: 'Cloudy' },
  { codes: [45, 48], kind: 'fog', fi: 'Sumua', en: 'Fog' },
  { codes: [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], kind: 'rain', fi: 'Sadetta', en: 'Rain' },
  { codes: [71, 73, 75, 77, 85, 86], kind: 'snow', fi: 'Lumisadetta', en: 'Snow' },
  { codes: [95, 96, 99], kind: 'storm', fi: 'Ukkosta', en: 'Storm' },
];

export function describeDrivingWeather(
  w: LiveWeather | null | undefined,
  lang: Language
): DrivingWeatherSummary | null {
  if (!w || !Number.isFinite(w.temp)) return null;
  const fi = lang === 'fi';
  const temp = Math.round(w.temp);
  const match = WEATHER_KINDS.find((k) => k.codes.includes(w.code)) ?? WEATHER_KINDS[2];
  const isSnow = match.kind === 'snow';
  const suggestWinter = temp <= 2 || isSnow;
  const suggestSummer = temp >= 8 && !isSnow;

  let tip: string;
  if (temp <= -10) {
    tip = fi
      ? 'Kova pakkanen lisää kylmäkäynnistyksen kulutusta — talvikeli (+12 %) kannattaa pitää päällä.'
      : 'Hard freeze increases cold-start fuel use — keep Winter Mode (+12%) enabled.';
  } else if (isSnow) {
    tip = fi
      ? 'Lumisadetta — raskaampi ajokeli nostaa kulutusta.'
      : 'Snowing — heavier road conditions raise fuel consumption.';
  } else if (temp <= 2) {
    tip = fi
      ? 'Nollakeli tai pakkasta — varo liukkautta ja huomioi talvikulutus.'
      : 'Near or below freezing — watch for slick roads and higher winter consumption.';
  } else if (match.kind === 'storm') {
    tip = fi ? 'Ukkosta ja puuskia — aja varovasti.' : 'Stormy conditions — drive carefully.';
  } else if (match.kind === 'rain') {
    tip = fi ? 'Märkä tie nostaa vierintävastusta hieman.' : 'Wet roads add slight rolling resistance.';
  } else if (match.kind === 'fog') {
    tip = fi ? 'Sumua — huomioi näkyvyys.' : 'Foggy — allow extra visibility.';
  } else if (w.wind >= 12) {
    tip = fi ? 'Kova tuuli lisää ilmanvastusta maantiellä.' : 'Strong wind increases highway drag.';
  } else {
    tip = fi ? 'Hyvä ajokeli ja normaali kulutus.' : 'Good driving weather and normal consumption.';
  }

  return {
    temp,
    label: fi ? match.fi : match.en,
    tip,
    suggestWinter,
    suggestSummer,
    kind: match.kind,
  };
}
