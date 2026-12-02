// Everything the eye sees: the neon night circuit, six distinct cars, speed
// effects, the full race HUD (position, lap, time, speed, boost) and the title,
// countdown, pause and finish screens. The logical playfield is 1280x720; the
// canvas is exactly that size, so a screenshot is the game at 1:1.
import { BOOST_PADS, FIELD, KMH_PER_PX, LAPS, OIL_SLICKS, PALETTE, RACERS, TRACK_HALF } from './config.js';
import { centrelinePoints, lapLength, normalAt, pointAt, tangentAt, wrapDistance } from './track.js';
import { carPosition, playerCar } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** "1:23.456" from milliseconds; "--:--.---" when there is no time yet. */
export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** 1 -> "1st", 2 -> "2nd", 3 -> "3rd", anything else -> "4th" and so on. */
export function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

const ORDINAL_COLOURS = ['#facc15', '#e2e8f0', '#d97706', '#9aa3b8', '#9aa3b8', '#9aa3b8'];

/** Create the renderer for a canvas. */
export function createRenderer(canvas) {
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');
  const length = lapLength();
  const line = centrelinePoints();

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function tracePath(scale) {
    ctx.beginPath();
    ctx.moveTo(line[0][0], line[0][1]);
    for (let i = 1; i < line.length; i += 1) ctx.lineTo(line[i][0], line[i][1]);
    ctx.closePath();
    if (scale) ctx.lineWidth = scale;
  }

  /** City blocks and neon dots behind the circuit. */
  function drawBackdrop() {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.fillStyle = PALETTE.city;
    const blocks = [
      [60, 90, 180, 90], [300, 90, 130, 70], [980, 90, 200, 90], [60, 380, 60, 160],
      [1220, 90, 40, 200], [560, 420, 180, 90], [820, 420, 130, 90], [980, 640, 220, 60],
      [60, 640, 120, 60], [420, 640, 180, 60],
    ];
    for (const [x, y, w, h] of blocks) {
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = PALETTE.cityGlow;
      ctx.fillRect(x + 8, y + 8, w - 16, 3);
      ctx.fillStyle = PALETTE.city;
    }
    // Distant neon windows: a few glowing dots that never move.
    const dots = [[90, 120, '#22d3ee'], [340, 110, '#f472b6'], [1010, 120, '#facc15'], [600, 450, '#22d3ee'], [860, 450, '#f472b6'], [90, 660, '#a3e635'], [1100, 660, '#22d3ee']];
    for (const [x, y, colour] of dots) {
      ctx.fillStyle = colour;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(x, y, 5, 5);
      ctx.globalAlpha = 1;
    }
  }

  /** The circuit: kerbs, asphalt, centre dashes, finish line, pads and oil. */
  function drawTrack(state) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Outer kerb band, then asphalt, then a neon edge glow.
    ctx.strokeStyle = PALETTE.asphaltEdge;
    tracePath(TRACK_HALF * 2 + 20);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphalt;
    tracePath(TRACK_HALF * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.35)';
    tracePath(TRACK_HALF * 2 + 4);
    ctx.stroke();
    // Centre dashes.
    ctx.strokeStyle = PALETTE.centreLine;
    ctx.setLineDash([26, 34]);
    tracePath(3);
    ctx.stroke();
    ctx.setLineDash([]);
    // Red/white kerb ticks on the sharpest corners.
    for (let s = 0; s < length; s += 26) {
      const ahead = tangentAt(s + 10);
      const behind = tangentAt(s - 10);
      let turn = ahead - behind;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      if (Math.abs(turn) < 0.055) continue;
      const centre = pointAt(s);
      const normal = normalAt(s);
      const side = turn > 0 ? -1 : 1;
      const x1 = centre[0] + normal[0] * TRACK_HALF * side;
      const y1 = centre[1] + normal[1] * TRACK_HALF * side;
      const x2 = centre[0] + normal[0] * (TRACK_HALF + 10) * side;
      const y2 = centre[1] + normal[1] * (TRACK_HALF + 10) * side;
      ctx.strokeStyle = (Math.floor(s / 26) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    drawFinishLine();
    drawBoostPads();
    drawOilSlicks();
    drawSkids(state);
    drawParticles(state);
  }

  /** Checkered start/finish band across the road at s = 0. */
  function drawFinishLine() {
    const centre = pointAt(0);
    const normal = normalAt(0);
    const heading = tangentAt(0);
    const across = [-Math.sin(heading), Math.cos(heading)];
    void across;
    const half = TRACK_HALF;
    const rows = 2;
    const cols = 8;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const t = -half + (c + 0.5) * ((half * 2) / cols);
        const along = (r - 0.5) * 9;
        const x = centre[0] + normal[0] * t + Math.cos(heading) * along;
        const y = centre[1] + normal[1] * t + Math.sin(heading) * along;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f7fa' : '#11141b';
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(heading);
        ctx.fillRect(-((half * 2) / cols) / 2, -4.5, (half * 2) / cols, 9);
        ctx.restore();
      }
    }
    // "START" painted on the road just past the line.
    ctx.save();
    ctx.translate(centre[0] + Math.cos(heading) * 42, centre[1] + Math.sin(heading) * 42);
    ctx.rotate(heading);
    ctx.fillStyle = 'rgba(245, 247, 250, 0.75)';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 0, 0);
    ctx.restore();
  }

  /** Glowing cyan chevrons where a boost pad sits. */
  function drawBoostPads() {
    for (const pad of BOOST_PADS) {
      const padS = pad.at * length;
      const centre = pointAt(padS);
      const normal = normalAt(padS);
      const heading = tangentAt(padS);
      const cx = centre[0] + normal[0] * pad.d * TRACK_HALF;
      const cy = centre[1] + normal[1] * pad.d * TRACK_HALF;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(heading);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.28)';
      ctx.fillRect(-46, -34, 92, 68);
      ctx.strokeStyle = PALETTE.neonCyan;
      ctx.lineWidth = 4;
      ctx.shadowColor = PALETTE.neonCyan;
      ctx.shadowBlur = 12;
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(i * 28 - 10, -22);
        ctx.lineTo(i * 28 + 12, 0);
        ctx.lineTo(i * 28 - 10, 22);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Dark glossy oil slicks with a purple sheen. */
  function drawOilSlicks() {
    for (const slick of OIL_SLICKS) {
      const slickS = slick.at * length;
      const centre = pointAt(slickS);
      const normal = normalAt(slickS);
      const x = centre[0] + normal[0] * slick.d * TRACK_HALF;
      const y = centre[1] + normal[1] * slick.d * TRACK_HALF;
      ctx.fillStyle = '#12081f';
      ctx.beginPath();
      ctx.ellipse(x, y, 24, 16, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(167, 139, 250, 0.35)';
      ctx.beginPath();
      ctx.ellipse(x - 6, y - 4, 8, 4, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSkids(state) {
    for (const skid of state.skids) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, skid.life / 1.6) * 0.5;
      ctx.strokeStyle = '#0b0e18';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(skid.x - Math.cos(skid.angle) * 12, skid.y - Math.sin(skid.angle) * 12);
      ctx.lineTo(skid.x + Math.cos(skid.angle) * 12, skid.y + Math.sin(skid.angle) * 12);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** One car: body, roof, windshield, headlight beam, taillights, number. */
  function drawCar(car, isPlayer, highlight) {
    const pos = carPosition(car);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pos.angle);
    // Headlight beam ahead.
    const beam = ctx.createLinearGradient(14, 0, 90, 0);
    beam.addColorStop(0, 'rgba(255, 244, 200, 0.20)');
    beam.addColorStop(1, 'rgba(255, 244, 200, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(12, -6);
    ctx.lineTo(92, -26);
    ctx.lineTo(92, 26);
    ctx.lineTo(12, 6);
    ctx.closePath();
    ctx.fill();
    // Body.
    ctx.shadowColor = car.colour;
    ctx.shadowBlur = highlight ? 16 : 8;
    ctx.fillStyle = car.colour;
    roundRect(-17, -10, 34, 20, 6);
    ctx.fill();
    ctx.shadowBlur = 0;
    // Roof and windshield.
    ctx.fillStyle = car.dark;
    roundRect(-6, -8, 13, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(5, -7, 5, 14);
    // Taillights.
    ctx.fillStyle = '#ff2d55';
    ctx.fillRect(-18, -9, 3, 5);
    ctx.fillRect(-18, 4, 3, 5);
    // Headlights.
    ctx.fillStyle = '#fff7cc';
    ctx.fillRect(15, -9, 3, 5);
    ctx.fillRect(15, 4, 3, 5);
    // Number on the roof.
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.driver + 1), 0, 0.5);
    ctx.restore();
    if (isPlayer) {
      // White ring and YOU tag so the player's car is unmistakable.
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('YOU', pos.x, pos.y - 34);
      ctx.restore();
    }
  }

  /** Speed streaks trailing the player's car at high speed. */
  function drawSpeedLines(player) {
    if (player.speed < 300) return;
    const pos = carPosition(player);
    const strength = Math.min(1, (player.speed - 300) / 130);
    ctx.save();
    ctx.globalAlpha = 0.35 * strength;
    ctx.strokeStyle = '#cfe8ff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i += 1) {
      const spread = (i - 3) * 14;
      const nx = -Math.sin(pos.angle) * spread;
      const ny = Math.cos(pos.angle) * spread;
      const bx = pos.x + nx - Math.cos(pos.angle) * 30;
      const by = pos.y + ny - Math.sin(pos.angle) * 30;
      const ex = bx - Math.cos(pos.angle) * (26 + strength * 30);
      const ey = by - Math.sin(pos.angle) * (26 + strength * 30);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** The race HUD: position, lap, time, speed, boost and the position tower. */
  function drawHud(state, screen) {
    const player = playerCar(state);
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, FIELD.width, 58);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 58.5);
    ctx.lineTo(FIELD.width, 58.5);
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Position.
    ctx.textAlign = 'left';
    ctx.fillStyle = ORDINAL_COLOURS[player.rank - 1];
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText(ordinal(player.rank), 18, 31);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText(`/ ${RACERS}`, 96, 34);
    // Lap.
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`LAP ${Math.min(player.lap, LAPS)} / ${LAPS}`, 170, 30);
    // Race time and best lap, centred.
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(formatTime(state.raceTimeMs), 640, 24);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`BEST LAP ${formatTime(player.bestLapMs)}`, 640, 46);
    // Speed and boost, right. The meter sits left of the speed number so the
    // two never overlap.
    ctx.textAlign = 'right';
    ctx.fillStyle = player.boostTime > 0 ? PALETTE.neonCyan : PALETTE.text;
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText(String(Math.round(player.speed * KMH_PER_PX)), 1180, 30);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.fillText('km/h', 1262, 32);
    // Boost meter.
    ctx.fillStyle = '#1b2338';
    roundRect(880, 40, 130, 10, 5);
    ctx.fill();
    ctx.fillStyle = player.boostTime > 0 ? PALETTE.neonCyan : PALETTE.gold;
    if (player.boostMeter > 0) {
      roundRect(880, 40, 130 * (player.boostMeter / 100), 10, 5);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BOOST — SPACE', 880, 34);
    // Position tower.
    const ordered = [...state.cars].sort((a, b) => a.rank - b.rank);
    ctx.fillStyle = PALETTE.panel;
    roundRect(1092, 68, 172, 26 + ordered.length * 24, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('POSITIONS', 1104, 82);
    ordered.forEach((car, i) => {
      const y = 100 + i * 24;
      ctx.fillStyle = car.colour;
      ctx.fillRect(1104, y - 6, 12, 12);
      ctx.fillStyle = car.driver === 0 ? '#ffffff' : PALETTE.text;
      ctx.font = (car.driver === 0 ? 'bold ' : '') + '14px system-ui, sans-serif';
      ctx.fillText(`${car.rank}  ${car.name}`, 1122, y);
      const leader = ordered[0];
      const gap = leader.finished && car.finished
        ? `+${((car.finishTimeMs - leader.finishTimeMs) / 1000).toFixed(1)}`
        : car === leader ? 'LEADER' : `-${Math.max(0, Math.round((leader.progress - car.progress) / 10))}m`;
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(gap, 1252, y);
      ctx.textAlign = 'left';
    });
    // Bottom hints and the BOOST button.
    ctx.fillStyle = 'rgba(7, 10, 22, 0.7)';
    ctx.fillRect(0, 692, FIELD.width, 28);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '14px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('↑ accelerate · ← → steer · ↓ brake · SPACE boost · P pause · M mute', 16, 707);
    if (screen === SCREEN_PLAY) {
      ctx.fillStyle = player.boostMeter > 20 ? 'rgba(250, 204, 21, 0.9)' : 'rgba(120, 130, 160, 0.6)';
      roundRect(1108, 624, 140, 52, 10);
      ctx.fill();
      ctx.fillStyle = '#11141b';
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOOST', 1178, 651);
    }
  }

  /** Big centre text with a glow, for countdowns and announcements. */
  function bigText(text, y, size, colour) {
    ctx.save();
    ctx.font = `bold ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = colour;
    ctx.shadowBlur = 28;
    ctx.fillStyle = colour;
    ctx.fillText(text, FIELD.width / 2, y);
    ctx.restore();
  }

  function drawTitle(state, best) {
    ctx.fillStyle = 'rgba(5, 7, 15, 0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.neonCyan;
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('N E O N   N I G H T   G R A N D   P R I X', 640, 148);
    bigText('EMBER CIRCUIT', 235, 96, '#ff7a1a');
    ctx.fillStyle = PALETTE.text;
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText('3 laps · 6 cars · boost pads · oil slicks · corners that reward braking early', 640, 300);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('PRESS SPACE OR CLICK TO RACE', 640, 372);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Arrows / WASD to drive · Space to boost · P pause · M mute', 640, 420);
    if (best.raceMs > 0) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillText(`BEST RACE ${formatTime(best.raceMs)}   ·   BEST LAP ${formatTime(best.lapMs)}`, 640, 462);
    }
    // The grid, lined up behind the title.
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('YOU start last — chase down NOVA, VOLT, FLINT, ORBIT and MIST.', 640, 500);
  }

  function drawCountdown(state) {
    const shown = Math.ceil(state.countdown);
    if (state.countdown > 0 && shown >= 1) {
      // Three start lights above the number.
      for (let i = 0; i < 3; i += 1) {
        ctx.fillStyle = i < shown ? '#ff2d55' : '#3a4358';
        ctx.beginPath();
        ctx.arc(580 + i * 60, 180, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      bigText(String(shown), 360, 170, '#ffffff');
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GET READY', 640, 500);
    }
  }

  function drawGo() {
    bigText('GO!', 360, 170, '#a3e635');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(5, 7, 15, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    bigText('PAUSED', 330, 84, '#f2f5fa');
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Press P or Space to keep racing', 640, 410);
  }

  function drawOver(state, best, isNewBest) {
    const results = state.results || [];
    ctx.fillStyle = 'rgba(5, 7, 15, 0.66)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const player = results.find((r) => r.name === 'YOU');
    ctx.textAlign = 'center';
    bigText('RACE COMPLETE', 110, 64, '#facc15');
    if (player) {
      ctx.fillStyle = ORDINAL_COLOURS[player.position - 1];
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.fillText(`YOU FINISHED ${ordinal(player.position).toUpperCase()}`, 640, 178);
    }
    // Results table.
    const x = 390;
    const w = 500;
    ctx.fillStyle = PALETTE.panel;
    roundRect(x, 210, w, 44 + results.length * 40, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    ctx.textAlign = 'left';
    results.forEach((row, i) => {
      const y = 244 + i * 40;
      ctx.fillStyle = row.colour;
      ctx.fillRect(x + 18, y - 8, 14, 14);
      ctx.fillStyle = row.name === 'YOU' ? '#ffffff' : PALETTE.text;
      ctx.font = (row.name === 'YOU' ? 'bold ' : '') + '20px system-ui, sans-serif';
      ctx.fillText(`${row.position}  ${row.name}`, x + 44, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(row.finished ? formatTime(row.timeMs) : `~${formatTime(row.timeMs)}`, x + w - 18, y);
      ctx.textAlign = 'left';
      if (i < results.length - 1) {
        ctx.strokeStyle = 'rgba(120, 140, 190, 0.18)';
        ctx.beginPath();
        ctx.moveTo(x + 18, y + 20);
        ctx.lineTo(x + w - 18, y + 20);
        ctx.stroke();
      }
    });
    ctx.textAlign = 'center';
    if (isNewBest) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 26px system-ui, sans-serif';
      ctx.fillText('★ NEW BEST RACE TIME ★', 640, 210 + 44 + results.length * 40 + 34);
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText(`BEST RACE ${formatTime(best.raceMs)}   ·   BEST LAP ${formatTime(best.lapMs)}`, 640, 210 + 44 + results.length * 40 + 68);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('PRESS SPACE TO RACE AGAIN', 640, 210 + 44 + results.length * 40 + 106);
  }

  /** Paint one frame: the world, then the screen on top of it. */
  function draw(state, screen, best, goFlash) {
    drawBackdrop();
    drawTrack(state);
    const ordered = [...state.cars].sort((a, b) => a.rank - b.rank);
    // Last place first, so the leader paints on top.
    for (let i = ordered.length - 1; i >= 0; i -= 1) {
      drawCar(ordered[i], ordered[i].driver === 0, ordered[i].driver === 0);
    }
    drawSpeedLines(playerCar(state));
    if (screen === SCREEN_TITLE) {
      drawTitle(state, best);
      return;
    }
    drawHud(state, screen);
    if (screen === SCREEN_COUNTDOWN) drawCountdown(state);
    else if (screen === SCREEN_PLAY && goFlash) drawGo();
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawOver(state, best, state.isNewBest);
  }

  return { draw };
}
