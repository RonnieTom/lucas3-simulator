export type LucasOperatingState =
  | 'off'
  | 'selftest'
  | 'adjust'
  | 'paused'
  | 'active_30_2'
  | 'active_continuous'
  | 'vent_pause';

export type LucasLang = 'zh' | 'en';

export type PistonAnimState = 'retracted' | 'lowered' | 'compressing';

export type CameraPreset = 'iso' | 'side' | 'front' | 'top';

export interface LucasDeviceSnapshot {
  state: LucasOperatingState;
  cupLowered: boolean;         // true once suction cup lowered to chest in ADJUST
  startPositionLocked: boolean;// true once PAUSE locks start position
  batteryMinutes: number;      // 0..45.0 min (Stryker LUCAS 3 LiPo battery)
  spareBatteries: number;      // spare charged batteries in carrying case
  alarmMutedSec: number;       // 60s MUTE countdown
  btTransmitting: boolean;     // Bluetooth / LIFENET data transmit active
  compressionCount: number;    // total delivered compressions
  cycleStroke: number;         // 0..30 within current 30:2 cycle
  ventPauseRemainingSec: number; // 0..3.0s during 30:2 ventilation pause
  ventLedPulse: boolean;       // green ventilation alert LED state
  rateCpm: 102;                // 102 compressions/min (exact YCD rate)
  depthMm: 53;                 // 53 mm (exact YCD travel from lowered 0 to -0.053m)
  selftestStep: number;        // 0..4 LED sweep during POST
}
