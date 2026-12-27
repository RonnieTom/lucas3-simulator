import React from 'react';
import { ArrowDownToLine, ArrowUpFromLine, BatteryCharging, Volume2, VolumeX } from 'lucide-react';
import type { LucasDeviceSnapshot, LucasLang } from '../types/lucas';

interface Lucas3PanelProps {
  device: LucasDeviceSnapshot;
  lang: LucasLang;
  audioMuted: boolean;
  onToggleLang: () => void;
  onToggleAudioMute: () => void;
  onPowerPress: () => void;
  onMuteAlarmPress: () => void;
  onTransmitPress: () => void;
  onAdjustPress: () => void;
  onLowerCupToggle: () => void;
  onPausePress: () => void;
  onActive302Press: () => void;
  onActiveContPress: () => void;
  onSwapBattery: () => void;
  onSimulateLowBattery: () => void;
}

export const Lucas3Panel: React.FC<Lucas3PanelProps> = ({
  device,
  lang,
  audioMuted,
  onToggleLang,
  onToggleAudioMute,
  onPowerPress,
  onMuteAlarmPress,
  onTransmitPress,
  onAdjustPress,
  onLowerCupToggle,
  onPausePress,
  onActive302Press,
  onActiveContPress,
  onSwapBattery,
  onSimulateLowBattery,
}) => {
  const powered = device.state !== 'off';
  const selftest = device.state === 'selftest';
  const running = device.state === 'active_30_2' || device.state === 'active_continuous';
  const lowBattery = device.batteryMinutes > 0 && device.batteryMinutes <= 5;
  const flatBattery = device.batteryMinutes <= 0;

  // Battery LED bar count (3 green LEDs; low battery = 1 flashing amber LED)
  const battFraction = Math.max(0, Math.min(1, device.batteryMinutes / 45));
  const barsLit = flatBattery ? 0 : battFraction > 0.66 ? 3 : battFraction > 0.33 ? 2 : 1;

  // LED states matching real Stryker LUCAS 3 v3.1 hardware
  const ledAdjust = (selftest && device.selftestStep >= 1) || device.state === 'adjust';
  const ledPause = (selftest && device.selftestStep >= 2) || device.state === 'paused';
  const ledAct302 =
    (selftest && device.selftestStep >= 3) ||
    device.state === 'active_30_2' ||
    device.state === 'vent_pause';
  const ledActCont =
    (selftest && device.selftestStep >= 3) || device.state === 'active_continuous';
  const ledVent = (selftest && device.selftestStep >= 4) || device.ventLedPulse;
  const ledBt = (selftest && device.selftestStep >= 2) || device.btTransmitting;
  const ledWarn =
    (selftest && device.selftestStep === 1) ||
    (powered && (lowBattery || flatBattery));

  const statusText = (() => {
    if (device.state === 'off') {
      return lang === 'zh'
        ? '已关机 — 按左上角 ⏻ 电源键开机自检'
        : 'POWER OFF — Press ⏻ to power on & run self-test';
    }
    if (device.state === 'selftest') {
      return lang === 'zh' ? '正在执行开机自检...' : 'Running power-on self-test...';
    }
    if (flatBattery) {
      return lang === 'zh'
        ? '电池已耗尽 — 请在暂停或关机状态下更换备用电池'
        : 'BATTERY DEPLETED — Swap battery while paused or off';
    }
    if (device.state === 'adjust') {
      if (!device.cupLowered) {
        return lang === 'zh'
          ? '1. ADJUST — 请点击下方「下压吸盘贴胸」再按 2 (PAUSE) 锁定'
          : '1. ADJUST — Lower suction cup onto chest, then press 2 (PAUSE)';
      }
      return lang === 'zh'
        ? '1. ADJUST — 吸盘已贴合胸骨，请按 2 (PAUSE) 锁定起始位置'
        : '1. ADJUST — Cup on chest. Press 2 (PAUSE) to lock start position';
    }
    if (device.state === 'paused') {
      return lang === 'zh'
        ? '2. PAUSE — 起始位置已锁定，按 3 (30:2 或 连续) 启动机械按压'
        : '2. PAUSE — Start position locked. Press 3 (30:2 or Continuous) to start';
    }
    if (device.state === 'vent_pause') {
      return lang === 'zh'
        ? `3. ACTIVE 30:2 — 通气停顿 (${device.ventPauseRemainingSec.toFixed(1)}s) · 请给予 2 次人工通气`
        : `3. ACTIVE 30:2 — Ventilation Pause (${device.ventPauseRemainingSec.toFixed(1)}s) · Deliver 2 breaths`;
    }
    if (device.state === 'active_30_2') {
      return lang === 'zh'
        ? `3. ACTIVE 30:2 — 正在机械按压 (102 次/分 · 第 ${device.cycleStroke}/30 次)`
        : `3. ACTIVE 30:2 — Compressing @ 102/min (Stroke ${device.cycleStroke}/30)`;
    }
    return lang === 'zh'
      ? '3. ACTIVE 连续模式 — 持续机械按压 (102 次/分 · 每分钟 10 次通气提示灯)'
      : '3. ACTIVE Continuous — Uninterrupted 102/min (10/min vent alert LED)';
  })();

  return (
    <div className="panel-pane">
      {/* Minimal clean header inside left UI pane */}
      <div className="panel-header">
        <div className="panel-brand">
          <span className={`brand-indicator ${running ? 'run' : powered ? 'on' : ''}`} />
          <div>
            <h1>STRYKER LUCAS 3 (v3.1)</h1>
            <p>{lang === 'zh' ? '自动机械心肺复苏仪控制面板' : 'Chest Compression System Control Panel'}</p>
          </div>
        </div>

        <div className="header-actions">
          <button type="button" className="mini-btn" onClick={onToggleAudioMute} title="Audio">
            {audioMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <button type="button" className="mini-btn" onClick={onToggleLang}>
            {lang === 'zh' ? 'EN' : '中文'}
          </button>
        </div>
      </div>

      {/* Official Stryker LUCAS 3 v3.1 Control Faceplate + Sub-Pixel Calibrated LEDs & Hitboxes */}
      <div className="faceplate-stage">
        <div className="faceplate-box">
          <img
            src="./devices/lucas3-faceplate.png"
            alt="Stryker LUCAS 3 v3.1 Control Panel"
            className="faceplate-img"
            draggable={false}
          />

          {/* 4 Main Circular Mode LEDs (exact pixel coordinates from official_lucas3_panel) */}
          <div
            className={`led-dot green ${ledAdjust ? 'lit' : ''}`}
            style={{ left: '26.32%', top: '54.76%' }}
          />
          <div
            className={`led-dot green ${ledPause ? 'lit' : ''}`}
            style={{ left: '51.52%', top: '55.18%' }}
          />
          <div
            className={`led-dot green ${ledActCont ? (ledVent ? 'lit vent-flash' : 'lit') : ''}`}
            style={{ left: '83.34%', top: '41.84%' }}
          />
          <div
            className={`led-dot green ${ledAct302 ? (ledVent ? 'lit vent-flash' : 'lit') : ''}`}
            style={{ left: '83.37%', top: '68.04%' }}
          />

          {/* Bluetooth & Wi-Fi Transmit Status Glow */}
          <div
            className={`bt-glow ${ledBt ? 'lit' : ''}`}
            style={{ left: '90.24%', top: '16.69%' }}
          />
          <div
            className={`bt-glow ${ledBt ? 'lit' : ''}`}
            style={{ left: '90.21%', top: '25.37%' }}
          />

          {/* Warning Triangle Amber/Red Glow */}
          <div
            className={`warn-led ${ledWarn ? (flatBattery ? 'red' : 'amber') : ''}`}
            style={{ left: '67.75%', top: '22.90%' }}
          />

          {/* 3 Individual Live Battery Gauge Bars (exact calibrated pixel rectangles) */}
          {[
            { left: '33.27%', idx: 0 },
            { left: '36.60%', idx: 1 },
            { left: '39.92%', idx: 2 },
          ].map(({ left, idx }) => {
            const isLit = powered && idx < barsLit;
            const isLowBar = powered && lowBattery && idx === 0;
            return (
              <span
                key={idx}
                className={`batt-seg-abs ${isLowBar ? 'low-amber' : isLit ? 'lit-green' : ''}`}
                style={{ left, top: '17.95%', width: '2.66%', height: '7.55%' }}
              />
            );
          })}

          {/* Invisible Physical Tactile Button Hitboxes (Zero hover outline / zero flash) */}
          <button
            type="button"
            className="hw-btn round"
            style={{ left: '8.2%', top: '10.7%', width: '11.8%', height: '21.2%' }}
            onClick={onPowerPress}
            aria-label="ON / OFF"
            title={lang === 'zh' ? '电源开 / 关 (ON/OFF)' : 'Power ON / OFF'}
          />
          <button
            type="button"
            className="hw-btn round"
            style={{ left: '55.0%', top: '13.0%', width: '9.4%', height: '16.8%' }}
            onClick={onMuteAlarmPress}
            aria-label="MUTE"
            title={lang === 'zh' ? '静音报警 60 秒 (MUTE)' : 'Mute alarm 60s'}
          />
          <button
            type="button"
            className="hw-btn round"
            style={{ left: '77.8%', top: '13.0%', width: '9.4%', height: '16.8%' }}
            onClick={onTransmitPress}
            aria-label="TRANSMIT DATA"
            title={lang === 'zh' ? '蓝牙 / Wi-Fi 数据传输' : 'Transmit Data (BT / Wi-Fi)'}
          />
          <button
            type="button"
            className="hw-btn round"
            style={{ left: '11.4%', top: '50.8%', width: '14.5%', height: '25.4%' }}
            onClick={onAdjustPress}
            aria-label="1 ADJUST"
            title={lang === 'zh' ? '1. ADJUST 调整吸盘位置' : '1. ADJUST suction cup position'}
          />
          <button
            type="button"
            className="hw-btn round"
            style={{ left: '37.8%', top: '51.5%', width: '13.4%', height: '24.0%' }}
            onClick={onPausePress}
            aria-label="2 PAUSE"
            title={lang === 'zh' ? '2. PAUSE 暂停 / 锁定起始位置' : '2. PAUSE / Lock start position'}
          />
          <button
            type="button"
            className="hw-btn round"
            style={{ left: '69.4%', top: '38.4%', width: '13.5%', height: '23.8%' }}
            onClick={onActiveContPress}
            aria-label="3 ACTIVE Continuous"
            title={lang === 'zh' ? '3. ACTIVE 连续按压模式 (▶)' : '3. ACTIVE Continuous compressions'}
          />
          <button
            type="button"
            className="hw-btn round"
            style={{ left: '69.4%', top: '64.6%', width: '13.5%', height: '23.8%' }}
            onClick={onActive302Press}
            aria-label="3 ACTIVE 30:2"
            title={lang === 'zh' ? '3. ACTIVE 30:2 间断按压模式 (▶ 30:2)' : '3. ACTIVE 30:2 compressions'}
          />
        </div>
      </div>

      {/* Physical Suction Cup Hand Action & Battery / Status Readout */}
      <div className="status-dock">
        <div className={`status-banner ${lowBattery || flatBattery ? 'warn' : running ? 'active' : ''}`}>
          <span>{statusText}</span>
          {device.alarmMutedSec > 0 && (
            <span className="mute-pill">MUTE {device.alarmMutedSec}s</span>
          )}
        </div>

        {/* Manual two-finger suction cup positioning action (active in ADJUST mode) */}
        <div className="cup-action-row">
          <button
            type="button"
            className={`cup-btn ${device.state === 'adjust' ? 'ready' : ''}`}
            disabled={device.state !== 'adjust'}
            onClick={onLowerCupToggle}
          >
            {device.cupLowered ? <ArrowUpFromLine size={15} /> : <ArrowDownToLine size={15} />}
            <span>
              {device.cupLowered
                ? lang === 'zh'
                  ? '向上收起吸盘（重新调整）'
                  : 'Retract Suction Cup'
                : lang === 'zh'
                  ? '双指下压吸盘贴紧患者胸骨'
                  : 'Push Suction Cup Down to Chest'}
            </span>
          </button>

          <button
            type="button"
            className="swap-btn"
            disabled={running || device.state === 'vent_pause' || device.spareBatteries <= 0}
            onClick={onSwapBattery}
            title={
              running
                ? lang === 'zh'
                  ? '请先按 2 (PAUSE) 暂停后再换电池'
                  : 'Press PAUSE before swapping battery'
                : undefined
            }
          >
            <BatteryCharging size={15} />
            <span>
              {lang === 'zh'
                ? `更换电池 (备 ${device.spareBatteries})`
                : `Swap Battery (${device.spareBatteries})`}
            </span>
          </button>
        </div>

        {/* Compact numeric telemetry bar */}
        <div className="stats-row">
          <div className="stat-item">
            <label>{lang === 'zh' ? '按压频率' : 'RATE'}</label>
            <strong>{running ? `${device.rateCpm} /min` : '---'}</strong>
          </div>
          <div className="stat-item">
            <label>{lang === 'zh' ? '按压深度' : 'DEPTH'}</label>
            <strong>{running ? `${device.depthMm} mm` : '---'}</strong>
          </div>
          <div className="stat-item">
            <label>{lang === 'zh' ? '累计按压' : 'STROKES'}</label>
            <strong>{device.compressionCount}</strong>
          </div>
          <div className="stat-item">
            <label>{lang === 'zh' ? '电池续航' : 'BATTERY'}</label>
            <strong className={lowBattery || flatBattery ? 'text-warn' : ''}>
              {device.batteryMinutes.toFixed(1)} min
            </strong>
          </div>
          <button
            type="button"
            className="low-batt-test"
            onClick={onSimulateLowBattery}
            title={lang === 'zh' ? '测试低电量黄灯报警与 60 秒静音键' : 'Test low battery warning & 60s mute'}
          >
            {lang === 'zh' ? '测低电报警' : 'Low Batt'}
          </button>
        </div>
      </div>
    </div>
  );
};
