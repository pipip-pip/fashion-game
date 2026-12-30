/*
  Prêtty: content and balance
  ==================================
  All the game's content and numbers live in this file. To add a fabric, colour,
  print or trim, copy an entry in TE_DATA.options and change it. No other file
  needs editing. README.md explains every field.

  Option fields:
    id      unique key, also used in save files (don't rename one that's in use)
    name    label shown in the game
    style   points this option adds to the four styles: classic, romantic, street, bold
    cost    £ it costs to change a piece to this option in the studio
    value   £ it adds to a piece's base value
    unlock  shop level index (0 = Market stall, 1 = Corner shop, 2 = Boutique, 3 = Fashion house)
            or an object such as { level: 2, era: "roaring20s" } (eras are prepared for later)
    weight  how often thrifted pieces have this option (0 = never)
*/
var TE_DATA = {
  version: 1,

  /* ---------------------------------------------------------------- balance */
  balance: {
    startMoney: 60,
    hoursPerDay: 8,
    startReputation: 5,
    maxReputation: 100,
    starterPiece: true,          // begin with one stained top to learn the studio on

    thriftRailSize: 6,
    thriftFlawDiscount: 0.08,    // each flaw makes a thrift piece 8% cheaper
    inspectHours: 1,
    haggleChance: 0.55,
    haggleDiscount: 0.25,
    haggleRaise: 0.10,
    rarerPerLevel: 0.15,         // vintage and designer finds get a little more likely each shop level
    flawChance: 0.55,
    secondFlawChance: 0.3,

    repairHours: 1,
    redesignHours: 1,
    sewHours: 2,
    takeApartHours: 1,
    sewMoneyCost: 3,             // thread and notions for a new original

    appealBase: 0.8,             // value multiplier = appealBase + appealPerShare * (share of strongest style)
    appealPerShare: 0.6,
    alterPenalty: 0.4,           // each altered property removes 40% of a vintage or designer premium
    originalBonus: 0.12,         // handmade originals are worth 12% more

    trendDays: 5,
    trendStyleBonus: 0.25,       // +25% when a piece's main style matches the trend
    trendTagBonus: 0.12,         // +12% for each matching trend detail
    trendMaxTags: 2,

    matchFloor: 0.3,             // shopper match = (style similarity - floor) / range
    matchRange: 0.6,
    minMatchToBuy: 0.4,
    goodMatch: 0.7,
    typeBonus: 0.08,             // shopper likes this garment type
    trendShopperBonus: 0.06,
    collectorRarityBonus: 0.35,
    flawMatchPenalty: 0.12,
    wtpBase: 0.55,               // most a shopper will pay = value * (wtpBase + wtpPerMatch * match) * (1 + rep * wtpPerRep)
    wtpPerMatch: 0.75,
    wtpPerRep: 0.003,
    bargainWeight: 0.4,          // how much shoppers prefer a cheaper piece over a better match
    gougeRatio: 1.5,             // asking 1.5x what a shopper would pay costs reputation

    repPerExtraShopper: 25,      // +1 shopper per 25 reputation
    repSoftCap: 110,             // daily gains are multiplied by (1 - reputation / repSoftCap) ...
    repMinGain: 0.15,            // ... but never by less than this
    rep: { goodSale: 2, sale: 1, flawedSale: -1, gouged: -1, emptyRail: -1 },
    debtDaysBeforeDowngrade: 3
  },

  /* ----------------------------------------------------------------- styles */
  styles: [
    { id: 'classic',  name: 'Classic',  color: '#3b6ea8' },
    { id: 'romantic', name: 'Romantic', color: '#d4708f' },
    { id: 'street',   name: 'Street',   color: '#3f9a6a' },
    { id: 'bold',     name: 'Bold',     color: '#e39a1c' }
  ],

  /* ---------------------------------------------------------- garment types */
  // props: which shape options apply (colour, print and trim always apply)
  // cloth: units of cloth to sew one, and roughly what you get back from taking one apart
  types: [
    { id: 'top', name: 'Top', baseValue: 14, thriftPrice: [4, 10], cloth: 2, weight: 3,
      props: ['neckline', 'sleeves', 'length', 'fit'], style: { street: 1 },
      names: { short: 'Crop Top', mid: 'Top', long: 'Tunic' } },
    { id: 'dress', name: 'Dress', baseValue: 24, thriftPrice: [7, 16], cloth: 3, weight: 2,
      props: ['neckline', 'sleeves', 'length', 'fit'], style: { romantic: 2 },
      names: { short: 'Mini Dress', mid: 'Midi Dress', long: 'Maxi Dress' } },
    { id: 'skirt', name: 'Skirt', baseValue: 15, thriftPrice: [4, 10], cloth: 2, weight: 2,
      props: ['length', 'fit'], style: { romantic: 1 },
      names: { short: 'Mini Skirt', mid: 'Midi Skirt', long: 'Maxi Skirt' } },
    { id: 'trousers', name: 'Trousers', baseValue: 18, thriftPrice: [5, 12], cloth: 3, weight: 2,
      props: ['length', 'fit'], style: { classic: 1, street: 1 },
      names: { short: 'Shorts', mid: 'Cropped Trousers', long: 'Trousers' } },
    { id: 'jacket', name: 'Jacket', baseValue: 30, thriftPrice: [9, 20], cloth: 4, weight: 1.5,
      props: ['neckline', 'sleeves', 'length', 'fit'], style: { classic: 1, street: 1 },
      names: { short: 'Cropped Jacket', mid: 'Jacket', long: 'Coat' } }
  ],

  /* --------------------------------------------------------------- options */
  options: {
    neckline: [
      { id: 'round',  name: 'Round',  style: { classic: 1 },              cost: 3 },
      { id: 'v',      name: 'V',      style: { classic: 1, romantic: 1 }, cost: 3 },
      { id: 'square', name: 'Square', style: { romantic: 1, bold: 1 },    cost: 3, unlock: 1 },
      { id: 'high',   name: 'High',   style: { classic: 2 },              cost: 4 },
      { id: 'boat',   name: 'Boat',   style: { romantic: 2 },             cost: 4, unlock: 2, weight: 0.6 }
    ],
    sleeves: [
      { id: 'none',  name: 'None',  style: { street: 1, bold: 1 },    cost: 2 },
      { id: 'short', name: 'Short', style: { street: 1 },             cost: 3 },
      { id: 'long',  name: 'Long',  style: { classic: 2 },            cost: 4 },
      { id: 'puff',  name: 'Puff',  style: { romantic: 3 },           cost: 5, value: 2, unlock: 2, weight: 0.5 },
      { id: 'bell',  name: 'Bell',  style: { romantic: 2, bold: 1 },  cost: 5, value: 2, unlock: 2, weight: 0.5 }
    ],
    length: [
      { id: 'short', name: 'Short', style: { bold: 2, street: 1 }, cost: 3 },
      { id: 'mid',   name: 'Mid',   style: { classic: 2 },         cost: 3 },
      { id: 'long',  name: 'Long',  style: { romantic: 2 },        cost: 3 }
    ],
    fit: [
      { id: 'fitted',    name: 'Fitted',    style: { classic: 1, bold: 1 },    cost: 4 },
      { id: 'relaxed',   name: 'Relaxed',   style: { street: 1, romantic: 1 }, cost: 3 },
      { id: 'oversized', name: 'Oversized', style: { street: 3 },              cost: 4 }
    ],
    // texture: plain | twill | slub | speckle | sheen | pile    sheen and depth: 0-1 shading strength
    // valueMult multiplies the garment's base value. clothPrice is the remnant-bin price per unit.
    fabric: [
      { id: 'cotton', name: 'Cotton', style: { classic: 1, street: 1 },   valueMult: 1.0,  thriftMult: 1.0, clothPrice: 4,  texture: 'plain',   sheen: 0.05, depth: 0.2,  weight: 4 },
      { id: 'denim',  name: 'Denim',  style: { street: 3 },               valueMult: 1.15, thriftMult: 1.1, clothPrice: 5,  texture: 'twill',   sheen: 0,    depth: 0.28, weight: 3 },
      { id: 'linen',  name: 'Linen',  style: { classic: 1, romantic: 1 }, valueMult: 1.2,  thriftMult: 1.1, clothPrice: 6,  texture: 'slub',    sheen: 0,    depth: 0.16, weight: 2 },
      { id: 'wool',   name: 'Wool',   style: { classic: 3 },              valueMult: 1.4,  thriftMult: 1.3, clothPrice: 8,  texture: 'speckle', sheen: 0,    depth: 0.3,  weight: 1.5, unlock: 1 },
      { id: 'silk',   name: 'Silk',   style: { romantic: 2, bold: 1 },    valueMult: 1.9,  thriftMult: 1.6, clothPrice: 12, texture: 'sheen',   sheen: 0.9,  depth: 0.22, weight: 0.8, unlock: 2, luxury: true },
      { id: 'velvet', name: 'Velvet', style: { bold: 2, romantic: 1 },    valueMult: 1.7,  thriftMult: 1.5, clothPrice: 11, texture: 'pile',    sheen: 0.35, depth: 0.45, weight: 0.6, unlock: 3, luxury: true }
    ],
    // hex is the flat colour. cost is the price of dyeing a piece this colour.
    color: [
      { id: 'chalk',   name: 'Chalk',   hex: '#f4f1ea', style: { classic: 2 },              cost: 4 },
      { id: 'cream',   name: 'Cream',   hex: '#efe0bf', style: { classic: 1, romantic: 1 }, cost: 4 },
      { id: 'black',   name: 'Black',   hex: '#26262e', style: { classic: 1, street: 2 },   cost: 4 },
      { id: 'navy',    name: 'Navy',    hex: '#25375f', style: { classic: 3 },              cost: 4 },
      { id: 'red',     name: 'Red',     hex: '#d43b2f', style: { bold: 3 },                 cost: 5 },
      { id: 'mustard', name: 'Mustard', hex: '#dea32c', style: { bold: 1, street: 1 },      cost: 5 },
      { id: 'sage',    name: 'Sage',    hex: '#93ad8b', style: { romantic: 1, classic: 1 }, cost: 5 },
      { id: 'blush',   name: 'Blush',   hex: '#f0b5bf', style: { romantic: 3 },             cost: 5 },
      { id: 'cobalt',  name: 'Cobalt',  hex: '#2a57c6', style: { bold: 2, street: 1 },      cost: 5 },
      { id: 'rust',    name: 'Rust',    hex: '#b5562a', style: { street: 2 },               cost: 5 },
      { id: 'chocolate', name: 'Chocolate', hex: '#4a2e22', style: { classic: 2, romantic: 1 }, cost: 5 },
      { id: 'camel',   name: 'Camel',   hex: '#b88a5c', style: { classic: 2, street: 1 },   cost: 5 },
      { id: 'emerald', name: 'Emerald', hex: '#1d8659', style: { bold: 1, classic: 1 },     cost: 6, unlock: 1 },
      { id: 'plum',    name: 'Plum',    hex: '#6b2e5c', style: { romantic: 1, bold: 1 },    cost: 6, unlock: 1 },
      { id: 'lilac',   name: 'Lilac',   hex: '#b8a2db', style: { romantic: 2 },             cost: 6, unlock: 2, weight: 0.6 },
      { id: 'gold',    name: 'Gold',    hex: '#d2ab3a', style: { bold: 3 },                 cost: 8, value: 3, unlock: 3, weight: 0.3 }
    ],
    // draw: which drawing to use: none | stripes | dots | check | floral | custom
    // (a new print can reuse a drawing with its own name, style and price)
    print: [
      { id: 'none',    name: 'None',    draw: 'none',    style: { classic: 1 },             cost: 4, weight: 6 },
      { id: 'stripes', name: 'Stripes', draw: 'stripes', style: { classic: 1, street: 1 },  cost: 5, value: 3, weight: 1.5 },
      { id: 'dots',    name: 'Dots',    draw: 'dots',    style: { romantic: 1, bold: 1 },   cost: 5, value: 3, weight: 1.2 },
      { id: 'check',   name: 'Check',   draw: 'check',   style: { classic: 2, street: 1 },  cost: 6, value: 4, weight: 1, unlock: 1 },
      { id: 'floral',  name: 'Floral',  draw: 'floral',  style: { romantic: 3 },            cost: 7, value: 5, weight: 1, unlock: 2 },
      { id: 'custom',  name: 'My print', draw: 'custom', style: { bold: 3 },                cost: 7, value: 5, weight: 0 }
    ],
    // draw: none | buttons | lace | patches | beads | fringe | belt | sash
    trim: [
      { id: 'none',    name: 'None',    draw: 'none',    style: {},                         cost: 1, weight: 6 },
      { id: 'buttons', name: 'Buttons', draw: 'buttons', style: { classic: 2 },             cost: 3, value: 4, weight: 2 },
      { id: 'patches', name: 'Patches', draw: 'patches', style: { street: 3 },              cost: 4, value: 5, weight: 1 },
      { id: 'belt',    name: 'Belt',    draw: 'belt',    style: { classic: 2, bold: 1 },    cost: 4, value: 5, weight: 1, unlock: 1 },
      { id: 'sash',    name: 'Sash tie', draw: 'sash',   style: { romantic: 2, classic: 1 }, cost: 5, value: 6, weight: 0.8, unlock: 1 },
      { id: 'lace',    name: 'Lace',    draw: 'lace',    style: { romantic: 3 },            cost: 6, value: 8, weight: 1, unlock: 1 },
      { id: 'beads',   name: 'Beads',   draw: 'beads',   style: { bold: 2, romantic: 1 },   cost: 8, value: 11, weight: 0.5, unlock: 2 },
      { id: 'fringe',  name: 'Fringe',  draw: 'fringe',  style: { bold: 3, street: 1 },     cost: 7, value: 10, weight: 0.5, unlock: 3 }
    ]
  },

  /* ----------------------------------------------------------------- flaws */
  // valueMult: how much the flaw multiplies value. clothLoss: units lost when taking a piece apart.
  flaws: [
    { id: 'stain', name: 'Stain',       repairCost: 3, valueMult: 0.75, weight: 3 },
    { id: 'tear',  name: 'Tear',        repairCost: 4, valueMult: 0.65, weight: 2, clothLoss: 1 },
    { id: 'fade',  name: 'Faded patch', repairCost: 5, valueMult: 0.85, weight: 1.5 }
  ],

  /* -------------------------------------------------------------- rarities */
  // collectorMult: value multiplier while the piece is unaltered.
  rarities: [
    { id: 'common',   name: 'Common',        collectorMult: 1,   odds: 0.8 },
    { id: 'vintage',  name: 'Vintage',       collectorMult: 2.2, odds: 0.16 },
    { id: 'designer', name: 'Rare designer', collectorMult: 4.5, odds: 0.04 }
  ],

  /* ------------------------------------------------------------- customers */
  // wants: style weights. budget: £ range before the shop level's budgetMult.
  // types: garments they like a little more. minLevel: first shop level they visit.
  customers: [
    { id: 'student',    name: 'Student',          wants: { street: 3, bold: 1 },               budget: [15, 40],  types: ['top', 'trousers', 'jacket'], weight: 3 },
    { id: 'office',     name: 'Office worker',    wants: { classic: 3, romantic: 1 },          budget: [28, 65],  types: ['jacket', 'trousers', 'top', 'skirt'], weight: 3 },
    { id: 'dreamer',    name: 'Daydreamer',       wants: { romantic: 3, classic: 1 },          budget: [20, 55],  types: ['dress', 'skirt', 'top'], weight: 3 },
    { id: 'artist',     name: 'Artist',           wants: { bold: 3, street: 1 },               budget: [18, 50],  types: ['jacket', 'dress', 'top'], weight: 2 },
    { id: 'skater',     name: 'Skater',           wants: { street: 2, bold: 2 },               budget: [14, 36],  types: ['trousers', 'top'], weight: 2 },
    { id: 'tourist',    name: 'Tourist',          wants: { classic: 2, romantic: 1, street: 1, bold: 1 }, budget: [24, 60], types: [], weight: 2 },
    { id: 'collector',  name: 'Vintage collector', wants: { classic: 2, romantic: 2 },         budget: [50, 140], types: [], lovesRarity: true, weight: 0.6 },
    { id: 'stylist',    name: 'Stylist',          wants: { bold: 2, romantic: 1, classic: 1 }, budget: [50, 120], types: ['dress', 'jacket'], minLevel: 2, weight: 1.5 },
    { id: 'influencer', name: 'Influencer',       wants: { bold: 3, street: 1 },               budget: [60, 150], types: ['top', 'jacket', 'dress'], minLevel: 2, weight: 1 },
    { id: 'celebrity',  name: 'Celebrity',        wants: { bold: 2, romantic: 2 },             budget: [140, 320], types: ['dress', 'jacket'], lovesRarity: true, minLevel: 3, weight: 1 }
  ],

  shopperNames: ['Maya', 'Jonah', 'Priya', 'Leo', 'Amara', 'Theo', 'Sofia', 'Kenji', 'Zoe', 'Malik', 'Ines', 'Oscar',
    'Hana', 'Tomas', 'Lena', 'Rafael', 'Ada', 'Felix', 'Noor', 'Iris', 'Mateo', 'Yara', 'Ellis', 'Bea', 'Kofi',
    'Saoirse', 'Dmitri', 'Lucia', 'Ravi', 'June', 'Omar', 'Greta', 'Wen', 'Nadia', 'Hugo', 'Esme', 'Tariq', 'Mina', 'Arlo', 'Rosa'],

  neighbors: ['Rosa from next door', 'Mr. Okafor upstairs', 'Auntie Lin', 'Dev from the bakery', 'Mrs. Halvorsen', 'Sam at the bus stop'],

  /* ---------------------------------------------------------------- trends */
  // style: the style that gets the bonus. tags: details that add more (keys: type or any option group).
  trends: [
    { id: 'denim-days',   name: 'Denim Days',     style: 'street',   tags: { fabric: ['denim'], trim: ['patches'] },                     text: 'Everyone wants denim and patches.' },
    { id: 'garden-party', name: 'Garden Party',   style: 'romantic', tags: { print: ['floral', 'dots'], color: ['blush', 'sage'], sleeves: ['puff'] }, text: 'Soft colours, florals and puff sleeves.' },
    { id: 'power-dress',  name: 'Power Dressing', style: 'classic',  tags: { type: ['jacket', 'trousers'], fabric: ['wool'], color: ['navy', 'black'] }, text: 'Sharp jackets and trousers in dark colours.' },
    { id: 'colour-riot',  name: 'Colour Riot',    style: 'bold',     tags: { color: ['red', 'cobalt', 'mustard'], print: ['stripes', 'custom'] }, text: 'Loud colours and your own prints.' },
    { id: 'quiet-lux',    name: 'Quiet Luxury',   style: 'classic',  tags: { fabric: ['silk', 'linen', 'wool'], color: ['cream', 'chalk', 'navy', 'camel', 'chocolate'], print: ['none'] }, text: 'Plain, good fabrics in calm colours.' },
    { id: 'festival',     name: 'Festival Season', style: 'bold',    tags: { trim: ['fringe', 'beads'], length: ['short'] },            text: 'Short hems, fringe and beads.' },
    { id: 'skate-park',   name: 'Skate Park',     style: 'street',   tags: { fit: ['oversized'], type: ['trousers', 'top'] },             text: 'Baggy tops and trousers.' },
    { id: 'moonlight',    name: 'Moonlight Ball', style: 'romantic', tags: { fabric: ['velvet', 'silk'], length: ['long'], type: ['dress'] }, text: 'Long dresses in rich fabrics.' }
  ],

  /* ----------------------------------------------------------- shop levels */
  // Options unlock by their own `unlock` field; the game lists them on each level automatically.
  levels: [
    { id: 'stall',    name: 'Market stall',  railSlots: 4,  shoppers: 4, rent: 4,  budgetMult: 1,   upgradeCost: 0,    repNeeded: 0,
      awning: ['#2f6f62', '#fbf1df'], decor: 'stall',    blurb: 'A folding table, a rail and a lot of hope.' },
    { id: 'corner',   name: 'Corner shop',   railSlots: 6,  shoppers: 5, rent: 10, budgetMult: 1.25, upgradeCost: 160,  repNeeded: 15,
      awning: ['#1f2340', '#fbf1df'], decor: 'shop',     blurb: 'A real door with a bell, and regulars who come back.' },
    { id: 'boutique', name: 'Boutique',      railSlots: 9,  shoppers: 7, rent: 25, budgetMult: 1.6, upgradeCost: 700,  repNeeded: 40,
      awning: ['#7a2e4f', '#fbf1df'], decor: 'boutique', blurb: 'Wallpaper, a chandelier and stylists who know your name.' },
    { id: 'house',    name: 'Fashion house', railSlots: 12, shoppers: 9, rent: 60, budgetMult: 2.2, upgradeCost: 2200, repNeeded: 70,
      awning: ['#1f2340', '#d2ab3a'], decor: 'house',    blurb: 'Your name over the door. Celebrities call ahead.' }
  ],

  /* ---------------------------------------------------------------- quotes */
  // {price} {style} {flaw} are filled in by the game.
  quotes: {
    bought:    ['This is exactly my style!', "Sold! I'm wearing it out the door.", "I've been looking for something like this.", 'Wrap it up, please!', 'My friends are going to ask where I got this.'],
    boughtOk:  ["Good enough for {price}. I'll take it.", 'Not perfect, but the price is right.', 'I can make this work.'],
    boughtFlaw:['I will take it, but that {flaw} is a shame.'],
    tooMuch:   ['Love it, but {price} is too much.', 'Gorgeous, but {price} is way over my budget.'],
    overBudget:['It is nice, but I cannot spend {price}.', '{price}? Not on my budget.'],
    notWorth:  ['Nice, but not worth {price} to me.', 'Hmm, at {price}? I will pass.', 'I would buy it for less than {price}.'],
    noMatch:   ['Nothing here feels {style} enough for me.', 'Not my style today. I wanted something {style}.'],
    flaw:      ['That {flaw} puts me off.', 'I would buy it if it did not have that {flaw}.'],
    empty:     ['Your rail is empty! I will come back another day.'],
    soldOut:   ['Sold out already? I will be back tomorrow!', 'Everything is gone! You must be doing something right.'],
    gift:      ['It has been in my closet for years. Make it shine!', "Don't give up, love.", 'I could not throw it away. You will know what to do.', 'Here. Pay me back with a good story.']
  },

  /* -------------------------------------------------------------- tutorial */
  tutorial: [
    { screen: 'thrift', title: 'Welcome to Prêtty',
      text: 'You have a market stall, a sewing machine, £60 and 8 hours a day. Turn thrifted clothes into pieces people love, and grow from a stall into a fashion house.' },
    { screen: 'thrift', title: 'The thrift rail',
      text: 'Six new pieces arrive every morning. Inspect one (1 hour) to learn if it is common, vintage or rare designer. You can haggle once per piece: often 25% off, sometimes the seller raises the price.' },
    { screen: 'studio', title: 'The design studio',
      text: 'Repair flaws or redesign a piece. Every change shows on the dress form before you pay for it. Your grandmother left you a stained top to practise on. Restoring vintage keeps its collector value; altering it does not.' },
    { screen: 'shop', title: 'Your shop',
      text: 'Hang pieces on the rail and set prices. Each piece scores Classic, Romantic, Street and Bold. Check what today\'s shoppers want and what they can spend.' },
    { screen: 'shop', title: 'Open the shop',
      text: 'Opening the shop ends the day. Each shopper buys their best match, or tells you why not. Then you pay rent and read the daily report. Trends change every 5 days.' }
  ],

  /* ------------------------------------------- prepared for future features */
  // Time Traveler eras: { id, name, year, unlockCost, options: [option ids it unlocks] }
  //   Give an option  unlock: { era: 'roaring20s' }  to tie it to an era.
  eras: [],
  // Fashion House staff: { id, name, role, wage, effect: { kind, amount } }
  staff: [],
  // Runway Rivals: { id, name, signatureStyle, skill }
  rivals: []
};
