// SOL ROJO — Puerto Palmera. Frozen map data for v2 (pure data module: no logic, no three.js, no side effects).
// Any module may import it (see DESIGN-V2.md "Imports"). It is the single source of truth for the coordinates that
// several packages need before the geometry exists. Units: metres. Rects are ALWAYS [x0, x1, z0, z1]. Headings: 0 = +Z.
// Owner: lead. Builders must not change numbers here without the lead: world, aircraft, story and intro all read them.

// World extents (raster, map, clamps, collider grid, lamp grid and chunk grids all derive from BOUNDS).
export const BOUNDS_V1 = { x0: -600, x1: 600, z0: -600, z1: 600 };
export const BOUNDS_V2 = { x0: -600, x1: 600, z0: -600, z1: 1100 };
// Active extents. Package MUNDO switches this line to BOUNDS_V2 in the same change that generates the south.
export const BOUNDS_V3 = { x0: -600, x1: 1000, z0: -600, z1: 1100 }; // the bay with its key
export const BOUNDS_V4 = { x0: -1160, x1: 1000, z0: -960, z1: 1100 }; // the country west and north of the city (campo.js), with the long motorway
export const BOUNDS = BOUNDS_V4;

// ---- the island across the bay: ISLA CANDELA, joined to Calle Mirador (z 480) by a bridge. isla.js makes it from its own tables; here is only what
// the others ask for: rect (whole island), the two crossings of the ring road (x, z), the line of the bridge and the foot of the lighthouse ----
export const CAYO = { name: 'Isla Candela', rect: [668, 992, 306, 554], x: [716, 815], z: [372, 507], bridgeZ: 480, light: { x: 936, z: 352 } };

// Interior spaces are built in "sky pockets": same x,z as the door, floor at y = SPACE_Y (see DESIGN-V2.md, 5).
export const SPACE_Y = 1000;

// Flight envelope (aircraft.js). Outside `warn` the HUD warns, outside `hard` the controls turn the aircraft back.
export const FLIGHT = {
  ceiling: 380,                                   // soft ceiling, metres above y = 0 (highest roof is about 235)
  warn: [-1300, 1300, -1150, 1350],
  hard: [-1500, 1550, -1350, 1550],
};

// ---- south extension: district "Las Salinas" (two block rows, z 560..720) ----
export const SALINAS = {
  name: 'Las Salinas',
  zLines: [640, 720],                             // new east-west street lines after 560
  zNames: { 640: 'Calle Salinera', 720: 'Avenida del Aeropuerto' },
  zWidths: { 640: 12, 720: 18 },
  mainZ: [720],
};

// ---- the nightclub: LA MEDUSA ELÉCTRICA (cell x 320..385, z 640..720, facing the Bulevar del Mar) ----
export const CLUB = {
  id: 'club', name: 'La Medusa Eléctrica', owner: 'Olvido Santacruz',
  cell: { lx: 320, lz: 640 },
  lot: [333, 372, 650, 707],
  building: [333, 362, 656, 700], h: 11,
  door: { x: 362, z: 678, heading: Math.PI / 2 },       // main entrance (front 'px')
  back: { x: 347, z: 656, heading: Math.PI },           // artists' entrance in the alley (front 'nz')
  forecourt: [362, 372, 656, 700],
};

