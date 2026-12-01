import type { Route, UiStrings } from './model';

const trophies: Partial<Record<string, keyof UiStrings>> = {
  ICON_TROPHY_GOLD: 'trophyGold',
  ICON_TROPHY_SILVER: 'trophySilver',
  ICON_TROPHY_BRONZE: 'trophyBronze',
};

const colosseumYields: Partial<Record<string, keyof UiStrings>> = {
  'ICON:YIELD_CULTURE': 'cultureYield',
  'ICON:YIELD_HAPPINESS': 'happinessYield',
  'ICON:YIELD_GOLD': 'goldYield',
};

export type IconLabel = (token: string, previousText: string) => string | undefined;

export function articleIconLabel(route: Route, messages: UiStrings): IconLabel {
  return (token, previousText) => {
    let key: keyof UiStrings | undefined;
    if (route.game === '5' && route.section === 'world-congress') key = trophies[token];
    // Only the parenthesized rate in Science relies on the citizen pictogram.
    if (route.game === '6' && route.section === 'concepts' && route.id === 'science-2' &&
        token === 'ICON_CITIZEN' && /[(（][^()（）]*$/.test(previousText)) key = 'citizenUnit';
    // The Polish summary spells out Culture. Japanese spells out Culture but uses icons for the other yields.
    if (route.game === '7' && route.section === 'wonders' && route.id === 'wonder-colosseum' &&
        route.locale !== 'pl-PL' && !(route.locale === 'ja-JP' && token === 'ICON:YIELD_CULTURE')) key = colosseumYields[token];
    return key && messages[key];
  };
}
