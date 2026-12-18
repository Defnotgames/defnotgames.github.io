// Track definitions: closed Catmull-Rom splines (x, y, z) in metres.
// Index 0 sits in the middle of the start/finish straight; cars drive in increasing-index direction.

export const TRACKS = [
  {
    id: 'boulevard',
    name: 'Neon Boulevard',
    blurb: 'Night-city circuit. Fast sweepers, a raised flyover and a tight hairpin.',
    theme: 'night',
    halfWidth: 9,
    runoff: 6,
    points: [
      [0, 0, 0], [0, 0, -120], [8, 0, -230], [50, 2, -320], [130, 5, -360], [220, 7, -350],
      [290, 8, -300], [300, 8, -230], [255, 7, -180], [200, 5, -150], [185, 3, -90],
      [225, 1, -40], [300, 0, -10], [370, 0, 40], [395, 0, 120], [370, 0, 200],
      [300, 0, 235], [215, 0, 225], [150, 2, 250], [90, 4, 300], [20, 3, 300],
      [-30, 1, 250], [-20, 0, 180], [0, 0, 100],
    ],
  },
  {
    id: 'coast',
    name: 'Sunset Coast',
    blurb: 'Palm-lined seafront at golden hour. Long flowing bends and a technical chicane.',
    theme: 'sunset',
    halfWidth: 9,
    runoff: 7,
    points: [
      [0, 0, 0], [0, 0, -140], [-20, 0, -250], [-90, 1, -310], [-180, 3, -300],
      [-230, 5, -240], [-220, 6, -170], [-260, 6, -110], [-330, 5, -90], [-390, 3, -30],
      [-390, 1, 60], [-330, 0, 120], [-260, 0, 110], [-210, 0, 160], [-200, 2, 240],
      [-140, 4, 300], [-60, 4, 300], [-10, 2, 240], [10, 0, 140],
    ],
  },
];