// ---- airport: AEROPUERTO PUNTA GARZA ----
export const AIRPORT = {
  name: 'Aeropuerto Punta Garza',
  // the Bulevar del Mar ends at the junction with z = 720; the promenade (x 394..402) and the beach go on to z = 945, east
  // of the airfield, so nothing of the airfield north of the runway passes x = 392
  rect: [-500, 392, 729, 1075],
  // runway along X. '09' = the west threshold, take-off heading east over the sea (+X, heading +PI/2).
  runway: { x0: -440, x1: 440, z: 1000, width: 40, name: '09-27', touchdown09: -380, touchdown27: 380 },
  seaPlatform: [392, 452, 960, 1040],             // concrete platform carrying the runway end over the promenade line and beach
  taxiway: { x0: -420, x1: 392, z: 946, width: 20 },
  connectors: [-410, -200, 0, 200, 382],          // x centres of the taxiway-runway links (width 20, z 956..980)
  apron: [-230, 250, 800, 936],
  terminal: { rect: [-70, 70, 746, 792], h: 14, door: { x: 0, z: 746, heading: Math.PI }, airside: { x: 0, z: 792, heading: 0 } },
  tower: { rect: [96, 106, 770, 780], h: 42, door: { x: 101, z: 770, heading: Math.PI } },
  hangarApron: [-390, -248, 886, 936],
  // open shells (3 walls + roof, no door): walk or taxi straight in through the +Z side. They are not interiors.
  // Colliders: three wall boxes and a roof box with y0, never one full box (DESIGN-V2.md, 4).
  hangars: [
    { id: 'hangarA', rect: [-384, -346, 892, 926], h: 13, label: 'A' },
    { id: 'hangarB', rect: [-338, -300, 892, 926], h: 13, label: 'B' },
    { id: 'hangarC', rect: [-292, -254, 892, 926], h: 13, label: 'C' },
  ],
  aeroclub: { rect: [-390, -362, 735, 751], h: 5, door: { x: -376, z: 735, heading: Math.PI } },
  heliport: [280, 390, 744, 936],
  heliportOffice: { rect: [286, 306, 746, 758], h: 4.5, door: { x: 296, z: 746, heading: Math.PI } },
  gate: { x: 265, z: 729, width: 12 },            // vehicle gate to airside (open barrier, breakable)
  fuel: [112, 150, 746, 764],
  windsock: { x: -120, z: 968 },
  // access loop: extra road nodes / edges joined to grid nodes (x,z) on z = 720
  serviceRoad: { name: 'Camino de los Hangares', width: 12, points: [[-400, 720], [-400, 880], [-240, 880], [-240, 720]] },
  // parked aircraft (aircraft.js spawns them; heading = nose direction)
  stands: [
    { id: 'P1', kind: 'plane', x: -190, z: 880, heading: 0 },
    { id: 'P2', kind: 'plane', x: -165, z: 880, heading: 0 },
    { id: 'P3', kind: 'stunt', x: -140, z: 880, heading: 0 },
    { id: 'J1', kind: 'jet', x: 40, z: 860, heading: 0 },
    { id: 'J2', kind: 'jet', x: 90, z: 860, heading: 0 },
  ],
  pads: [
    { id: 'H1', x: 300, z: 800, r: 8 }, { id: 'H2', x: 334, z: 800, r: 8 }, { id: 'H3', x: 368, z: 800, r: 8 },
  ],
  // nothing taller than 12 m inside this strip (approach and climb-out)
  clearZone: [-760, 1100, 940, 1060],
};

// Hand-made interiors. world.js registers their doors with these ids (world.addDoor), interiors.js builds `kind`.
export const SPECIAL_DOORS = [
  { id: 'safehouse', kind: 'safehouse', name: 'Piso de Daniel' },
  { id: 'gunShop', kind: 'gunshop', name: 'Armería Tornillo' },
  { id: 'police', kind: 'police', name: 'Comisaría Central' },
  { id: 'hospital', kind: 'hospital', name: 'Hospital San Rafael' },
  { id: 'cinema', kind: 'cinema', name: 'Cine Coral' },
  { id: 'motel', kind: 'motel', name: 'Motel Flamenco' },
  { id: 'garage', kind: 'workshop', name: 'Taller Quintana' },
  { id: 'bank', kind: 'bank', name: 'Banco Palmera' },
  { id: 'valcarcel', kind: 'office', name: 'Torre Aldana', lift: true, roof: true },
  { id: 'terminal', kind: 'terminal', name: 'Aeropuerto Punta Garza' },
  { id: 'terminalAir', kind: 'terminal', name: 'Terminal: salida a pista', space: 'terminal' },
  { id: 'tower', kind: 'tower', name: 'Torre de control', lift: true, roof: true },
  { id: 'aeroclub', kind: 'aeroclub', name: 'Aeroclub Garza' },
  { id: 'heliport', kind: 'office', name: 'Helipuerto Palmera' },
  { id: 'club', kind: 'club', name: 'La Medusa Eléctrica' },
  { id: 'clubBack', kind: 'club', name: 'La Medusa Eléctrica: camerinos', space: 'club' },
];

// speed cameras: [axis of the road, its line, where along it, half width, limit]
export const RADARES = [['z', 0, 280, 9, 80], ['z', -320, 120, 9, 80], ['z', 385, 280, 9, 80], ['x', 0, -200, 9, 80], ['x', -320, 200, 9, 80], ['x', 720, 120, 9, 80], ['z', -560, -40, 10, 120], ['x', -560, -120, 10, 120], ['x', 560, 40, 10, 120], ['x', -770, 150, 15, 120], ['z', -872, 390, 15, 120]];
