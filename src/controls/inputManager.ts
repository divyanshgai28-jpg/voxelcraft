import { HOLD_BREAK_DELAY_MS, MAX_PITCH_RAD, TAP_MAX_DURATION_MS, TAP_MAX_MOVE_PX } from '../constants';

export interface InputCallbacks {
  onAttack(): boolean; // returns true if hit a mob (suppresses block hold)
  onPlaceOrInteract(): void;
  onToggleFlight(): void;
  onToggleInventory(): void;
  onTogglePause(): void;
  onToggleF3(): void;
  onSelectHotbar(index: number): void;
  onCycleHotbar(delta: number): void;
  onDropItem(): void;
  onFirstGesture(): void;
}

export interface BreakRingState {
  active: boolean;
  x: number;
  y: number;
}

/**
 * Multi-touch pointerId-isolated tablet controls + full desktop Keyboard/PointerLock fallback.
 */
export class InputManager {
  // Normalized movement state consumed by physics
  forward = 0;
  strafe = 0;
  jumpHeld = false;
  jumpPressed = false;
  sneak = false;
  sprint = false;
  flyDown = false;

  // Continuous mining & placing flags
  breaking = false;
  placingHeld = false;
  breakRing: BreakRingState = { active: false, x: 0, y: 0 };

  // Desktop keyboard state
  private keys = new Set<string>();
  private pointerLocked = false;
  private lastJumpTapMs = 0;
  private mouseLeftDown = false;
  private mouseRightDown = false;

  // Multi-touch pointerId isolation
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyX = 0;
  private joyY = 0;
  private joySprint = false;
  private joyRadius = 56;

  private lookPointerId: number | null = null;
  private lookStartX = 0;
  private lookStartY = 0;
  private lookLastX = 0;
  private lookLastY = 0;
  private lookStartMs = 0;
  private lookMoved = 0;
  private lookHoldTimer: number | null = null;
  private lookIsHoldingBreak = false;

  private jumpPointerId: number | null = null;
  private flyDownPointerId: number | null = null;

  private sensitivity = 1.0;
  private invertY = false;
  private active = false;

  private pendingYaw = 0;
  private pendingPitch = 0;

  private joyKnobEl: HTMLElement | null = null;
  private joyBaseEl: HTMLElement | null = null;

  constructor(
    private readonly surfaceEl: HTMLElement,
    private readonly cb: InputCallbacks,
  ) {
    this.bindEvents();
  }

  setJoystickElements(base: HTMLElement | null, knob: HTMLElement | null): void {
    this.joyBaseEl = base;
    this.joyKnobEl = knob;
    this.bindTouchZones();
  }

  setOptions(sensitivity: number, invertY: boolean): void {
    this.sensitivity = sensitivity;
    this.invertY = invertY;
  }

  setActive(active: boolean): void {
    this.active = active;
    if (!active) {
      this.resetAll();
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
  }

  consumeLookDelta(): { dyaw: number; dpitch: number } {
    const dyaw = this.pendingYaw;
    const dpitch = this.pendingPitch;
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    return { dyaw, dpitch };
  }

  consumeJumpPressed(): boolean {
    const p = this.jumpPressed;
    this.jumpPressed = false;
    return p;
  }

  resetAll(): void {
    this.keys.clear();
    this.forward = 0;
    this.strafe = 0;
    this.jumpHeld = false;
    this.jumpPressed = false;
    this.sprint = false;
    this.flyDown = false;
    this.breaking = false;
    this.placingHeld = false;
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.joyPointerId = null;
    this.lookPointerId = null;
    this.jumpPointerId = null;
    this.flyDownPointerId = null;
    this.joyX = 0;
    this.joyY = 0;
    this.joySprint = false;
    this.clearHoldTimer();
    this.breakRing.active = false;
    if (this.joyKnobEl) {
      this.joyKnobEl.style.transform = 'translate(0px, 0px)';
    }
  }

  updateCombinedMovement(): void {
    if (!this.active) {
      this.forward = 0;
      this.strafe = 0;
      return;
    }

    let kbF = 0;
    let kbS = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbF += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbF -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbS += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbS -= 1;

    if (this.joyPointerId !== null) {
      this.forward = -this.joyY;
      this.strafe = this.joyX;
    } else {
      this.forward = kbF;
      this.strafe = kbS;
    }

    const kbSprint = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
    this.sprint = kbSprint || this.joySprint;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) {
      this.sneak = true;
    } else if (!this.touchSneakToggled) {
      this.sneak = false;
    }

    this.breaking = this.mouseLeftDown || this.lookIsHoldingBreak;
    this.placingHeld = this.mouseRightDown;
  }

