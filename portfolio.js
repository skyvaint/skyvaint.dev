/* ==========================================================================
   Everything editable on the site lives here.
   Live numbers (players, visits, favorites, likes) refresh from Roblox; the
   `snapshot` values are only shown if Roblox can't be reached.
   ========================================================================== */
window.Portfolio = {
  /* The YOOOO between pages, and the hit that ends it. Both are cut from skyvaint's own recording.
     Leave them empty for the built-in voice and drum. */
  yo: "assets/sfx/yo.mp3",
  yoHit: "assets/sfx/yo-hit.mp3",
  /* The kamehameha, from myinstants.com/en/instant/kamehameha-fire-67210 */
  blast: "assets/sfx/kame-fire.mp3",

  robloxUserId: 1996540411,
  timezone: "Europe/Madrid",
  location: "Ciudad Real, ES",

  contact: {
    discord: { handle: "skyvaint", url: "https://discord.com/users/1367774975045406801" },
    roblox: { handle: "skyvaint", url: "https://www.roblox.com/users/1996540411/profile" },
    x: { handle: "skyvaint", url: "https://x.com/skyvaint" },
  },

  /* Games. `trailer` can be an .mp4/.webm in assets/ (plays muted on the card)
     or a YouTube link (opens in the details view). Leave it "" to show the
     Roblox thumbnails as a slideshow instead.
     Cards are ordered live by players online: active games first, then the
     upcoming game (status: "upcoming", big banner + links to the game and its owner), then games at 0 players
     as smaller cards. Leave blurb "" to hide the description. */
  games: [
    {
      universeId: 9674224595, placeId: 77393318863643,
      name: "Aura Ascension", role: "Liveops Programmer", studio: "BlockTurns",
      peakCcu: 80000,
      blurb: "Liveops: new systems, events and QOL updates to keep players engaged through an 80K CCU spike.",
      trailer: "assets/clips/aura.mp4",
      snapshot: { playing: 41, visits: 95328925, favorites: 3417709, up: 140894, down: 8609 },
    },
    {
      universeId: 8507699752, placeId: 73257710123935,
      name: "Poison Treats", role: "Liveops Programmer", studio: "Poisoned Things",
      peakCcu: 20000,
      blurb: "Liveops: shipping updates and keeping the game stable through a 20K CCU spike.",
      trailer: "",
      snapshot: { playing: 79, visits: 116018040, favorites: 10272118, up: 54824, down: 5557 },
    },
    {
      universeId: 8365871374, placeId: 72845937010155,
      name: "Gear Slap Tower", role: "Liveops Programmer", studio: "Brazilian Team",
      peakCcu: null, ccuNote: "2K constant",
      blurb: "Liveops on a tower game that holds a constant 2K players.",
      trailer: "",
      snapshot: { playing: 2269, visits: 269853750, favorites: 21176712, up: 210250, down: 11161 },
    },
    {
      universeId: 8306337706, placeId: 119350251891348,
      name: "Future Soccer", role: "Founder · Solo Dev", studio: "Future Sports",
      peakCcu: null, ccuNote: "In development", thumbs: 1,
      blurb: "A unique football experience for experienced players, built around momentum and physics.",
      trailer: "",
      snapshot: { playing: 0, visits: 400, favorites: 4, up: 6, down: 1 },
    },
    {
      universeId: 10771982978, placeId: 78862803369272,
      name: "SCORE", role: "Founder · Fullstack", studio: "demilian",
      owner: { name: "Demyz", url: "https://www.roblox.com/users/4044857628/profile" },
      status: "upcoming", banner: "assets/games/score-banner.webp", genre: ["Blue Lock", "Football", "Anime"],
      blurb: "An upcoming Blue Lock football game I'm building from the ground up. Now owned by Demyz and demilian, the owners of Revolver Arena.",
      trailer: "",
      clips: [
        { src: "assets/clips/score.mp4", label: "Match flow, from kickoff card to goal" },
        { src: "assets/clips/score-ui.mp4", label: "Spins, shop, keybinds and inventory" },
      ],
    },
    {
      universeId: 10770237203, placeId: 132974555712777,
      name: "Sneak For Eggs", role: "Owner · Fullstack", studio: "some bunch of farmers",
      peakCcu: null, ccuNote: "Fresh release",
      blurb: "A farm-to-base loop with egg hatching, passive income and training upgrades.",
      trailer: "assets/clips/eggs.mp4",
      snapshot: { playing: 0, visits: 1673, favorites: 8, up: 5, down: 3 },
    },
    {
      universeId: 10771351496, placeId: 82605394674193,
      name: "Be The Manager", role: "Programmer", studio: "Othorth Studios",
      peakCcu: null, ccuNote: "Live",
      blurb: "",
      trailer: "",
      snapshot: { playing: 241, visits: 166048, favorites: 6012, up: 127, down: 47 },
    },
    {
      universeId: 10771383023, placeId: 94831407518345,
      name: "TROLL Hug & Gear Tower", role: "Programmer", studio: "Wrong Decisions",
      peakCcu: null, ccuNote: "Live",
      blurb: "",
      trailer: "assets/clips/hug.mp4",
      snapshot: { playing: 47, visits: 83130, favorites: 9420, up: 40, down: 16 },
    },
    {
      universeId: 10772991177, placeId: 90831941913879,
      name: "Don't Press The Button Extreme", role: "Programmer", studio: "Colorful Party",
      peakCcu: null, ccuNote: "Live",
      blurb: "",
      trailer: "assets/clips/button.mp4",
      snapshot: { playing: 11, visits: 44814, favorites: 5568, up: 33, down: 29 },
    },
    {
      universeId: 10775792017, placeId: 133616997465873,
      name: "TROLL Carry Christmas Tower", role: "Programmer", studio: "Christmas Chapter",
      peakCcu: null, ccuNote: "Seasonal", thumbs: 1,
      blurb: "",
      trailer: "assets/clips/christmas.mp4",
      snapshot: { playing: 0, visits: 4948, favorites: 512, up: 12, down: 5 },
    },
  ],

  /* UI gallery — images in assets/ui/. Add more by appending entries. */
  ui: Array.from({ length: 23 }, (_, i) => {
    const n = String(i + 1).padStart(2, "0");
    return { src: `assets/ui/ui-${n}.webp`, thumb: `assets/ui/ui-${n}-sm.webp`, alt: `Roblox UI design ${i + 1}` };
  }),


  /* Showreel chapters: `t` is the second each one starts at in assets/clips/reel.mp4. */
  reel: [
    { t: 0, name: "SCORE" },
    { t: 5.2, name: "Football AI" },
    { t: 8.2, name: "Sneak For Eggs" },
    { t: 10.8, name: "Don't Press The Button" },
    { t: 13.6, name: "Aura Ascension" },
    { t: 16.4, name: "Character VFX" },
    { t: 18.8, name: "Combat" },
    { t: 21.6, name: "TROLL Hug" },
    { t: 24, name: "Scooter physics" },
  ],

  /* Systems shown running in the Systems section. A clip needs a poster next to
     it with the same name: combat.mp4 + combat.webp. `kanji` is the big lettering. */
  systems: [
    { name: "Football AI", kanji: "戦術", clip: "assets/clips/football-ai.mp4", desc: "AI players with dribble, shot and flow abilities, plus a scoreboard and minimap." },
    { name: "Combat", kanji: "連撃", clip: "assets/clips/combat.mp4", desc: "Light combos, heavies, block, dash and sprint, with a hit counter." },
    { name: "Ball control", kanji: "蹴球", clip: "assets/clips/ball.mp4", desc: "Shoot, pass, long ball, tackle and dribble on a physics ball." },
    { name: "Movement", kanji: "神速", clip: "assets/clips/movement.mp4", desc: "A custom movement controller on a parkour test map." },
    { name: "Vehicle physics", kanji: "疾走", clip: "assets/clips/scooter.mp4", desc: "A rideable scooter with wheelies, burnouts, bunny hops and a live speedometer." },
    { name: "Character VFX", kanji: "覚醒", clip: "assets/clips/transform.mp4", desc: "Transformation auras, ground effects and camera work." },
  ],

  /* UI captured in motion, shown above the gallery. */
  uiClips: [
    { src: "assets/clips/score-ui.mp4", label: "SCORE menus" },
    { src: "assets/clips/menu.mp4", label: "Bluelock Center mode select" },
  ],

  tools: ["Luau", "Studio", "Figma"],

  /* Client quotes. The section stays hidden while this is empty.
     { text: "…", name: "Client", role: "Owner, Studio" } */
  testimonials: [],

  studios: [
    { name: "BlockTurns Studio", role: "Liveops Programmer", when: "April – June", desc: "Keeping players engaged, coding new systems and QOL improvements." },
    { name: "Indigo Studios", role: "Programmer", when: "January – March", desc: "New systems, games and liveops for the Indigo experiences I maintained." },
    { name: "Future Soccer", role: "Founder / Solo Dev", when: "2024 – Today", desc: "My own project, focused on building a unique soccer experience." },
  ],

  /* Discord profile card. Names refresh live from Discord (via japi.rest); the
     images in assets/discord/ are the fallback if that service is down. */
  discordProfile: {
    id: "1367774975045406801",
    globalName: "skyvaint 吾艾",
    username: "skyvaint",
    clanTag: "SKY",
    about: "Roblox programmer & UI designer. DMs open for commissions and investors.",
  },
};
