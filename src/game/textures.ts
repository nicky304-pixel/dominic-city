import * as THREE from 'three';

export interface CityTextures {
  asphalt: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  skyscraperGlass: THREE.CanvasTexture[];
  skyscraperEmissive: THREE.CanvasTexture[];
  residentialWall: THREE.CanvasTexture;
  shopFront: THREE.CanvasTexture;
  bridgeDeck: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  parkPath: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createCityTextures(maxAnisotropy: number): CityTextures {
  const allTextures: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    allTextures.push(t);
    return t;
  };

  // 1. Asphalt grain texture
  const [asphC, asphCtx] = makeCanvas(512, 512);
  asphCtx.fillStyle = '#252932';
  asphCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 28 + Math.floor(Math.random() * 24);
    asphCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    asphCtx.fillRect(x, y, 2, 2);
  }
  // Subtle tire wear bands
  asphCtx.fillStyle = 'rgba(15, 18, 24, 0.18)';
  asphCtx.fillRect(85, 0, 60, 512);
  asphCtx.fillRect(365, 0, 60, 512);
  const asphalt = track(finalizeColorTexture(asphC, maxAnisotropy, 1, 1));

  // 2. Sidewalk concrete pavers
  const [swC, swCtx] = makeCanvas(256, 256);
  swCtx.fillStyle = '#9aa1ab';
  swCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3500; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 140 + Math.floor(Math.random() * 28);
    swCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    swCtx.fillRect(x, y, 2, 2);
  }
  swCtx.strokeStyle = 'rgba(70, 76, 86, 0.45)';
  swCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    swCtx.beginPath();
    swCtx.moveTo(i, 0);
    swCtx.lineTo(i, 256);
    swCtx.stroke();
    swCtx.beginPath();
    swCtx.moveTo(0, i);
    swCtx.lineTo(256, i);
    swCtx.stroke();
  }
  const sidewalk = track(finalizeColorTexture(swC, maxAnisotropy, 1, 1));

  // 3. Grass turf texture
  const [grC, grCtx] = makeCanvas(256, 256);
  grCtx.fillStyle = '#3f6d3a';
  grCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const g = 88 + Math.floor(Math.random() * 44);
    const r = 46 + Math.floor(Math.random() * 26);
    const b = 42 + Math.floor(Math.random() * 22);
    grCtx.fillStyle = `rgb(${r},${g},${b})`;
    grCtx.fillRect(x, y, 2, 3);
  }
  const grass = track(finalizeColorTexture(grC, maxAnisotropy, 12, 12));

  // 4. Park gravel/stone footpath
  const [ppC, ppCtx] = makeCanvas(256, 256);
  ppCtx.fillStyle = '#c8beaa';
  ppCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 175 + Math.floor(Math.random() * 40);
    ppCtx.fillStyle = `rgb(${v},${v - 6},${v - 18})`;
    ppCtx.fillRect(x, y, 2, 2);
  }
  const parkPath = track(finalizeColorTexture(ppC, maxAnisotropy, 1, 1));

  // 5. Water texture
  const [waC, waCtx] = makeCanvas(512, 512);
  const waGrad = waCtx.createLinearGradient(0, 0, 512, 512);
  waGrad.addColorStop(0, '#0f3d5e');
  waGrad.addColorStop(0.5, '#155478');
  waGrad.addColorStop(1, '#0d3654');
  waCtx.fillStyle = waGrad;
  waCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 18 + Math.random() * 46;
    waCtx.fillStyle = `rgba(140, 210, 245, ${0.06 + Math.random() * 0.1})`;
    waCtx.fillRect(x, y, w, 2);
  }
  const water = track(finalizeColorTexture(waC, maxAnisotropy, 10, 3));

  // 6. Skyscraper curtain wall textures (3 architectural palettes) + emissive window maps
  const towerPalettes = [
    { frame: '#1f2937', glassA: '#436c8f', glassB: '#2d4c69', lit: '#ffe9b8' },
    { frame: '#2a2623', glassA: '#7a6855', glassB: '#4f4339', lit: '#ffdca8' },
    { frame: '#141b24', glassA: '#31546b', glassB: '#1f3647', lit: '#d8f1ff' },
  ];
  const skyscraperGlass: THREE.CanvasTexture[] = [];
  const skyscraperEmissive: THREE.CanvasTexture[] = [];

  towerPalettes.forEach((pal) => {
    const [glC, glCtx] = makeCanvas(512, 512);
    const [emC, emCtx] = makeCanvas(512, 512);

    glCtx.fillStyle = pal.frame;
    glCtx.fillRect(0, 0, 512, 512);
    emCtx.fillStyle = '#000000';
    emCtx.fillRect(0, 0, 512, 512);

    const cols = 8;
    const rows = 12;
    const cw = 512 / cols;
    const rh = 512 / rows;

    for (let r = 0; r < rows; r++) {
      // Spandrel structural floor band
      glCtx.fillStyle = pal.frame;
      glCtx.fillRect(0, r * rh, 512, 8);

      for (let c = 0; c < cols; c++) {
        const px = c * cw + 5;
        const py = r * rh + 9;
        const pw = cw - 10;
        const ph = rh - 13;

        const grad = glCtx.createLinearGradient(px, py, px, py + ph);
        grad.addColorStop(0, pal.glassA);
        grad.addColorStop(1, pal.glassB);
        glCtx.fillStyle = grad;
        glCtx.fillRect(px, py, pw, ph);

        // Subtle reflection diagonal
        glCtx.fillStyle = 'rgba(255,255,255,0.10)';
        glCtx.fillRect(px + 2, py + 2, pw * 0.35, ph - 4);

        // Lit office floors (some lit, some dark)
        if (Math.random() < 0.42) {
          emCtx.fillStyle = pal.lit;
          emCtx.globalAlpha = 0.35 + Math.random() * 0.55;
          emCtx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
          emCtx.globalAlpha = 1;
        }
      }
    }
    skyscraperGlass.push(track(finalizeColorTexture(glC, maxAnisotropy, 1, 1)));
    skyscraperEmissive.push(track(finalizeColorTexture(emC, maxAnisotropy, 1, 1)));
  });

  // 7. Residential brick/stucco wall texture
  const [resC, resCtx] = makeCanvas(256, 256);
  resCtx.fillStyle = '#d6cfc2';
  resCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    resCtx.fillStyle = `rgba(120,110,98,${Math.random() * 0.12})`;
    resCtx.fillRect(Math.random() * 256, Math.random() * 256, 4, 2);
  }
  // Windows
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const wx = 26 + col * 78;
      const wy = 32 + row * 112;
      resCtx.fillStyle = '#ffffff';
      resCtx.fillRect(wx - 4, wy - 4, 52, 68);
      resCtx.fillStyle = '#29435c';
      resCtx.fillRect(wx, wy, 44, 60);
      resCtx.fillStyle = 'rgba(255,255,255,0.22)';
      resCtx.fillRect(wx + 4, wy + 4, 14, 52);
    }
  }
  const residentialWall = track(finalizeColorTexture(resC, maxAnisotropy, 1, 1));

  // 8. Shopfront facade texture
  const [shC, shCtx] = makeCanvas(512, 256);
  shCtx.fillStyle = '#2f3540';
  shCtx.fillRect(0, 0, 512, 256);
  // Large display windows
  for (let i = 0; i < 3; i++) {
    const sx = 24 + i * 162;
    shCtx.fillStyle = '#182433';
    shCtx.fillRect(sx, 78, 138, 152);
    shCtx.fillStyle = 'rgba(255, 224, 160, 0.35)';
    shCtx.fillRect(sx + 8, 86, 122, 136);
    shCtx.fillStyle = 'rgba(255,255,255,0.16)';
    shCtx.fillRect(sx + 12, 90, 32, 128);
  }
  // Sign band
  shCtx.fillStyle = '#111621';
  shCtx.fillRect(0, 12, 512, 50);
  shCtx.fillStyle = '#f59e0b';
  shCtx.fillRect(18, 28, 140, 14);
  shCtx.fillStyle = '#38bdf8';
  shCtx.fillRect(190, 28, 130, 14);
  shCtx.fillStyle = '#f43f5e';
  shCtx.fillRect(350, 28, 135, 14);
  const shopFront = track(finalizeColorTexture(shC, maxAnisotropy, 1, 1));

  // 9. Bridge concrete/steel deck texture
  const [brC, brCtx] = makeCanvas(256, 256);
  brCtx.fillStyle = '#474f5c';
  brCtx.fillRect(0, 0, 256, 256);
  brCtx.fillStyle = '#e2b714';
  brCtx.fillRect(123, 0, 4, 256);
  brCtx.fillRect(129, 0, 4, 256);
  brCtx.fillStyle = '#e2e8f0';
  brCtx.fillRect(14, 0, 4, 256);
  brCtx.fillRect(238, 0, 4, 256);
  const bridgeDeck = track(finalizeColorTexture(brC, maxAnisotropy, 1, 6));

  // 10. Soft radial contact shadow
  const [csC, csCtx] = makeCanvas(128, 128);
  const csGrad = csCtx.createRadialGradient(64, 64, 10, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  csGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  csGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.colorSpace = THREE.SRGBColorSpace;
  contactShadow.needsUpdate = true;
  allTextures.push(contactShadow);

  return {
    asphalt,
    sidewalk,
    grass,
    water,
    skyscraperGlass,
    skyscraperEmissive,
    residentialWall,
    shopFront,
    bridgeDeck,
    contactShadow,
    parkPath,
    dispose: () => {
      allTextures.forEach((t) => t.dispose());
    },
  };
}
