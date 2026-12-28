export const BALANCE = {
  // Wave HP scaling (tune here without touching engine code)
  WAVE1_HP: 18,
  INITIAL_XP_NEXT: 24,
  XP_LEVEL_MULT: 1.28,
  XP_LEVEL_ADD: 18,
  HP_BASE: 16,
  HP_LINEAR: 9,
  HP_POWER_COEFF: 2.4,
  HP_POWER_EXP: 1.24,
  BOSS_HP_MULT: 3.4,
  BOSS_MIN_HP: 340,

  // Archetype multipliers & unlock waves
  ARMORED_UNLOCK_WAVE: 3,
  ARMORED_HP_MULT: 1.22,
  ARMORED_DR_NON_CRIT: 0.68,
  SPLITTER_UNLOCK_WAVE: 4,
  SPLITTER_HP_MULT: 0.82,
  REPAIR_UNLOCK_WAVE: 6,
  REPAIR_HP_MULT: 0.85,

  // Spawn counts
  MAX_REGULAR_SPAWN: 7,
  BOSS_WAVE_ADD_COUNT: 3,

  // Innate bounce escalation
  INNATE_BOUNCE_DMG_STEP: 0.18,
  INNATE_BOUNCE_DMG_CAP: 1.40,
  MINI_ORB_DMG_MULT: 0.55,
  LIGHTNING_DMG_MULT: 0.55
};
