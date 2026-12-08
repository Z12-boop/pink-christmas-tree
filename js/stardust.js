/**
 * A lightweight 2D canvas layer for tactile sparkles: click bursts, the little
 * shockwave and the occasional shooting star. Kept separate from WebGL so it
 * remains cheap and always crisp.
 */
export class Stardust {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.reducedMotion = reducedMotion;
    this.particles = [];
    this.waves = [];
    this.flashes = [];
    this.shootingStars = [];
    this.nextShootingStar = 5 + Math.random() * 8;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.sprites = this._makeSprites();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  _makeSprites() {
    const palettes = {
      pink: ['#fff7fb', '#ff9dc8', 'rgba(255,90,157,0)'],
      blush: ['#ffffff', '#ffc7df', 'rgba(255,143,190,0)'],
      lilac: ['#ffffff', '#d8bcff', 'rgba(175,130,255,0)'],
      gold: ['#ffffff', '#ffd9bb', 'rgba(255,180,120,0)'],
    };
    const sprites = {};
    for (const [key, colors] of Object.entries(palettes)) {
      const size = 64;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, colors[0]);
      g.addColorStop(0.18, colors[1]);
      g.addColorStop(0.52, colors[2]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);

      // Four-point sparkle, strongest in the centre.
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.moveTo(size / 2, 5);
      ctx.lineTo(size / 2 + 3.1, size / 2 - 3);
      ctx.lineTo(size - 5, size / 2);
      ctx.lineTo(size / 2 + 3.1, size / 2 + 3);
      ctx.lineTo(size / 2, size - 5);
      ctx.lineTo(size / 2 - 3.1, size / 2 + 3);
      ctx.lineTo(5, size / 2);
      ctx.lineTo(size / 2 - 3.1, size / 2 - 3);
      ctx.closePath();
      ctx.fillStyle = colors[1];
      ctx.globalAlpha = 0.32;
      ctx.fill();
      sprites[key] = c;
    }
    return sprites;
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  burst(x, y, { count = 54, power = 1, palette = 'pink' } = {}) {
    if (this.reducedMotion) count = Math.min(count, 22);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = (60 + Math.random() * 330) * power;
      const life = 0.65 + Math.random() * 1.25;
      const spriteKey =
        Math.random() < 0.6 ? palette : Math.random() < 0.5 ? 'blush' : Math.random() < 0.5 ? 'lilac' : 'gold';
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity + (Math.random() - 0.5) * 48,
        vy: Math.sin(angle) * velocity - Math.random() * 55,
        life,
        maxLife: life,
        size: (5.5 + Math.random() * 17) * power,
        drag: 0.973 + Math.random() * 0.018,
        gravity: 30 + Math.random() * 48,
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 4,
        sprite: spriteKey,
        twinkle: Math.random() * Math.PI * 2,
      });
    }

    this.flashes.push({ x, y, life: 0.42, maxLife: 0.42, power });
    this.waves.push({
      x,
      y,
      life: 0.8,
      maxLife: 0.8,
      radius: 16,
      maxRadius: 185 * power,
    });

    // A few slow, oversized petals drifting away from the burst.
    if (!this.reducedMotion) {
      for (let i = 0; i < 7; i++) {
        const angle = Math.random() * Math.PI * 2;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * (15 + Math.random() * 50),
          vy: Math.sin(angle) * (15 + Math.random() * 50) - 12,
          life: 1.6 + Math.random(),
          maxLife: 2.6,
          size: 9 + Math.random() * 15,
          drag: 0.992,
          gravity: 7,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.6,
          sprite: 'pink',
          twinkle: Math.random() * Math.PI * 2,
        });
      }
    }
  }

  _spawnShootingStar() {
    const fromLeft = Math.random() < 0.35;
    const x = this.width * (fromLeft ? 0.08 + Math.random() * 0.25 : 0.55 + Math.random() * 0.36);
    const y = this.height * (0.04 + Math.random() * 0.28);
    const dir = fromLeft ? 1 : -1;
    const speed = 520 + Math.random() * 300;
    const life = 0.8 + Math.random() * 0.65;
    this.shootingStars.push({
      x,
      y,
      vx: dir * speed,
      vy: speed * 0.54,
      life,
      maxLife: life,
      length: 110 + Math.random() * 150,
    });
  }

  update(dt, elapsed) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.globalCompositeOperation = 'lighter';

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;

      const lifeRatio = p.life / p.maxLife;
      const alpha = Math.min(1, lifeRatio * 2.1) * (0.68 + 0.32 * Math.abs(Math.sin(elapsed * 5 + p.twinkle)));
      const scale = p.size * (0.62 + (1 - lifeRatio) * 0.6);
      const sprite = this.sprites[p.sprite];

      // Motion trail, drawn only for fast particles.
      const speed = Math.hypot(p.vx, p.vy);
      if (speed > 130) {
        ctx.globalAlpha = alpha * 0.25;
        ctx.strokeStyle = p.sprite === 'lilac' ? 'rgba(200,170,255,0.8)' : 'rgba(255,150,196,0.8)';
        ctx.lineWidth = Math.max(0.6, scale * 0.11);
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }

      ctx.globalAlpha = alpha;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.drawImage(sprite, -scale / 2, -scale / 2, scale, scale);
      ctx.restore();
    }

    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const flash = this.flashes[i];
      flash.life -= dt;
      if (flash.life <= 0) {
        this.flashes.splice(i, 1);
        continue;
      }
      const t = 1 - flash.life / flash.maxLife;
      const radius = (36 + t * 108) * flash.power;
      const halo = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
      halo.addColorStop(0, `rgba(255,255,255,${(1 - t) * 0.85})`);
      halo.addColorStop(0.18, `rgba(255,191,222,${(1 - t) * 0.7})`);
      halo.addColorStop(0.52, `rgba(255,96,165,${(1 - t) * 0.26})`);
      halo.addColorStop(1, 'rgba(255,80,150,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(flash.x, flash.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i];
      wave.life -= dt;
      if (wave.life <= 0) {
        this.waves.splice(i, 1);
        continue;
      }
      const t = 1 - wave.life / wave.maxLife;
      const radius = wave.radius + (wave.maxRadius - wave.radius) * (1 - Math.pow(1 - t, 3));
      ctx.globalAlpha = (1 - t) * 0.62;
      ctx.strokeStyle = 'rgba(255,203,226,0.95)';
      ctx.lineWidth = 1.8 * (1 - t) + 0.35;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (!this.reducedMotion) {
      this.nextShootingStar -= dt;
      if (this.nextShootingStar <= 0) {
        this._spawnShootingStar();
        this.nextShootingStar = 8 + Math.random() * 13;
      }
    }

    for (let i = this.shootingStars.length - 1; i >= 0; i--) {
      const s = this.shootingStars[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shootingStars.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const alpha = Math.sin((1 - s.life / s.maxLife) * Math.PI) * 0.55;
      const speed = Math.hypot(s.vx, s.vy);
      const tailX = s.x - (s.vx / speed) * s.length;
      const tailY = s.y - (s.vy / speed) * s.length;

      const gradient = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
      gradient.addColorStop(0, `rgba(255,240,249,${alpha})`);
      gradient.addColorStop(0.25, `rgba(255,166,207,${alpha * 0.55})`);
      gradient.addColorStop(1, 'rgba(255,130,185,0)');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 1.3;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      const halo = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, 12);
      halo.addColorStop(0, `rgba(255,255,255,${alpha})`);
      halo.addColorStop(0.4, `rgba(255,190,222,${alpha * 0.5})`);
      halo.addColorStop(1, 'rgba(255,160,200,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 12, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  clear() {
    this.particles.length = 0;
    this.waves.length = 0;
    this.flashes.length = 0;
    this.shootingStars.length = 0;
  }
}
