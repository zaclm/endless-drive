/** Names over shop doors and on billboards, and who gets which. All of them are made up. */
import { mulberry32 } from '../core/rng.ts';
import { hash } from './noise.ts';

export const SHOP_NAMES: readonly string[] = [
  'NOODLE HOUSE', 'CORNER CAFE', 'NIGHT OWL DINER', 'BLUE DOOR BOOKS', 'SLOW COFFEE', 'GOLDEN LAUNDRY', 'VINYL ROOM', 'SUNNY MARKET', 'PIZZA NOVA', 'THE TAILOR', 'FLOWER SHOP', 'ROXY CINEMA',
  'OPEN 24 HOURS', 'HOTEL AURORA', 'LUCKY RAMEN', 'BARBER', 'PAWN & LOAN', 'MOON BAR', 'TACOS EL SOL', 'CITY PHARMACY', 'BIKE WORKS', 'JAZZ CELLAR', 'DELI & GRILL', 'NEON ARCADE',
  'HARDWARE', 'PHO LOTUS', 'CLUB VELVET', 'BAKERY', 'GALLERY NINE', 'RECORDS', 'SUSHI KOI', 'OPTICIAN', 'BURGER YARD', 'LIQUOR', 'KARAOKE', 'TEA HOUSE',
  'GYM 7', 'CAMERA SHOP', 'MIDNIGHT DONUTS', 'SHOE REPAIR', 'WINE CELLAR', 'TOY PALACE', 'CURRY CORNER', 'THE ANCHOR', 'PRINT & COPY', 'ICE CREAM', 'MATTRESS WORLD', 'PIANO LOUNGE',
  'OLIVE & THYME', 'FOX & FERN', 'BRICK OVEN', 'STUDIO KANTO', 'PAPER CRANE', 'IRON KETTLE', 'MARLOW SHOES', 'GREEN GROCER', 'HONEY BEE BAKERY', 'LITTLE LISBON', 'CAFE MIRA', 'NORTH STAR TATTOO',
  'SILVER SPOON', 'VELVET CHAIR', 'URBAN ROOTS', 'THE HAT MAKER', 'POCKET CHESS CLUB', 'SEVEN SEAS FISH', 'CASA VERDE', 'KEBAB PALACE', 'LUNA NAILS', 'WATCH & CLOCK', 'BLACK CAT COMICS', 'STEAM & PRESS',
  'DUMPLING TIME', 'ATLAS TRAVEL', 'OAK & LINEN', 'RED PEPPER WOK', 'SOUND & SIGNAL', 'PET CORNER', 'THE LAMP ROOM', 'CITRUS JUICE BAR', 'FALAFEL KING', 'OLD TOWN KEYS', 'PEARL DENTAL', 'BON BON SWEETS',
  'SKATE DEPOT', 'MAISON CLAIRE', 'THE CHEESE SHOP', 'UMBRELLA & CO', 'EASTSIDE BAGELS', 'WILLOW YOGA', 'GOLD & GRAIN', 'MR. BUTTONS', 'RIVIERA TILES', 'KIMCHI KITCHEN', 'THE PLANT LAB', 'TRAIN SET WORLD',
  'BLUE NOTE GUITARS', 'POLAR OPTICS', 'SALT & SMOKE', 'MAPLE DINER', 'COPPER POT', 'QUICK FIX PHONES', 'HARBOR OYSTERS', 'NONNA ROSA', 'THREADBARE', 'SUNSET SURF', 'CANDLE WORKS', 'TWO SISTERS CAFE',
  'ORIENT RUGS', 'THE BOARD ROOM', 'FRESH CUTS', 'PASTA BELLA', 'STARLIGHT DINER', 'MODERN BABY', 'GRAND BAZAAR', 'WAFFLE STOP', 'FERN & FIG', 'MUSEUM CAFE', 'POSTCARD SHOP', 'LEMON TREE',
  'THE BIKE CAFE', 'NIGHT MARKET', 'SOLO ESPRESSO', 'VIOLET FLORIST', 'BUTCHER & SON', 'PIXEL REPAIR', 'CLOUD NINE BEDS', 'ARENA SPORTS', 'BAMBOO GARDEN', 'THE PEN SHOP', 'LOBSTER SHACK', 'HAPPY PAWS',
  'RETRO GAMES', 'SPICE ROUTE', 'MORNING GLORY', 'TOKYO CURRY', 'DESERT ROSE', 'THE FRAME SHOP', 'BREW THEORY', 'OPERA HOUSE BAR', 'CHILI & LIME', 'SNEAKER VAULT', 'BLOSSOM TEA', 'THE LAST PAGE',
];
export const BOARD_TEXTS: readonly string[] = [
  'TAKE THE LONG WAY HOME', 'NORTHSIDE STORAGE', 'KEEP DRIVING', 'HARBOR FREIGHT LINES', 'SUNSET SOUND 88.8', 'ACE COLD STORAGE', 'GOOD NIGHT CITY', 'UNION STEEL WORKS',
  'SLEEP AT THE AURORA', 'PACIFIC PAPER CO', 'RAIN OR SHINE', 'DELTA MACHINE PARTS', 'FRESH EVERY MORNING', 'EASTERN CARGO', 'NO RUSH', 'BLUE STAR MOVERS',
  'WINDOWS DOWN, MUSIC UP', 'MERIDIAN AIRLINES', 'LOOK AT THE SKY', 'KOBALT WATCHES', 'STAY A LITTLE LONGER', 'ORCHARD CIDER', 'TOMORROW CAN WAIT', 'NOVA ELECTRIC',
  'SEE THE COAST', 'HALCYON HOTELS', 'BREATHE OUT', 'PENROSE PIANOS', 'COFFEE FIRST', 'ARCADIA PARK ZOO', 'HELLO AGAIN', 'LUMEN LIGHT BULBS',
];
/** Old shops along the highway use these: a diner, a market and the like. */
export const HIGHWAY_SHOPS: readonly number[] = [2, 7, 12, 32, 38, 93, 111, 114];

/** Neighbouring blocks draw from different hands, so a name never shows twice on one street or across the next one. */
const HANDS = 4;

/** Deals out shop names and billboard texts for one block, without repeats until every name of its hand is used. */
export function dealer(seed: number, i: number, j: number): { shop(): number; board(): number } {
  const deck = (count: number, key: number) => {
    const cards = Array.from({ length: count }, (_, n) => n), size = Math.floor(count / HANDS), hand = (((i + 2 * j) % HANDS) + HANDS) % HANDS;
    // The whole city shares one shuffle, so two hands never hold the same name. Each block then lays out its own hand in its own order.
    shuffle(cards, mulberry32(hash(seed, key)));
    const mine = shuffle(cards.slice(hand * size, (hand + 1) * size), mulberry32(hash(seed, key + 1, i, j)));
    let n = 0;
    return () => mine[n++ % mine.length]!;
  };
  return { shop: deck(SHOP_NAMES.length, 91), board: deck(BOARD_TEXTS.length, 93) };
}
function shuffle(list: number[], r: () => number): number[] {
  for (let k = list.length - 1; k > 0; k--) { const n = Math.floor(r() * (k + 1)); [list[k], list[n]] = [list[n]!, list[k]!]; }
  return list;
}
