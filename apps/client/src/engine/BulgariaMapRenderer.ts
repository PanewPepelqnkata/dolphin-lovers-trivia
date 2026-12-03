import { Application, Assets, Container, Graphics, Polygon, Sprite, Text } from 'pixi.js';
import {
  BULGARIA_GEO_FEATURES,
  CASTLE_TOWER_COUNT,
  PLAYER_COLORS,
  getTerritoriesForMode,
  getTerritoryMapForMode,
  getTerritoryOwnerTheme,
  type GameMode,
  type PublicMatchState,
  type TerritoryAnimationEvent,
  type TerritoryDefinition,
} from '@bulgarium/shared';
import { AGRICULTURE_ART, AGRICULTURE_ASSETS, COUNTRYSIDE_PLOTS, playerCastleId } from './atlasScene.js';

interface Particle {
  gfx: Graphics;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

interface ColorTransition {
  fromColor: number;
  toColor: number;
  fromAlpha: number;
  toAlpha: number;
  elapsed: number;
  duration: number;
}

interface AtlasBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface CastleMarker {
  ownerId: string;
  bannerId: string;
  root: Container;
  flag: Graphics;
  towers: Graphics;
  standingTowers: number;
  bounds: AtlasBounds;
  arrival: number | null;
}

interface TroopSoldier {
  root: Container;
  body: Container;
  weaponArm: Graphics;
  offsetX: number;
  offsetY: number;
  phaseOffset: number;
  fallDir: number;
}

interface TroopSquad {
  key: string;
  fromX: number;
  fromY: number;
  ctrlX: number;
  ctrlY: number;
  toX: number;
  toY: number;
  colorHex: number;
  accentHex: number;
  state: 'marching' | 'engaged' | 'cheering' | 'falling';
  elapsed: number;
  duration: number;
  root: Container;
  soldiers: TroopSoldier[];
  dustTimer: number;
}
const ART = '/assets/art';
const CASTLE_ART = ['royal-blue', 'forest-green', 'garnet-red', 'antique-gold'].map(
  (tint) => `${ART}/buildings/castle-${tint}.webp`
);
const CASTLE_SCALE = .212;
const ATLAS_ART = `${ART}/environment/terrain-relief.webp`;
const MAP_ASSET_URLS = [
  ATLAS_ART,
  ...CASTLE_ART,
  ...AGRICULTURE_ASSETS.map((name) => `${AGRICULTURE_ART}/${name}.webp`),
];

export interface MapInteractionCallbacks {
  onTerritoryClick: (territoryId: string) => void;
  onTerritoryHover?: (territory: TerritoryDefinition | null) => void;
}

const WORLD_W = BULGARIA_GEO_FEATURES.worldWidth;

export type GraphicsQuality = 'high' | 'balanced' | 'economy';
const WORLD_H = BULGARIA_GEO_FEATURES.worldHeight;

function lerpColor(a: number, b: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const ar = (a >> 16) & 0xff;
  const ag = (a >> 8) & 0xff;
  const ab = a & 0xff;
  const br = (b >> 16) & 0xff;
  const bg = (b >> 8) & 0xff;
  const bb = b & 0xff;
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const bl = Math.round(ab + (bb - ab) * clamped);
  return (r << 16) | (g << 8) | bl;
}

/**
 * Painted Bulgarian relief with a retained, server-driven ownership and castle overlay.
 * Quick and Classic use the same geographic registration and unchanged hit polygons.
 */
export class BulgariaMapRenderer {
  private app: Application | null = null;
  private disposed = false;
  private resizeObserver: ResizeObserver | null = null;
  private attackRoute = new Graphics();
  private hoverInk = new Graphics();
  private selectionInk = new Graphics();
  private combatInk = new Graphics();
  private legalInk = new Graphics();
  private borderInk = new Graphics();
  private openingClaimInk = new Graphics({ visible: false });
  private world = new Container();
  private backdropLayer = new Container();
  private territoryLayer = new Container();
  private geographyLayer = new Container();
  private countrysideLayer = new Container();
  private inkLayer = new Container();
  private hitLayer = new Container();
  private castleLayer = new Container();
  private attackLayer = new Container();
  private fxLayer = new Container();

  private mode: GameMode = 'classic';
  private territoryDefs: readonly TerritoryDefinition[] = getTerritoriesForMode('classic');
  private ownership = new Map<string, Graphics>();
  private territoryPaths = new Map<string, number[]>();
  private hoveredId: string | null = null;
  private inspectedId: string | null = null;
  private currentState: PublicMatchState | null = null;
  private legalTargetIds = new Set<string>();
  private attackSource: string | null = null;
  private attackTarget: string | null = null;
  private attackColor = 0;
  private drawnHover: string | null = null;
  private drawnSelection: string | null = null;
  private drawnAttackSource: string | null = null;
  private drawnAttackTarget: string | null = null;
  private lastAnimatedSeq = 0;

  // Authoritative owner tracking for smooth color transitions & coordinated eliminations
  private prevOwners = new Map<string, { ownerId: string | null; fillHex: number; alpha: number }>();
  private transitions = new Map<string, ColorTransition>();

  private particles: Particle[] = [];
  private activeSquad: TroopSquad | null = null;
  private troopLayer = new Container();
  private castleMarkers = new Map<string, CastleMarker>();
  private scenery: { sprite: Sprite; bounds: AtlasBounds }[] = [];
  private wheat: Sprite[] = [];
  private selectionArrival: number | null = null;
  private trauma = 0;
  private shakeTime = 0;
  private animTime = 0;
  private motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  private requestedReduceMotion = false;
  private reduceMotion = this.motionPreference.matches;

  // Camera zoom & pan
  private baseScale = 1;
  private userZoom = 1;
  private panX = 0;
  private panY = 0;
  private isPanning = false;
  private dragMoved = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private wheelHandler: ((e: WheelEvent) => void) | null = null;

