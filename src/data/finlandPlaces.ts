import type { CityHub } from '../types/fuel';
import { FINLAND_HUBS } from './finlandStations';

const EXTRA_FINLAND_PLACES: CityHub[] = [
  { id: 'hel-airport', name: 'Helsinki Airport (HEL)', region: 'Vantaa', lat: 60.3172, lng: 24.9633 },
  { id: 'levi', name: 'Levi (Sirkka)', region: 'Lappi', lat: 67.804, lng: 24.8089 },
  { id: 'ruka', name: 'Ruka (Kuusamo)', region: 'Pohjois-Pohjanmaa', lat: 66.1656, lng: 29.1462 },
  { id: 'tahko', name: 'Tahko (Nilsiä)', region: 'Pohjois-Savo', lat: 63.2856, lng: 28.0341 },
  { id: 'kotka', name: 'Kotka', region: 'Kymenlaakso', lat: 60.4664, lng: 26.9458 },
  { id: 'kouvola', name: 'Kouvola', region: 'Kymenlaakso', lat: 60.8679, lng: 26.7042 },
  { id: 'mikkeli', name: 'Mikkeli', region: 'Etelä-Savo', lat: 61.6887, lng: 27.2721 },
  { id: 'savonlinna', name: 'Savonlinna', region: 'Etelä-Savo', lat: 61.8688, lng: 28.8799 },
  { id: 'rauma', name: 'Rauma', region: 'Satakunta', lat: 61.1272, lng: 21.5113 },
  { id: 'kajaani', name: 'Kajaani', region: 'Kainuu', lat: 64.2222, lng: 27.7278 },
  { id: 'kemi', name: 'Kemi', region: 'Lappi', lat: 65.7364, lng: 24.5637 },
  { id: 'tornio', name: 'Tornio', region: 'Lappi', lat: 65.8481, lng: 24.1466 },
  { id: 'hanko', name: 'Hanko', region: 'Uusimaa', lat: 59.8233, lng: 22.968 },
  { id: 'naantali', name: 'Naantali', region: 'Varsinais-Suomi', lat: 60.4674, lng: 22.0243 },
  { id: 'hyvinkaa', name: 'Hyvinkää', region: 'Uusimaa', lat: 60.6306, lng: 24.8586 },
  { id: 'kokkola', name: 'Kokkola', region: 'Keski-Pohjanmaa', lat: 63.8385, lng: 23.1307 },
  { id: 'lohja', name: 'Lohja', region: 'Uusimaa', lat: 60.2486, lng: 24.0653 },
  { id: 'salo', name: 'Salo', region: 'Varsinais-Suomi', lat: 60.3831, lng: 23.1331 },
  { id: 'imatra', name: 'Imatra', region: 'Etelä-Karjala', lat: 61.1719, lng: 28.7524 },
];

/** Places that can be suggested without asking a server. */
export const KNOWN_PLACES: CityHub[] = [...FINLAND_HUBS, ...EXTRA_FINLAND_PLACES];
