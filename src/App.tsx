import { useCallback, useEffect, useRef, useState } from 'react';
import { Lucas3Panel } from './components/Lucas3Panel';
import { Lucas3Viewport3D } from './components/Lucas3Viewport3D';
import { lucasAudio } from './engine/lucasAudio';
import type { LucasDeviceSnapshot, LucasLang, PistonAnimState } from './types/lucas';

const INITIAL_DEVICE: LucasDeviceSnapshot = {
  state: 'off',
  cupLowered: false,
  startPositionLocked: false,
  batteryMinutes: 45.0,
  spareBatteries: 2,
  alarmMutedSec: 0,
  btTransmitting: false,
  compressionCount: 0,
  cycleStroke: 0,
  ventPauseRemainingSec: 0,
  ventLedPulse: false,
  rateCpm: 102,
  depthMm: 53,
  selftestStep: 0,
};

export default function App() {
  const [lang, setLang] = useState<LucasLang>('zh');
  const [audioMuted, setAudioMuted] = useState(false);
  const [device, setDevice] = useState<LucasDeviceSnapshot>(INITIAL_DEVICE);

  const deviceRef = useRef(device);
  deviceRef.current = device;

  const selftestTimersRef = useRef<number[]>([]);
  const ventLedTimerRef = useRef<number | null>(null);
  const btTimerRef = useRef<number | null>(null);
  const ventPauseIntervalRef = useRef<number | null>(null);

  const clearSelftestTimers = useCallback(() => {
    selftestTimersRef.current.forEach((id) => clearTimeout(id));
    selftestTimersRef.current = [];
  }, []);

  const clearVentPauseTimer = useCallback(() => {
    if (ventPauseIntervalRef.current !== null) {
      clearInterval(ventPauseIntervalRef.current);
      ventPauseIntervalRef.current = null;
    }
  }, []);

  const pulseVentLed = useCallback((durationMs = 360) => {
    if (ventLedTimerRef.current !== null) clearTimeout(ventLedTimerRef.current);
    setDevice((d) => ({ ...d, ventLedPulse: true }));
    ventLedTimerRef.current = window.setTimeout(() => {
      setDevice((d) => ({ ...d, ventLedPulse: false }));
      ventLedTimerRef.current = null;
    }, durationMs);
  }, []);

  // Derive exact 3D piston state from LUCAS 3 operating state
  const pistonState: PistonAnimState = (() => {
    if (device.state === 'active_30_2' || device.state === 'active_continuous') {
      return 'compressing';
    }
    if (
      device.state === 'paused' ||
      device.state === 'vent_pause' ||
      (device.state === 'adjust' && device.cupLowered)
    ) {
      return 'lowered';
    }
    return 'retracted';
  })();

  // Sync authentic recorded mechanical piston sound (run.wav) strictly with active compression state
  useEffect(() => {
    if (pistonState === 'compressing') {
      void lucasAudio.startPistonLoop();
    } else {
      lucasAudio.stopPistonLoop();
    }
  }, [pistonState]);

  // Master 1-second timer: battery drain while running, 60s mute countdown, low-battery warning tone, continuous 10/min vent LED
  const contVentCounterRef = useRef(0);
  const lowWarnCounterRef = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      const cur = deviceRef.current;
      if (cur.state === 'off' || cur.state === 'selftest') return;

      const isCompressing =
        cur.state === 'active_30_2' || cur.state === 'active_continuous';

      // Continuous mode ventilation alert: 10 times/min = every 6 seconds
      if (cur.state === 'active_continuous') {
        contVentCounterRef.current += 1;
        if (contVentCounterRef.current >= 6) {
          contVentCounterRef.current = 0;
          pulseVentLed(450);
          lucasAudio.playContinuousVentCue();
        }
      } else {
        contVentCounterRef.current = 0;
      }

      // Low battery warning beep every 6 seconds unless muted
      if (cur.batteryMinutes > 0 && cur.batteryMinutes <= 5 && cur.alarmMutedSec <= 0) {
        lowWarnCounterRef.current += 1;
        if (lowWarnCounterRef.current >= 6) {
          lowWarnCounterRef.current = 0;
          lucasAudio.playWarningAlarm();
        }
      } else {
        lowWarnCounterRef.current = 0;
      }

      setDevice((prev) => {
        const nextMute = Math.max(0, prev.alarmMutedSec - 1);
        const drain = isCompressing ? 1 / 60 : 0; // real 45 min active battery life
        const nextBatt = Math.max(0, prev.batteryMinutes - drain);

        if (nextBatt <= 0 && (isCompressing || prev.state === 'vent_pause')) {
          clearVentPauseTimer();
          lucasAudio.stopPistonLoop();
          lucasAudio.playWarningAlarm();
          return {
            ...prev,
            state: 'paused',
            batteryMinutes: 0,
            alarmMutedSec: nextMute,
            ventPauseRemainingSec: 0,
          };
        }

        return {
          ...prev,
          batteryMinutes: nextBatt,
          alarmMutedSec: nextMute,
        };
      });
    }, 1000);
    return () => clearInterval(id);
  }, [clearVentPauseTimer, pulseVentLed]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearSelftestTimers();
      clearVentPauseTimer();
      lucasAudio.stopPistonLoop();
    };
  }, [clearSelftestTimers, clearVentPauseTimer]);

  // Called frame-locked by Three.js every time the real 3D YCD piston hits peak compression depth!
  const handleCompressionStroke = useCallback(() => {
    const cur = deviceRef.current;
    if (cur.state !== 'active_30_2' && cur.state !== 'active_continuous') return;

    if (cur.state === 'active_30_2') {
      const nextCycle = cur.cycleStroke + 1;
      // Stryker LUCAS 3 v3.1: pre-ventilation alert on strokes 28, 29, 30
      if (nextCycle === 28 || nextCycle === 29) {
        pulseVentLed(240);
        lucasAudio.playPreVentAlert(false);
      } else if (nextCycle >= 30) {
        pulseVentLed(3000);
        lucasAudio.playPreVentAlert(true);
        // Enter 3.0-second ventilation pause (30:2) holding suction cup on chest!
        clearVentPauseTimer();
        setDevice((prev) => ({
          ...prev,
          state: 'vent_pause',
          compressionCount: prev.compressionCount + 1,
          cycleStroke: 30,
          ventPauseRemainingSec: 3.0,
        }));

        const startedAt = performance.now();
        ventPauseIntervalRef.current = window.setInterval(() => {
          const rem = Math.max(0, 3.0 - (performance.now() - startedAt) / 1000);
          if (rem <= 0.02) {
            clearVentPauseTimer();
            setDevice((prev) => {
              if (prev.state !== 'vent_pause') return prev;
              return {
                ...prev,
                state: 'active_30_2',
                cycleStroke: 0,
                ventPauseRemainingSec: 0,
              };
            });
          } else {
            setDevice((prev) =>
              prev.state === 'vent_pause' ? { ...prev, ventPauseRemainingSec: rem } : prev
            );
          }
        }, 100);
        return;
      }

      setDevice((prev) => ({
        ...prev,
        compressionCount: prev.compressionCount + 1,
        cycleStroke: nextCycle,
      }));
    } else {
      setDevice((prev) => ({
        ...prev,
        compressionCount: prev.compressionCount + 1,
      }));
    }
  }, [clearVentPauseTimer, pulseVentLed]);

  // --- Physical Hardware Button Handlers ---
  const handlePowerPress = () => {
    lucasAudio.unlock();
    const cur = deviceRef.current;
    if (cur.state === 'off') {
      clearSelftestTimers();
      clearVentPauseTimer();
      void lucasAudio.playBeep(0.24, 0.76);
      setDevice((prev) => ({
        ...prev,
        state: 'selftest',
        selftestStep: 1,
        cupLowered: false,
        startPositionLocked: false,
        cycleStroke: 0,
        ventPauseRemainingSec: 0,
      }));
      selftestTimersRef.current = [
        window.setTimeout(() => setDevice((p) => (p.state === 'selftest' ? { ...p, selftestStep: 2 } : p)), 260),
        window.setTimeout(() => setDevice((p) => (p.state === 'selftest' ? { ...p, selftestStep: 3 } : p)), 520),
        window.setTimeout(() => setDevice((p) => (p.state === 'selftest' ? { ...p, selftestStep: 4 } : p)), 780),
        window.setTimeout(() => {
          lucasAudio.playSelfTestReady();
          setDevice((p) => (p.state === 'selftest' ? { ...p, state: 'adjust', selftestStep: 0 } : p));
        }, 1080),
      ];
    } else {
      clearSelftestTimers();
      clearVentPauseTimer();
      lucasAudio.stopPistonLoop();
      void lucasAudio.playBeep(0.22, 0.68);
      if (cur.cupLowered) lucasAudio.playPneumaticShift(false);
      setDevice((prev) => ({
        ...prev,
        state: 'off',
        cupLowered: false,
        startPositionLocked: false,
        cycleStroke: 0,
        ventPauseRemainingSec: 0,
        ventLedPulse: false,
        btTransmitting: false,
        selftestStep: 0,
      }));
    }
  };

  const handleMuteAlarmPress = () => {
    const cur = deviceRef.current;
    if (cur.state === 'off' || cur.state === 'selftest') return;
    void lucasAudio.playBeep(0.2, 0.8);
    setDevice((prev) => ({
      ...prev,
      alarmMutedSec: prev.alarmMutedSec > 0 ? 0 : 60,
    }));
  };

  const handleTransmitPress = () => {
    const cur = deviceRef.current;
    if (cur.state === 'off' || cur.state === 'selftest') return;
    void lucasAudio.playBeep(0.2, 0.84);
    if (btTimerRef.current !== null) clearTimeout(btTimerRef.current);
    setDevice((prev) => ({ ...prev, btTransmitting: true }));
    btTimerRef.current = window.setTimeout(() => {
      setDevice((prev) => ({ ...prev, btTransmitting: false }));
      btTimerRef.current = null;
    }, 3200);
  };

  const handleAdjustPress = () => {
    const cur = deviceRef.current;
    if (cur.state === 'off' || cur.state === 'selftest') return;
    clearVentPauseTimer();
    void lucasAudio.playBeep(0.24, 0.76);
    if (cur.cupLowered) lucasAudio.playPneumaticShift(false);
    setDevice((prev) => ({
      ...prev,
      state: 'adjust',
      cupLowered: false,
      startPositionLocked: false,
      cycleStroke: 0,
      ventPauseRemainingSec: 0,
    }));
  };

  const handleLowerCupToggle = () => {
    const cur = deviceRef.current;
    if (cur.state !== 'adjust') return;
    const nextLowered = !cur.cupLowered;
    lucasAudio.playPneumaticShift(nextLowered);
    void lucasAudio.playBeep(0.18, nextLowered ? 0.72 : 0.8);
    setDevice((prev) => ({ ...prev, cupLowered: nextLowered }));
  };

  const handlePausePress = () => {
    const cur = deviceRef.current;
    if (cur.state === 'off' || cur.state === 'selftest') return;
    if (cur.state === 'adjust' && !cur.cupLowered) {
      // Must lower suction cup onto chest before PAUSE can lock start position!
      lucasAudio.playWarningAlarm();
      return;
    }
    clearVentPauseTimer();
    void lucasAudio.playBeep(0.24, 0.8);
    setDevice((prev) => ({
      ...prev,
      state: 'paused',
      cupLowered: true,
      startPositionLocked: true,
      ventPauseRemainingSec: 0,
    }));
  };

  const handleActive302Press = () => {
    const cur = deviceRef.current;
    if (cur.state === 'off' || cur.state === 'selftest' || cur.batteryMinutes <= 0) return;
    if (!cur.startPositionLocked && cur.state === 'adjust') {
      lucasAudio.playWarningAlarm();
      return;
    }
    clearVentPauseTimer();
    void lucasAudio.playBeep(0.25, 0.84);
    setDevice((prev) => ({
      ...prev,
      state: 'active_30_2',
      cupLowered: true,
      startPositionLocked: true,
      cycleStroke: prev.state === 'active_30_2' ? prev.cycleStroke : 0,
      ventPauseRemainingSec: 0,
    }));
  };

  const handleActiveContPress = () => {
    const cur = deviceRef.current;
    if (cur.state === 'off' || cur.state === 'selftest' || cur.batteryMinutes <= 0) return;
    if (!cur.startPositionLocked && cur.state === 'adjust') {
      lucasAudio.playWarningAlarm();
      return;
    }
    clearVentPauseTimer();
    void lucasAudio.playBeep(0.25, 0.84);
    setDevice((prev) => ({
      ...prev,
      state: 'active_continuous',
      cupLowered: true,
      startPositionLocked: true,
      ventPauseRemainingSec: 0,
    }));
  };

  const handleSwapBattery = () => {
    const cur = deviceRef.current;
    if (
      cur.state === 'active_30_2' ||
      cur.state === 'active_continuous' ||
      cur.state === 'vent_pause' ||
      cur.spareBatteries <= 0
    ) {
      return;
    }
    void lucasAudio.playBeep(0.24, 0.84);
    setDevice((prev) => ({
      ...prev,
      batteryMinutes: 45.0,
      spareBatteries: prev.spareBatteries - 1,
      alarmMutedSec: 0,
    }));
  };

  const handleSimulateLowBattery = () => {
    const cur = deviceRef.current;
    if (cur.state === 'off') return;
    lucasAudio.playWarningAlarm();
    setDevice((prev) => ({
      ...prev,
      batteryMinutes: prev.batteryMinutes <= 5 ? 45.0 : 4.2,
      alarmMutedSec: 0,
    }));
  };

  const handleToggleAudioMute = () => {
    const next = !audioMuted;
    setAudioMuted(next);
    lucasAudio.setMuted(next);
  };

  return (
    <main className="dual-layout">
      {/* LEFT HALF: Stryker LUCAS 3 Control Panel UI */}
      <Lucas3Panel
        device={device}
        lang={lang}
        audioMuted={audioMuted}
        onToggleLang={() => setLang((l) => (l === 'zh' ? 'en' : 'zh'))}
        onToggleAudioMute={handleToggleAudioMute}
        onPowerPress={handlePowerPress}
        onMuteAlarmPress={handleMuteAlarmPress}
        onTransmitPress={handleTransmitPress}
        onAdjustPress={handleAdjustPress}
        onLowerCupToggle={handleLowerCupToggle}
        onPausePress={handlePausePress}
        onActive302Press={handleActive302Press}
        onActiveContPress={handleActiveContPress}
        onSwapBattery={handleSwapBattery}
        onSimulateLowBattery={handleSimulateLowBattery}
      />

      {/* RIGHT HALF: Real Extracted prop_pacer.yft 3D Model & anim@prop_pacer.ycd Animation */}
      <Lucas3Viewport3D
        pistonState={pistonState}
        lang={lang}
        isPowerOn={device.state !== 'off'}
        cycleStroke={device.cycleStroke}
        is30to2={device.state === 'active_30_2' || device.state === 'vent_pause'}
        onCompressionStroke={handleCompressionStroke}
      />
    </main>
  );
}