  constructor(
    private host: HTMLElement,
    private callbacks: MapInteractionCallbacks
  ) {}

  async init(initialMode: GameMode, quality: GraphicsQuality = 'balanced'): Promise<void> {
    this.mode = initialMode;
    this.territoryDefs = getTerritoriesForMode(initialMode);
    await Assets.load(MAP_ASSET_URLS);
    if (this.disposed) return;

    const app = new Application();
    await app.init({
      background: '#17120e',
      resizeTo: this.host,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : quality === 'economy' ? 1 : 1.5),
      autoDensity: true,
      autoStart: !this.reduceMotion,
    });
    if (this.disposed) {
      app.destroy(true, { children: true });
      return;
    }
    app.ticker.maxFPS = quality === 'economy' ? 30 : 60;
    this.app = app;
    this.host.innerHTML = '';
    this.host.appendChild(app.canvas);

    this.attackLayer.addChild(this.attackRoute);
    this.inkLayer.addChild(this.borderInk, this.legalInk, this.hoverInk, this.selectionInk, this.combatInk, this.openingClaimInk);
    for (const layer of [this.backdropLayer, this.territoryLayer, this.attackLayer, this.castleLayer,
      this.troopLayer, this.geographyLayer, this.countrysideLayer, this.inkLayer, this.fxLayer]) {
      layer.eventMode = 'none';
    }

    this.world.addChild(
      this.backdropLayer,
      this.countrysideLayer,
      this.territoryLayer,
      this.geographyLayer,
      this.inkLayer,
      this.hitLayer,
      this.attackLayer,
      this.castleLayer,
      this.troopLayer,
      this.fxLayer
    );
    app.stage.addChild(this.world);

    this.drawCartographicBackdrop();
    this.buildTerritories();
    this.drawPhysicalGeography();
    this.drawCountryside();
    this.motionPreference.addEventListener('change', this.syncMotion);
    this.syncMotion();
    this.fitWorldToViewport();
    this.setupCameraControls(app);

    this.resizeObserver = new ResizeObserver(() => {
      app.resize();
      this.fitWorldToViewport();
    });
    this.resizeObserver.observe(this.host);

    app.ticker.add((ticker) => {
      const dt = Math.min(0.05, ticker.deltaMS / 1000);
      this.update(dt);
    });
  }

