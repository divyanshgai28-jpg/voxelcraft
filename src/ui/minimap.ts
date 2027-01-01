import { BlockId } from '../blocks/blockRegistry';

const BLOCK_COLOR: Partial<Record<number, string>> = {
  [BlockId.GRASS]: '#5fa440',
  [BlockId.SNOW_GRASS]: '#dce6ec',
  [BlockId.SNOW]: '#f2f7fb',
  [BlockId.DIRT]: '#855c3c',
  [BlockId.FARMLAND]: '#6e4c2e',
  [BlockId.FARMLAND_WET]: '#442b17',
  [BlockId.SAND]: '#dfd099',
  [BlockId.SANDSTONE]: '#cbb77a',
  [BlockId.STONE]: '#7d7d82',
  [BlockId.COBBLESTONE]: '#6e6e72',
  [BlockId.MOSSY_COBBLE]: '#5b7252',
  [BlockId.STONE_BRICKS]: '#737378',
  [BlockId.WATER]: '#2c76cc',
  [BlockId.ICE]: '#9cd0f2',
  [BlockId.LAVA]: '#ff6600',
  [BlockId.OAK_LOG]: '#6e4f2d',
  [BlockId.SPRUCE_LOG]: '#4a3520',
  [BlockId.OAK_PLANKS]: '#b58b57',
  [BlockId.OAK_LEAVES]: '#3c7a26',
  [BlockId.SPRUCE_LEAVES]: '#285636',
  [BlockId.CACTUS]: '#4a8a34',
  [BlockId.GRAVEL]: '#877f7c',
};

/**
 * Lightweight off-main-cost pixel radar minimap (updated ~5x/sec, zero allocations inside draw!).
 */
export class MinimapRenderer {
  private readonly size = 96;
  private readonly radius = 24; // blocks radius shown (48x48)

  render(
    canvas: HTMLCanvasElement,
    px: number,
    py: number,
    pz: number,
    yaw: number,
    getBlock: (x: number, y: number, z: number) => number,
    spawnPoint: { x: number; z: number } | null,
    mobs: Array<{ x: number; z: number; hostile: boolean }>,
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (canvas.width !== this.size) {
      canvas.width = this.size;
      canvas.height = this.size;
    }

    const cell = this.size / (this.radius * 2);
    const ix = Math.floor(px);
    const iz = Math.floor(pz);
    const topScan = Math.min(126, Math.floor(py) + 22);
    const botScan = Math.max(4, Math.floor(py) - 18);

    ctx.fillStyle = '#151b24';
    ctx.fillRect(0, 0, this.size, this.size);

    for (let dz = -this.radius; dz < this.radius; dz += 2) {
      for (let dx = -this.radius; dx < this.radius; dx += 2) {
        const wx = ix + dx;
        const wz = iz + dz;
        let col = '#1d242e';
        for (let y = topScan; y >= botScan; y--) {
          const b = getBlock(wx, y, wz);
          if (b === BlockId.AIR || b === BlockId.TALL_GRASS || b === BlockId.FLOWER_RED || b === BlockId.FLOWER_YELLOW || b === BlockId.TORCH) continue;
          col = BLOCK_COLOR[b] ?? '#9a8060';
          break;
        }
        ctx.fillStyle = col;
        ctx.fillRect((dx + this.radius) * cell, (dz + this.radius) * cell, cell * 2 + 0.5, cell * 2 + 0.5);
      }
    }

    // Home/Bed pin
    if (spawnPoint) {
      const sx = (spawnPoint.x - px + this.radius) * cell;
      const sz = (spawnPoint.z - pz + this.radius) * cell;
      if (sx >= 3 && sx <= this.size - 3 && sz >= 3 && sz <= this.size - 3) {
        ctx.fillStyle = '#ff4f4f';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.fillRect(sx - 3, sz - 3, 6, 6);
        ctx.strokeRect(sx - 3, sz - 3, 6, 6);
      }
    }

    // Nearby mobs (green = animals, red/magenta = hostiles)
    for (const m of mobs) {
      const mx = (m.x - px + this.radius) * cell;
      const mz = (m.z - pz + this.radius) * cell;
      if (mx >= 2 && mx <= this.size - 2 && mz >= 2 && mz <= this.size - 2) {
        ctx.fillStyle = m.hostile ? '#ff3838' : '#7ef05a';
        ctx.fillRect(mx - 1.5, mz - 1.5, 3, 3);
      }
    }

    // Player heading arrow in center
    ctx.save();
    ctx.translate(this.size / 2, this.size / 2);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0d1117';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.5, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-3.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