  touchSneakToggled = false;

  toggleSneak(): boolean {
    this.touchSneakToggled = !this.touchSneakToggled;
    this.sneak = this.touchSneakToggled;
    return this.touchSneakToggled;
  }

  bindJumpButton(el: HTMLElement | null): void {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.cb.onFirstGesture();
      if (this.jumpPointerId !== null) return;
      this.jumpPointerId = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
      const now = performance.now();
      if (now - this.lastJumpTapMs < 280) {
        this.cb.onToggleFlight();
        this.lastJumpTapMs = 0;
      } else {
        this.lastJumpTapMs = now;
      }
      this.jumpHeld = true;
      this.jumpPressed = true;
    });
    const endJump = (e: PointerEvent) => {
      if (e.pointerId !== this.jumpPointerId) return;
      this.jumpPointerId = null;
      this.jumpHeld = false;
    };
    el.addEventListener('pointerup', endJump);
    el.addEventListener('pointercancel', endJump);
  }

  bindFlyDownButton(el: HTMLElement | null): void {
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (this.flyDownPointerId !== null) return;
      this.flyDownPointerId = e.pointerId;
      el.setPointerCapture?.(e.pointerId);
      this.flyDown = true;
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.flyDownPointerId) return;
      this.flyDownPointerId = null;
      this.flyDown = false;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  private bindTouchZones(): void {
    const base = this.joyBaseEl;
    if (!base) return;
    base.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      this.cb.onFirstGesture();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      base.setPointerCapture?.(e.pointerId);
      const rect = base.getBoundingClientRect();
      this.joyOriginX = rect.left + rect.width / 2;
      this.joyOriginY = rect.top + rect.height / 2;
      this.joyRadius = Math.max(40, rect.width * 0.45);
      this.updateJoystick(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      e.preventDefault();
      this.updateJoystick(e.clientX, e.clientY);
    });
    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      this.joyPointerId = null;
      this.joyX = 0;
      this.joyY = 0;
      this.joySprint = false;
      if (this.joyKnobEl) {
        this.joyKnobEl.style.transform = 'translate(0px, 0px)';
        this.joyKnobEl.classList.remove('sprinting');
      }
    };
    base.addEventListener('pointerup', endJoy);
    base.addEventListener('pointercancel', endJoy);
  }

  private updateJoystick(cx: number, cy: number): void {
    const dx = cx - this.joyOriginX;
    const dy = cy - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.joyRadius);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    this.joyX = ox / this.joyRadius;
    this.joyY = oy / this.joyRadius;
    // Push rim forward to sprint
    this.joySprint = clamped / this.joyRadius >= 0.85 && this.joyY < -0.5;
    if (this.joyKnobEl) {
      this.joyKnobEl.style.transform = `translate(${ox.toFixed(1)}px, ${oy.toFixed(1)}px)`;
      this.joyKnobEl.classList.toggle('sprinting', this.joySprint);
    }
  }

  private clearHoldTimer(): void {
    if (this.lookHoldTimer !== null) {
      window.clearTimeout(this.lookHoldTimer);
      this.lookHoldTimer = null;
    }
    this.lookIsHoldingBreak = false;
  }

  private bindEvents(): void {
    // Touch look / tap-place / hold-break on canvas surface
    this.surfaceEl.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      this.cb.onFirstGesture();

      if (e.pointerType === 'mouse') {
        if (!this.pointerLocked && document.pointerLockElement !== this.surfaceEl) {
          this.surfaceEl.requestPointerLock?.();
        }
        if (e.button === 0) {
          const hitMob = this.cb.onAttack();
          this.mouseLeftDown = !hitMob;
        }
        if (e.button === 2) {
          this.mouseRightDown = true;
          this.cb.onPlaceOrInteract();
        }
        return;
      }

      // Touch pointer: isolated look/break gesture
      if (this.lookPointerId !== null) return;
      this.lookPointerId = e.pointerId;
      this.lookStartX = e.clientX;
      this.lookStartY = e.clientY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.lookStartMs = performance.now();
      this.lookMoved = 0;
      this.lookIsHoldingBreak = false;
      this.breakRing.active = false;
      this.breakRing.x = e.clientX;
      this.breakRing.y = e.clientY;

      this.clearHoldTimer();
      this.lookHoldTimer = window.setTimeout(() => {
        if (this.lookPointerId === e.pointerId && this.lookMoved < 16) {
          this.lookIsHoldingBreak = true;
          this.breakRing.active = true;
          this.breakRing.x = this.lookLastX;
          this.breakRing.y = this.lookLastY;
        }
      }, HOLD_BREAK_DELAY_MS);
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      if (e.pointerType === 'mouse' && this.pointerLocked) {
        const scale = 0.0024 * this.sensitivity;
        this.pendingYaw -= e.movementX * scale;
        this.pendingPitch -= e.movementY * scale * (this.invertY ? -1 : 1);
        return;
      }

      if (e.pointerId !== this.lookPointerId) return;
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.lookMoved += Math.hypot(dx, dy);

      if (this.lookMoved >= 16 && !this.lookIsHoldingBreak) {
        if (this.lookHoldTimer !== null) {
          window.clearTimeout(this.lookHoldTimer);
          this.lookHoldTimer = null;
        }
      }

      const scale = 0.0046 * this.sensitivity;
      this.pendingYaw -= dx * scale;
      this.pendingPitch -= dy * scale * (this.invertY ? -1 : 1);
      if (this.lookIsHoldingBreak) {
        this.breakRing.x = e.clientX;
        this.breakRing.y = e.clientY;
      }
    });

    const endPointer = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        if (e.button === 0) this.mouseLeftDown = false;
        if (e.button === 2) this.mouseRightDown = false;
        return;
      }
      if (e.pointerId !== this.lookPointerId) return;
      const elapsed = performance.now() - this.lookStartMs;
      const moved = Math.hypot(e.clientX - this.lookStartX, e.clientY - this.lookStartY);
      const wasBreaking = this.lookIsHoldingBreak;
      this.clearHoldTimer();
      this.lookPointerId = null;
      this.breakRing.active = false;

      if (!wasBreaking && elapsed < TAP_MAX_DURATION_MS && moved < TAP_MAX_MOVE_PX) {
        if (!this.cb.onAttack()) {
          this.cb.onPlaceOrInteract();
        }
      }
    };
    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

    // Desktop context menu suppression & scroll hotbar
    this.surfaceEl.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => {
      if (!this.active) return;
      this.cb.onCycleHotbar(e.deltaY > 0 ? 1 : -1);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.surfaceEl;
    });

    // Keyboard fallback
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && this.active) {
        e.preventDefault();
      }
      if (e.code === 'F3') {
        e.preventDefault();
        this.cb.onToggleF3();
        return;
      }
      if (e.code === 'Escape') {
        this.cb.onTogglePause();
        return;
      }
      if (!this.active) return;

      if (e.code === 'KeyE' || e.code === 'KeyI') {
        this.cb.onToggleInventory();
        return;
      }
      if (e.code === 'KeyQ') {
        this.cb.onDropItem();
        return;
      }
      if (e.code.startsWith('Digit')) {
        const n = parseInt(e.code.slice(5), 10);
        if (n >= 1 && n <= 9) this.cb.onSelectHotbar(n - 1);
      }
      if (e.code === 'Space' && !e.repeat) {
        const now = performance.now();
        if (now - this.lastJumpTapMs < 280) {
          this.cb.onToggleFlight();
          this.lastJumpTapMs = 0;
        } else {
          this.lastJumpTapMs = now;
        }
        this.jumpHeld = true;
        this.jumpPressed = true;
      }
      if (e.code === 'KeyF') {
        this.flyDown = true;
      }
      this.keys.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.jumpHeld = false;
      if (e.code === 'KeyF') this.flyDown = false;
    });
  }

  static clampPitch(pitch: number): number {
    return Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, pitch));
  }
}