  private setupCameraControls(app: Application): void {
    app.stage.eventMode = 'static';
    app.stage.hitArea = app.screen;

    app.stage.on('pointerdown', (e) => {
      this.isPanning = true;
      this.dragMoved = false;
      this.lastPointerX = e.global.x;
      this.lastPointerY = e.global.y;
    });

    app.stage.on('globalpointermove', (e) => {
      if (!this.isPanning || this.userZoom <= 1.01) return;
      const dx = e.global.x - this.lastPointerX;
      const dy = e.global.y - this.lastPointerY;
      if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
      this.lastPointerX = e.global.x;
      this.lastPointerY = e.global.y;
      this.panX += dx;
      this.panY += dy;
      this.applyCameraTransform();
    });

    const endPan = () => {
      this.isPanning = false;
    };
    app.stage.on('pointerup', endPan);
    app.stage.on('pointerupoutside', endPan);

    this.wheelHandler = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.16 : -0.16;
      this.setZoom(this.userZoom + delta);
    };
    app.canvas.addEventListener('wheel', this.wheelHandler, { passive: false });
  }

  zoomBy(delta: number): void {
    this.setZoom(this.userZoom + delta);
  }

  setZoom(nextZoom: number): void {
    this.userZoom = Math.max(1, Math.min(2.3, nextZoom));
    if (this.userZoom <= 1.01) {
      this.userZoom = 1;
      this.panX = 0;
      this.panY = 0;
    }
    this.applyCameraTransform();
  }

  centerMap(): void {
    this.panX = 0;
    this.panY = 0;
    this.applyCameraTransform();
  }

  resetCamera(): void {
    this.userZoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyCameraTransform();
  }

  setInspectedTerritory(id: string | null): void {
    if (this.inspectedId === id) return;
    this.inspectedId = id;
    this.selectionArrival = id && !this.reduceMotion ? this.animTime : null;
    this.selectionInk.alpha = id && !this.reduceMotion ? .65 : 1;
    this.renderInteraction();
    this.renderStillFrame();
  }

  setReduceMotion(reduce: boolean): void {
    this.requestedReduceMotion = reduce;
    this.syncMotion();
  }

  private syncMotion = (): void => {
    const reduce = this.requestedReduceMotion || this.motionPreference.matches;
    if (reduce === this.reduceMotion && this.app?.ticker.started === !reduce) return;
    this.reduceMotion = reduce;
    if (!this.app) return;
    if (!reduce) {
      this.app.start();
      return;
    }
    this.app.stop();
    this.transitions.clear();
    this.prevOwners.forEach((wash, id) => this.setWash(id, wash.fillHex, wash.alpha));
    this.selectionArrival = null;
    this.selectionInk.alpha = 1;
    this.attackRoute.alpha = 1;
    for (const sprite of this.wheat) sprite.skew.x = 0;
    for (const marker of this.castleMarkers.values()) {
      marker.root.scale.set(1);
      marker.flag.skew.y = 0;
      marker.arrival = null;
    }
    for (const particle of this.particles) particle.gfx.destroy();
    this.particles.length = 0;
    this.trauma = 0;
    this.applyCameraTransform();
  };

  private renderStillFrame(): void {
    if (this.reduceMotion) this.app?.render();
  }

  private fitWorldToViewport(): void {
    if (!this.app) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    // A short, wide canvas can crop the blank north/south parchment margins, not the land.
    const fitHeight = sw >= sh * 2.5 && sh <= 270 ? 552 : WORLD_H;
    this.baseScale = Math.min(sw / WORLD_W, sh / fitHeight) * .96;
    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    if (!this.app) return;
    const sw = this.app.screen.width;
    const sh = this.app.screen.height;
    const scale = this.baseScale * this.userZoom;
    const maxPanX = Math.max(0, (WORLD_W * scale - sw) * 0.55 + 90);
    const maxPanY = Math.max(0, (WORLD_H * scale - sh) * 0.55 + 70);
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));

    this.world.scale.set(scale);
    this.world.position.set(
      (sw - WORLD_W * scale) / 2 + this.panX,
      (sh - WORLD_H * scale) / 2 + this.panY
    );
    this.renderStillFrame();
  }

  private drawCartographicBackdrop(): void {
    const painting = Sprite.from(ATLAS_ART);
    painting.width = WORLD_W;
    painting.height = WORLD_H;
    this.backdropLayer.addChild(painting);

    const cx = 935;
    const cy = 548;
    const compass = new Graphics();
    compass.circle(cx, cy, 20).stroke({ color: 0xdfcf9c, width: .8, alpha: .65 });
    compass.poly([cx, cy - 24, cx + 4, cy - 4, cx + 24, cy, cx + 4, cy + 4,
      cx, cy + 24, cx - 4, cy + 4, cx - 24, cy, cx - 4, cy - 4]).fill({ color: 0xecdca8, alpha: .8 });
    this.backdropLayer.addChild(compass);

    const sea = new Text({ text: 'Черно море', style: {
      fontFamily: 'Cormorant Garamond Variable, Georgia, serif', fontSize: 22,
      fontStyle: 'italic', fontWeight: '600', fill: 0xe8ddbf, letterSpacing: 1.8,
    } });
    sea.anchor.set(.5);
    sea.position.set(902, 335);
    sea.rotation = -.20;
    const danube = new Text({ text: 'Дунав', style: {
      fontFamily: 'Cormorant Garamond Variable, Georgia, serif', fontSize: 18,
      fontStyle: 'italic', fontWeight: '600', fill: 0x3d5c5a, letterSpacing: 1.2,
    } });
    danube.position.set(365, 105);
    this.backdropLayer.addChild(sea, danube);
    this.backdropLayer.addChild(new Graphics().rect(9, 9, WORLD_W - 18, WORLD_H - 18)
      .stroke({ color: 0x7c674a, width: .85, alpha: .6 }));
  }

  private buildTerritories(): void {
    for (const child of this.hitLayer.removeChildren()) child.destroy();
    for (const wash of this.ownership.values()) wash.destroy();
    this.territoryPaths.clear();
    this.ownership.clear();
    this.hoveredId = null;
    this.drawnHover = this.drawnSelection = this.drawnAttackSource = this.drawnAttackTarget = null;
    this.hoverInk.clear();
    this.selectionInk.clear();
    this.combatInk.clear();
    this.borderInk.clear();

    for (const def of this.territoryDefs) {
      const path = def.polygon.flat();
      this.territoryPaths.set(def.id, path);
      this.borderInk.poly(path).stroke({ color: 0x4b392a, width: .9, alpha: .48, join: 'round' });

      const wash = new Graphics().poly(path).fill(0xffffff);
      wash.alpha = 0;
      this.ownership.set(def.id, wash);
      this.territoryLayer.addChild(wash);

      const hit = new Container();
      hit.eventMode = 'static';
      hit.hitArea = new Polygon(path);
      hit.cursor = 'pointer';
      hit.on('pointerover', () => {
        this.hoveredId = def.id;
        this.renderInteraction();
        this.renderStillFrame();
        this.callbacks.onTerritoryHover?.(def);
      });
      hit.on('pointerout', () => {
        if (this.hoveredId !== def.id) return;
        this.hoveredId = null;
        this.renderInteraction();
        this.renderStillFrame();
        this.callbacks.onTerritoryHover?.(null);
      });
      hit.on('pointertap', () => {
        if (!this.dragMoved) this.callbacks.onTerritoryClick(def.id);
      });
      this.hitLayer.addChild(hit);
    }

    const outline = BULGARIA_GEO_FEATURES.outline.flat();
    this.borderInk.poly(outline).stroke({ color: 0xffefd1, width: 3, alpha: .37, join: 'round' });
    this.borderInk.poly(outline).stroke({ color: 0x483827, width: 1.1, alpha: .75, join: 'round' });
  }

  private drawSmoothRiver(
    g: Graphics,
    pts: Array<[number, number]>,
    width: number,
    color: number,
    alpha: number
  ): void {
    if (pts.length < 2) return;
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const xc = (pts[i][0] + pts[i + 1][0]) / 2;
      const yc = (pts[i][1] + pts[i + 1][1]) / 2;
      g.quadraticCurveTo(pts[i][0], pts[i][1], xc, yc);
    }
    const last = pts[pts.length - 1];
    g.lineTo(last[0], last[1]);
    g.stroke({ color, width, alpha, cap: 'round', join: 'round' });
  }

  private drawPhysicalGeography(): void {
    const rivers = BULGARIA_GEO_FEATURES;
    const ink = new Graphics();
    this.drawSmoothRiver(ink, rivers.danubeRiver, 4.6, 0x405c58, .89);
    this.drawSmoothRiver(ink, rivers.danubeRiver, 2.7, 0x779b96, .94);
    this.drawSmoothRiver(ink, rivers.maritsaRiver, 1.5, 0x597f7d, .74);
    this.drawSmoothRiver(ink, rivers.iskarRiver, 1.2, 0x597f7d, .69);
    this.drawSmoothRiver(ink, rivers.strumaRiver, 1.2, 0x597f7d, .69);
    this.drawSmoothRiver(ink, rivers.yantraRiver, 1.05, 0x597f7d, .62);
    this.geographyLayer.addChild(ink);
  }

  private addScenery(layer: Container, sprite: Sprite): void {
    const left = sprite.x - sprite.width * sprite.anchor.x;
    const top = sprite.y - sprite.height * sprite.anchor.y;
    this.scenery.push({ sprite, bounds: { left, right: left + sprite.width, top, bottom: top + sprite.height } });
    layer.addChild(sprite);
  }

  private drawCountryside(): void {
    for (const [asset, x, y, width] of COUNTRYSIDE_PLOTS) {
      const sprite = Sprite.from(`${AGRICULTURE_ART}/${asset}.webp`);
      sprite.anchor.set(.5);
      sprite.position.set(x, y);
      sprite.scale.set(width / sprite.texture.width);
      sprite.alpha = .68;
      this.addScenery(this.countrysideLayer, sprite);
      if (asset.startsWith('wheat')) this.wheat.push(sprite);
    }
  }

  updateState(state: PublicMatchState, legalTargetIds: string[]): void {
    this.currentState = state;
    if (!this.app) return;
    const changedMode = state.mode !== this.mode;
    if (changedMode) {
      this.mode = state.mode;
      this.territoryDefs = getTerritoriesForMode(state.mode);
      this.prevOwners.clear();
      this.transitions.clear();
      this.buildTerritories();
    }
    if (changedMode || legalTargetIds.length !== this.legalTargetIds.size || legalTargetIds.some((id) => !this.legalTargetIds.has(id))) {
      this.legalTargetIds = new Set(legalTargetIds);
      this.legalInk.clear();
      for (const id of legalTargetIds) {
        const path = this.territoryPaths.get(id);
        if (!path) continue;
        this.legalInk.poly(path).stroke({ color: 0x765528, width: 2.3, alpha: .68, join: 'round' });
        this.legalInk.poly(path).stroke({ color: 0xe0c17f, width: 1, alpha: .82, join: 'round' });
      }
    }

    const showOpeningClaims = state.state === 'CASTLE_SELECTION' || state.state === 'EXPANSION';
    let redrawOpeningClaims = showOpeningClaims && (!this.openingClaimInk.visible || changedMode);
    this.openingClaimInk.visible = showOpeningClaims;
    for (const def of this.territoryDefs) {
      const territory = state.territories[def.id];
      const info = getTerritoryOwnerTheme(territory, state.players);
      const ownerId = info?.owner.id ?? null;
      const fillHex = info?.theme.fillHex ?? 0;
      const alpha = info ? (territory?.isCastle ? .49 : .43) : 0;
      const previous = this.prevOwners.get(def.id);
      if (previous?.ownerId === ownerId && previous?.alpha === alpha && previous?.fillHex === fillHex) continue;
      if (showOpeningClaims) redrawOpeningClaims = true;

      const wash = this.ownership.get(def.id)!;
      if (!this.reduceMotion && previous) {
        this.transitions.set(def.id, {
          fromColor: wash.alpha > 0 ? wash.tint : fillHex,
          toColor: ownerId ? fillHex : wash.tint,
          fromAlpha: wash.alpha,
          toAlpha: alpha,
          elapsed: 0,
          duration: .46,
        });
      } else {
        this.setWash(def.id, fillHex, alpha);
      }
      this.prevOwners.set(def.id, { ownerId, fillHex, alpha });
    }
    if (redrawOpeningClaims) {
      this.openingClaimInk.clear();
      for (const player of state.players) {
        const id = playerCastleId(player, state.territories);
        const path = id ? this.territoryPaths.get(id) : undefined;
        if (!path) continue;
        const { fillHex, borderHex } = PLAYER_COLORS[player.colorSlot];
        this.openingClaimInk.poly(path).stroke({ color: fillHex, width: 6, alignment: 1, join: 'round' });
        this.openingClaimInk.poly(path).stroke({ color: borderHex, width: 2, alignment: 1, join: 'round' });
      }
    }

    this.renderAttackIndicator(state);
    this.renderInteraction();
    this.reconcileCastles(state);
    if (state.lastEvent && state.lastEvent.seq > this.lastAnimatedSeq) {
      this.lastAnimatedSeq = state.lastEvent.seq;
      this.triggerAnimationEvent(state.lastEvent, state);
    }
    this.renderStillFrame();
  }

  private setWash(id: string, color: number, alpha: number): void {
    const wash = this.ownership.get(id)!;
    wash.tint = color;
    wash.alpha = alpha;
  }

  private renderInteraction(): void {
    const selectedId = this.inspectedId ?? this.currentState?.selectedTerritoryId ?? null;
    const hoverId = this.hoveredId !== selectedId ? this.hoveredId : null;
    if (this.drawnHover !== hoverId) {
      this.drawnHover = hoverId;
      this.hoverInk.clear();
      const path = hoverId ? this.territoryPaths.get(hoverId) : undefined;
      if (path) {
        this.hoverInk.poly(path).fill({ color: 0xfff8e7, alpha: .12 });
        this.hoverInk.poly(path).stroke({ color: 0xfff3cf, width: 1.8, alpha: .85, join: 'round' });
      }
    }

    const selectionId = selectedId !== this.attackTarget && selectedId !== this.attackSource ? selectedId : null;
    if (this.drawnSelection !== selectionId) {
      this.drawnSelection = selectionId;
      this.selectionInk.clear();
      const path = selectionId ? this.territoryPaths.get(selectionId) : undefined;
      if (path) {
        this.selectionInk.poly(path).fill({ color: 0xffeac0, alpha: .12 });
        this.selectionInk.poly(path).stroke({ color: 0x604429, width: 3.4, alpha: .9, join: 'round' });
        this.selectionInk.poly(path).stroke({ color: 0xf7dc98, width: 1.65, join: 'round' });
      }
    }

    if (this.drawnAttackSource !== this.attackSource || this.drawnAttackTarget !== this.attackTarget) {
      this.drawnAttackSource = this.attackSource;
      this.drawnAttackTarget = this.attackTarget;
      this.combatInk.clear();
      const source = this.attackSource ? this.territoryPaths.get(this.attackSource) : undefined;
      const target = this.attackTarget ? this.territoryPaths.get(this.attackTarget) : undefined;
      if (source) this.combatInk.poly(source).stroke({ color: 0xffd177, width: 2.3, join: 'round' });
      if (target) {
        this.combatInk.poly(target).fill({ color: 0x9e2632, alpha: .16 });
        this.combatInk.poly(target).stroke({ color: 0x792628, width: 4.4, join: 'round' });
        this.combatInk.poly(target).stroke({ color: 0xffbc93, width: 1.35, join: 'round' });
      }
    }
  }

  private drawCastleTowers(gfx: Graphics, standing: number): void {
    gfx.clear().roundRect(-23, 0, 46, 15, 4).fill(0x302016);
    for (let i = 0; i < CASTLE_TOWER_COUNT; i++) {
      const x = -17 + i * 12;
      if (i < standing) {
        gfx.poly([x, 3, x + 2, 3, x + 2, 5, x + 5, 5, x + 5, 3, x + 8, 3, x + 8, 12, x, 12]).fill(0xf5d38b);
      } else {
        gfx.poly([x, 12, x, 8, x + 3, 10, x + 6, 7, x + 8, 10, x + 8, 12]).fill(0xbb7965);
      }
    }
  }

  private reconcileCastles(state: PublicMatchState): void {
    let changed = false;
    for (const [id, marker] of this.castleMarkers) {
      const owner = state.players.find((p) => p.id === marker.ownerId);
      if (owner && owner.bannerId === marker.bannerId && playerCastleId(owner, state.territories) === id && this.territoryPaths.has(id)) {
        const standing = state.territories[id].castleTowers;
        if (standing !== marker.standingTowers) {
          marker.standingTowers = standing;
          this.drawCastleTowers(marker.towers, standing);
        }
        continue;
      }
      marker.root.destroy({ children: true });
      this.castleMarkers.delete(id);
      changed = true;
    }

    for (const player of state.players) {
      const id = playerCastleId(player, state.territories);
      if (!id || this.castleMarkers.has(id)) continue;
      const def = this.territoryDefs.find((entry) => entry.id === id);
      if (!def) continue;
      const [x, y] = def.center;
      const root = new Container({ label: `castle-${id}` });
      root.position.set(x, y);

      const sprite = Sprite.from(CASTLE_ART[player.colorSlot]);
      sprite.anchor.set(.5, .88);
      sprite.scale.set(CASTLE_SCALE);
      root.addChild(sprite);

      const theme = PLAYER_COLORS[player.colorSlot];
      const roofX = (272 - 210) * CASTLE_SCALE;
      const roofY = (24 - .88 * 360) * CASTLE_SCALE;
      const mast = new Graphics().moveTo(roofX, roofY + 1).lineTo(roofX, roofY - 18)
        .stroke({ color: 0x382715, width: 2.4, cap: 'round' });
      mast.circle(roofX, roofY - 18, 2).fill(0xf5d38b);
      root.addChild(mast);

      const flag = new Graphics().moveTo(0, -1).quadraticCurveTo(13, -5, 30, 0)
        .lineTo(25, 7).lineTo(30, 14).quadraticCurveTo(14, 10, 0, 14).closePath()
        .fill(theme.fillHex).stroke({ color: theme.borderHex, width: 1.35, join: 'round' });
      flag.position.set(roofX, roofY - 16);
      this.drawEmblem(flag, player.bannerId);
      root.addChild(flag);

      const standingTowers = state.territories[id].castleTowers;
      const towers = new Graphics();
      towers.y = 8;
      this.drawCastleTowers(towers, standingTowers);
      root.addChild(towers);

      const arrival = !this.reduceMotion && state.lastEvent?.kind === 'castle_placed' &&
        state.lastEvent.targetTerritoryId === id && state.lastEvent.seq > this.lastAnimatedSeq ? this.animTime : null;
      if (arrival !== null) root.scale.set(.82);
      this.castleLayer.addChild(root);
      this.castleMarkers.set(id, {
        ownerId: player.id, bannerId: player.bannerId, root, flag, arrival, towers, standingTowers,
        bounds: { left: x - 42, right: x + 46, top: y + roofY - 21, bottom: y + 23 },
      });
      changed = true;
    }

    if (!changed) return;
    for (const { sprite, bounds } of this.scenery) {
      sprite.visible = true;
      for (const { bounds: castle } of this.castleMarkers.values()) {
        if (bounds.left < castle.right && bounds.right > castle.left && bounds.top < castle.bottom && bounds.bottom > castle.top) {
          sprite.visible = false;
          break;
        }
      }
    }
  }

  private drawEmblem(flag: Graphics, bannerId: string): void {
    const gold = 0xffedac;
    if (bannerId === 'sun_of_preslav') {
      flag.circle(13, 6, 2.4).fill(gold);
      for (let i = 0; i < 8; i++) {
        const angle = i * Math.PI / 4;
        const x = Math.cos(angle);
        const y = Math.sin(angle);
        flag.moveTo(13 + x * 3.3, 6 + y * 3.3).lineTo(13 + x * 4.9, 6 + y * 4.9);
      }
      flag.stroke({ color: gold, width: 1 });
    } else if (bannerId === 'balkan_eagle') {
      flag.poly([5, 2, 10, 4, 12, 5, 13, 2, 15, 2, 15, 5, 17, 4, 22, 2,
        20, 6, 16, 8, 16, 11, 11, 11, 11, 8, 7, 6]).fill(gold);
    } else {
      flag.poly([9, 3, 11, 3, 12, 1, 15, 2, 16, 4, 14, 5, 14, 8, 16, 9,
        15, 11, 12, 10, 11, 8, 10, 11, 7, 11, 9, 7, 6, 5, 7, 4, 9, 5]).fill(gold);
      flag.moveTo(14, 8).quadraticCurveTo(20, 8, 18, 4).stroke({ color: gold, width: 1.2, cap: 'round' });
    }
  }

  private renderAttackIndicator(state: PublicMatchState): void {
    const activeRoute = state.combat?.kind !== 'expansion' && (!state.lastResolution || state.currentQuestion) ? state.combat : null;
    const fromId = activeRoute?.fromTerritoryId ?? null;
    const toId = fromId ? activeRoute?.targetTerritoryId ?? null : null;
    const attacker = activeRoute ? state.players.find((p) => p.id === activeRoute.attackerId) : null;
    const color = attacker ? PLAYER_COLORS[attacker.colorSlot].borderHex : 0xffd76b;
    const routeKey = fromId && toId ? `${fromId}->${toId}:${attacker?.id ?? ''}:${state.currentQuestion?.id ?? ''}` : null;
    if (this.attackSource === fromId && this.attackTarget === toId && this.attackColor === color && (!routeKey || this.activeSquad?.key === routeKey)) return;
    this.attackSource = fromId;
    this.attackTarget = toId;
    this.attackColor = color;
    const g = this.attackRoute.clear();
    if (!fromId || !toId) {
      if (this.activeSquad && (this.activeSquad.state === 'marching' || this.activeSquad.state === 'engaged')) {
        this.clearSquad();
      }
      return;
    }

    const from = this.territoryDefs.find((def) => def.id === fromId);
    const to = this.territoryDefs.find((def) => def.id === toId);
    if (!from || !to) return;
    const [x1, y1] = from.center;
    const [x2, y2] = to.center;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 - 28;
    const angle = Math.atan2(y2 - my, x2 - mx);
    const ax = x2 - Math.cos(angle) * 24;
    const ay = y2 - Math.sin(angle) * 24;
    g.moveTo(x1, y1).quadraticCurveTo(mx, my, ax, ay).stroke({ color: 0x3b291a, width: 5, alpha: .8, cap: 'round' });
    g.moveTo(x1, y1).quadraticCurveTo(mx, my, ax, ay).stroke({ color, width: 2.4, cap: 'round' });
    g.poly([ax, ay, ax - Math.cos(angle - .54) * 13, ay - Math.sin(angle - .54) * 13,
      ax - Math.cos(angle + .54) * 13, ay - Math.sin(angle + .54) * 13])
      .fill(color).stroke({ color: 0x3b291a, width: 1.2, join: 'round' });
    g.circle(x2, y2, 14).stroke({ color: 0x792628, width: 3.2 });
    g.circle(x2, y2, 14).stroke({ color: 0xffbc93, width: 1.25 });

    const slotTheme = attacker ? PLAYER_COLORS[attacker.colorSlot] : PLAYER_COLORS[0];
    this.spawnTroopSquad(
      routeKey!,
      x1,
      y1,
      mx,
      my,
      x2,
      y2,
      slotTheme.fillHex,
      slotTheme.borderHex
    );
  }

  private clearSquad(): void {
    if (!this.activeSquad) return;
    this.troopLayer.removeChild(this.activeSquad.root);
    this.activeSquad.root.destroy({ children: true });
    this.activeSquad = null;
  }

  private buildSoldier(colorHex: number, accentHex: number, isCaptain: boolean, facing: number): TroopSoldier {
    const root = new Container();
    const shadow = new Graphics().ellipse(0, 3, 7.5, 3).fill({ color: 0x160f0a, alpha: 0.45 });
    const body = new Container();
    const torso = new Graphics();
    // Boots & legs
    torso.roundRect(-4, -5, 3.2, 6.5, 1).fill(0x2a1d14);
    torso.roundRect(1, -5, 3.2, 6.5, 1).fill(0x2a1d14);
    // Surcoat / armor tunic
    torso.roundRect(-6, -16, 12, 12, 3).fill(colorHex).stroke({ color: 0x1a110b, width: 1.3 });
    // Heraldic sash
    torso.moveTo(-4, -15).lineTo(4, -6).stroke({ color: accentHex, width: 1.8 });
    // Shield on front side
    const sx = facing >= 0 ? 5 : -5;
    torso.poly([sx - 3.5, -15, sx + 3.5, -15, sx + 3, -8, sx, -5, sx - 3, -8])
      .fill(colorHex)
      .stroke({ color: 0xf4d88c, width: 1.3, join: 'round' });
    // Helmeted head
    torso.circle(0, -21, 5.2).fill(0xd9c2a3).stroke({ color: 0x1a110b, width: 1.1 });
    torso.arc(0, -22, 5.5, Math.PI, 0).fill(0x8e959c).stroke({ color: 0x1a110b, width: 1.1 });
    if (isCaptain) {
      // Captain helmet plume
      torso.poly([0, -27.5, -3 * facing, -33, -7 * facing, -29]).fill(accentHex);
    }

    // Raised weapon / banner arm (pivots at shoulder for marching, cheering, falling)
    const weaponArm = new Graphics();
    weaponArm.position.set(-4 * facing, -13);
    weaponArm.moveTo(0, 0).lineTo(-2 * facing, -13).stroke({ color: 0x3b2818, width: 2.2, cap: 'round' });
    if (isCaptain) {
      weaponArm.poly([-2 * facing, -14, 10 * facing, -11, -2 * facing, -7])
        .fill(colorHex)
        .stroke({ color: 0xf4d88c, width: 1 });
    } else {
      weaponArm.poly([-2 * facing, -17, 0.5 * facing, -12, -4.5 * facing, -12]).fill(0xe4e8ec);
    }

    body.addChild(torso, weaponArm);
    root.addChild(shadow, body);
    return { root, body, weaponArm, offsetX: 0, offsetY: 0, phaseOffset: 0, fallDir: facing >= 0 ? 1 : -1 };
  }

  private spawnTroopSquad(
    key: string,
    fromX: number,
    fromY: number,
    ctrlX: number,
    ctrlY: number,
    toX: number,
    toY: number,
    colorHex: number,
    accentHex: number
  ): void {
    if (this.activeSquad?.key === key && (this.activeSquad.state === 'marching' || this.activeSquad.state === 'engaged')) {
      return;
    }
    this.clearSquad();
    const root = new Container({ label: 'troop-squad' });
    const facing = toX >= fromX ? 1 : -1;
    const formation: Array<[number, number, boolean, number]> = [
      [0, -6, true, 0],
      [-20, 4, false, 1.3],
      [19, 5, false, 2.5],
      [-10, 15, false, 3.8],
      [12, 14, false, 5.1],
    ];
    const soldiers: TroopSoldier[] = formation.map(([ox, oy, isCaptain, phaseOffset], idx) => {
      const s = this.buildSoldier(colorHex, accentHex, isCaptain, facing);
      s.root.scale.set(1.22);
      s.offsetX = ox;
      s.offsetY = oy;
      s.phaseOffset = phaseOffset;
      s.fallDir = idx % 2 === 0 ? 1 : -1;
      s.root.position.set(fromX + ox, fromY + oy);
      root.addChild(s.root);
      return s;
    });
    this.troopLayer.addChild(root);
    this.activeSquad = {
      key,
      fromX,
      fromY,
      ctrlX,
      ctrlY,
      toX,
      toY,
      colorHex,
      accentHex,
      state: this.reduceMotion ? 'engaged' : 'marching',
      elapsed: 0,
      duration: 1.05,
      root,
      soldiers,
      dustTimer: 0,
    };
    if (this.reduceMotion) {
      for (const s of soldiers) s.root.position.set(toX + s.offsetX, toY + s.offsetY);
    }
  }

  private triggerTroopOutcome(outcome: 'cheering' | 'falling', ev: TerritoryAnimationEvent, state: PublicMatchState): void {
    const def = getTerritoryMapForMode(this.mode).get(ev.targetTerritoryId);
    if (!def) return;
    const [cx, cy] = def.center;
    if (!this.activeSquad) {
      const fromDef = ev.fromTerritoryId ? getTerritoryMapForMode(this.mode).get(ev.fromTerritoryId) : undefined;
      const [fx, fy] = fromDef ? fromDef.center : [cx - 40, cy];
      const attackerPlayer = state.combat?.attackerId
        ? state.players.find((p) => p.id === state.combat!.attackerId)
        : undefined;
      const slot = attackerPlayer?.colorSlot ?? ev.colorSlot;
      const theme = PLAYER_COLORS[slot] ?? PLAYER_COLORS[0];
      this.spawnTroopSquad(
        `outcome-${ev.seq}`,
        fx,
        fy,
        (fx + cx) / 2,
        (fy + cy) / 2 - 24,
        cx,
        cy,
        theme.fillHex,
        theme.borderHex
      );
    }
    if (!this.activeSquad) return;
    this.activeSquad.state = outcome;
    this.activeSquad.elapsed = 0;
    this.activeSquad.duration = outcome === 'cheering' ? 2.4 : 2.1;
    for (const s of this.activeSquad.soldiers) {
      s.root.position.set(this.activeSquad.toX + s.offsetX, this.activeSquad.toY + s.offsetY);
    }
  }

  private spawnBurst(cx: number, cy: number, color: number, count: number, upward = 35): void {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const speed = 55 + Math.random() * 130;
      const pGfx = new Graphics();
      pGfx.circle(0, 0, 1.6 + Math.random() * 2.1).fill(i % 2 === 0 ? 0xf6db8b : color);
      pGfx.position.set(cx, cy);
      this.fxLayer.addChild(pGfx);
      this.particles.push({
        gfx: pGfx,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - upward,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.4,
      });
    }
  }

  private triggerAnimationEvent(ev: TerritoryAnimationEvent, state: PublicMatchState): void {
    const def = getTerritoryMapForMode(this.mode).get(ev.targetTerritoryId);
    if (!def) return;
    const [cx, cy] = def.center;
    const color = PLAYER_COLORS[ev.colorSlot]?.fillHex ?? 0xffd166;
    // Never let a stale prior-turn event override a freshly spawned marching squad for a new question
    const isNewMarch = Boolean(state.currentQuestion) && !state.lastResolution;

    if (ev.kind === 'territory_captured' || ev.kind === 'siege_victory' || ev.kind === 'castle_conquered') {
      if (!isNewMarch) this.triggerTroopOutcome('cheering', ev, state);
      if (!this.reduceMotion) {
        this.trauma = Math.min(1, this.trauma + (ev.kind === 'castle_conquered' ? 0.6 : ev.kind === 'siege_victory' ? 0.32 : 0.22));
        this.spawnBurst(cx, cy, color, ev.kind === 'castle_conquered' ? 22 : 14, 70);
      }
      return;
    }

    if (ev.kind === 'territory_defended' || ev.kind === 'siege_failed') {
      if (!isNewMarch) this.triggerTroopOutcome('falling', ev, state);
      if (!this.reduceMotion) {
        this.trauma = Math.min(1, this.trauma + 0.22);
        this.spawnBurst(cx, cy, 0xa89b89, 10, 20);
      }
      return;
    }

    if (this.reduceMotion || ev.kind === 'expansion_failed') return;
    if (ev.kind === 'castle_placed') this.trauma = Math.min(1, this.trauma + 0.16);
    this.spawnBurst(cx, cy, color, 8, 35);
  }

  private update(dt: number): void {
    this.animTime += dt;

    // Animate retained tints/transforms. No polygon tessellation on the ticker.
    for (const [id, tr] of this.transitions) {
      tr.elapsed += dt;
      const t = Math.min(1, tr.elapsed / tr.duration);
      const eased = 1 - (1 - t) ** 3;
      this.setWash(id, lerpColor(tr.fromColor, tr.toColor, eased), tr.fromAlpha + (tr.toAlpha - tr.fromAlpha) * eased);
      if (t === 1) this.transitions.delete(id);
    }

    if (this.selectionArrival !== null) {
      const t = Math.min(1, (this.animTime - this.selectionArrival) / .19);
      this.selectionInk.alpha = 1 - .35 * (1 - t) ** 2;
      if (t === 1) this.selectionArrival = null;
    }

    if (this.attackTarget) this.attackRoute.alpha = .92 + Math.sin(this.animTime * 3.2) * .08;
    const wind = Math.sin(this.animTime * 1.36);
    const crosswind = Math.sin(this.animTime * 1.36 + 1.8);
    const flagBend = (wind + Math.sin(this.animTime * 2.6) * .28) * .088;
    for (let i = 0; i < this.wheat.length; i++) {
      const stand = this.wheat[i];
      if (stand.visible) stand.skew.x = (i % 2 ? wind : crosswind) * .055;
    }
    for (const marker of this.castleMarkers.values()) {
      marker.flag.skew.y = flagBend;
      if (marker.arrival === null) continue;
      const t = Math.min(1, (this.animTime - marker.arrival) / .32);
      marker.root.scale.set(1 - .18 * (1 - t) ** 3);
      if (t === 1) marker.arrival = null;
    }

    // 3b. Troop squad animation (march -> engaged -> victory cheer / defeat fall)
    if (this.activeSquad) {
      const sq = this.activeSquad;
      sq.elapsed += dt;
      if (sq.state === 'marching') {
        const t = Math.min(1, sq.elapsed / sq.duration);
        const e = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
        const inv = 1 - e;
        const px = inv * inv * sq.fromX + 2 * inv * e * sq.ctrlX + e * e * sq.toX;
        const py = inv * inv * sq.fromY + 2 * inv * e * sq.ctrlY + e * e * sq.toY;
        for (const s of sq.soldiers) {
          const step = Math.abs(Math.sin(sq.elapsed * 13 + s.phaseOffset));
          s.root.position.set(px + s.offsetX, py + s.offsetY);
          s.body.position.set(0, -step * 5.5);
          s.body.rotation = Math.sin(sq.elapsed * 13 + s.phaseOffset) * 0.08;
          s.weaponArm.rotation = -0.25 + Math.sin(sq.elapsed * 13 + s.phaseOffset) * 0.25;
        }
        sq.dustTimer += dt;
        if (sq.dustTimer >= 0.09) {
          sq.dustTimer = 0;
          const dust = new Graphics().circle(0, 0, 2.2).fill({ color: 0xd8c39b, alpha: 0.7 });
          dust.position.set(px + (Math.random() - 0.5) * 18, py + 8 + (Math.random() - 0.5) * 6);
          this.fxLayer.addChild(dust);
          this.particles.push({ gfx: dust, vx: (Math.random() - 0.5) * 18, vy: -14 - Math.random() * 14, life: 0, maxLife: 0.45 });
        }
        if (t >= 1) {
          sq.state = 'engaged';
          sq.elapsed = 0;
        }
      } else if (sq.state === 'engaged') {
        for (const s of sq.soldiers) {
          const bob = Math.sin(this.animTime * 4.2 + s.phaseOffset) * 1.5;
          s.root.position.set(sq.toX + s.offsetX, sq.toY + s.offsetY);
          s.body.position.set(0, bob);
          s.body.rotation = 0;
          s.weaponArm.rotation = Math.sin(this.animTime * 3.8 + s.phaseOffset) * 0.14;
        }
      } else if (sq.state === 'cheering') {
        const t = Math.min(1, sq.elapsed / sq.duration);
        for (const s of sq.soldiers) {
          const jump = Math.abs(Math.sin(sq.elapsed * 9.5 + s.phaseOffset));
          s.body.position.set(0, -jump * 13);
          s.body.rotation = Math.sin(sq.elapsed * 9.5 + s.phaseOffset) * 0.14;
          s.weaponArm.rotation = -0.75 - jump * 0.45;
          s.root.alpha = t > 0.78 ? Math.max(0, 1 - (t - 0.78) / 0.22) : 1;
        }
        if (t >= 1) this.clearSquad();
      } else if (sq.state === 'falling') {
        const t = Math.min(1, sq.elapsed / sq.duration);
        const fallProgress = Math.min(1, sq.elapsed / 0.52);
        const easedFall = 1 - (1 - fallProgress) ** 3;
        for (const s of sq.soldiers) {
          s.body.rotation = s.fallDir * easedFall * (Math.PI * 0.48);
          s.body.position.set(s.fallDir * easedFall * 8, easedFall * 5);
          s.weaponArm.rotation = s.fallDir * easedFall * 0.7;
          s.root.alpha = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
        }
        if (t >= 1) this.clearSquad();
      }
    }

    // 4. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.fxLayer.removeChild(p.gfx);
        p.gfx.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      p.gfx.x += p.vx * dt;
      p.gfx.y += p.vy * dt;
      p.vy += 190 * dt;
      p.gfx.alpha = 1 - p.life / p.maxLife;
    }

    // 5. Decaying trauma camera shake
    if (this.trauma > 0 && this.app) {
      this.trauma = Math.max(0, this.trauma - 1.5 * dt);
      const shake = this.trauma * this.trauma;
      this.shakeTime += dt * 32;
      const sw = this.app.screen.width;
      const sh = this.app.screen.height;
      const scale = this.baseScale * this.userZoom;
      const baseX = (sw - WORLD_W * scale) / 2 + this.panX;
      const baseY = (sh - WORLD_H * scale) / 2 + this.panY;
      this.world.position.set(
        baseX + 10 * shake * Math.sin(this.shakeTime * 1.7),
        baseY + 7 * shake * Math.sin(this.shakeTime * 2.3)
      );
      if (this.trauma === 0) {
        this.world.position.set(baseX, baseY);
      }
    }
  }

  destroy(): void {
    this.disposed = true;
    this.motionPreference.removeEventListener('change', this.syncMotion);
    this.resizeObserver?.disconnect();
    if (this.wheelHandler && this.app) {
      this.app.canvas.removeEventListener('wheel', this.wheelHandler);
      this.wheelHandler = null;
    }
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }
}
