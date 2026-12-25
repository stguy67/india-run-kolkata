// Run tuning. Distances are metres, speeds are metres per second.

export const RUN = {
  startSpeed: 5.2,        // starts in the run gait
  maxSpeed: 10,           // feet stay matched to the ground below ~10 m/s (see INTEGRATION.md)
  accel: 0.12,            // speed gained per second
  sprintAt: 6.6,          // run -> sprint crossover
  lives: 3,               // hits before game over
  hitSlowdown: 0.75,      // speed multiplier after a hit
  minSpeedAfterHit: 4.5,
  spawnStart: -45,        // first obstacle row, metres ahead of the start line
  spawnAhead: 110,        // keep obstacles spawned this far ahead of the runner
  rowSpacing: [22, 30],   // random gap between obstacle rows
};
