import { createLoadable } from '../engine/loadable';
import { isServerReachable } from '../services/reachable';

const page = <T>(ask: () => Promise<T>) => createLoadable(ask, isServerReachable);

/** Parts of the app that a phone loads when they are first opened, so that the start stays small. */
export const PAGES = {
  route: page(() => import('./RouteFinderBar').then((m) => m.RouteFinderBar)),
  check: page(() => import('./PriceCheckDialog').then((m) => m.PriceCheckDialog)),
  signIn: page(() => import('./AuthDialog').then((m) => m.AuthDialog)),
  ranks: page(() => import('./CommunityView').then((m) => m.CommunityView)),
  lounge: page(() => import('./LoungeChatView').then((m) => m.LoungeChatView)),
  garage: page(() => import('./GarageView').then((m) => m.GarageView)),
  discounts: page(() => import('./DiscountsView').then((m) => m.DiscountsView)),
  radar: page(() => import('./RadarView').then((m) => m.RadarView)),
  settings: page(() => import('./SettingsView').then((m) => m.SettingsView)),
  me: page(() => import('./MeView').then((m) => m.MeView)),
  points: page(() => import('./PointsView').then((m) => m.PointsView)),
  driver: page(() => import('./DriverProfileView').then((m) => m.DriverProfileView)),
  legal: page(() => import('./LegalView').then((m) => m.LegalView)),
  history: page(() => import('./StationHistoryCard').then((m) => m.StationHistoryCard)),
  suggestStation: page(() => import('./StationSuggestDialog').then((m) => m.StationSuggestDialog)),
  town: page(() => import('./TownPricesView').then((m) => m.TownPricesView)),
  stationDetail: page(() => import('./StationDetailPanel').then((m) => m.StationDetailPanel)),
  celebration: page(() => import('./ConfettiBurst').then((m) => m.ConfettiBurst)),
  whatsNew: page(() => import('./WhatsNewBanner').then((m) => m.WhatsNewBanner)),
  shortcuts: page(() => import('./ShortcutsDialog').then((m) => m.ShortcutsDialog)),
  drive: page(() => import('./DriveModeView').then((m) => m.DriveModeView)),
};
