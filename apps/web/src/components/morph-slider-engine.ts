/* Adapted from React Bits MorphSlider by David Haz; see MORPH-SLIDER-LICENSE.md. */

import { gsap } from "gsap";
import { Mesh, Program, Renderer, Texture, Triangle } from "ogl";
import { fragmentShader, vertexShader } from "./morph-slider-shaders";
import type { MorphItem, MorphTransition } from "./morph-slider-types";

export interface EngineOptions {
	aberration: number;
	drift: number;
	duration: number;
	ease: string;
	intensity: number;
	loop: boolean;
	overlayColor: string;
	scale: number;
	transition: MorphTransition;
}

type GL = Renderer["gl"];

const TRANSITIONS: Record<MorphTransition, number> = {
	melt: 0,
	ripple: 1,
	shear: 2,
	swirl: 3,
};

function makeFallbackTexture(gl: GL): Texture {
	const size = 4;
	const data = new Uint8Array(size * size * 4);
	for (let i = 0; i < size * size; i++) {
		data[i * 4] = 24;
		data[i * 4 + 1] = 24;
		data[i * 4 + 2] = 28;
		data[i * 4 + 3] = 255;
	}
	return new Texture(gl, {
		image: data,
		width: size,
		height: size,
		generateMipmaps: false,
	});
}
function hexToRgb(hex: string): [number, number, number] {
	let h = (hex || "#000000").replace("#", "");
	if (h.length === 3) {
		h = h
			.split("")
			.map((c) => c + c)
			.join("");
	}
	const n = Number.parseInt(h, 16);
	return [
		(Math.floor(n / 65_536) % 256) / 255,
		(Math.floor(n / 256) % 256) / 255,
		(n % 256) / 255,
	];
}

interface EngineConfig {
	dprCap: number;
	getOptions: () => EngineOptions;
	items: MorphItem[];
	onIndexChange: (index: number) => void;
	reducedMotion: boolean;
	startIndex: number;
}
export class MorphEngine {
	private readonly container: HTMLElement;
	private readonly items: MorphItem[];
	private readonly getOptions: () => EngineOptions;
	private readonly onIndexChange: (index: number) => void;
	private readonly reducedMotion: boolean;

	private current: number;
	private animating = false;
	private dragging = false;
	private dragDir = 0;
	private shownIndex: number;
	private tween: gsap.core.Tween | null = null;
	private readonly renderer: Renderer;
	private readonly gl: GL;
	private readonly canvas: HTMLCanvasElement;
	private readonly geometry: Triangle;
	private readonly program: Program;
	private readonly mesh: Mesh;
	private readonly textures: Texture[];
	private readonly sizes: [number, number][];
	private readonly requested = new Set<number>();
	private readonly resizeObserver: ResizeObserver;
	private raf = 0;
	private readonly boundLoop: (t: number) => void;
	private readonly boundContextLost: (e: Event) => void;
	constructor(container: HTMLElement, config: EngineConfig) {
		this.container = container;
		this.items = config.items;
		this.getOptions = config.getOptions;
		this.onIndexChange = config.onIndexChange;
		this.reducedMotion = config.reducedMotion;
		this.current = config.startIndex;
		this.shownIndex = config.startIndex;
		this.renderer = new Renderer({
			alpha: false,
			antialias: true,
			dpr: Math.min(window.devicePixelRatio || 1, config.dprCap),
		});
		this.gl = this.renderer.gl;
		this.canvas = this.gl.canvas as HTMLCanvasElement;
		this.gl.clearColor(0.05, 0.05, 0.06, 1);
		this.canvas.className = "morph-slider-canvas";
		container.appendChild(this.canvas);

		this.geometry = new Triangle(this.gl);
		this.textures = this.items.map(() => makeFallbackTexture(this.gl));
		this.sizes = this.items.map(() => [1, 1] as [number, number]);
		const opts = this.getOptions();
		this.program = new Program(this.gl, {
			vertex: vertexShader,
			fragment: fragmentShader,
			uniforms: {
				tCurrent: { value: this.textures[this.current] },
				tNext: { value: this.textures[this.current] },
				uResolution: { value: [1, 1] },
				uCurrentSize: { value: this.sizes[this.current] },
				uNextSize: { value: this.sizes[this.current] },
				uProgress: { value: 0 },
				uDir: { value: 1 },
				uMode: { value: TRANSITIONS[opts.transition] ?? 0 },
				uIntensity: { value: opts.intensity },
				uScale: { value: opts.scale },
				uAberration: { value: opts.aberration },
				uDrift: { value: opts.drift },
				uTime: { value: 0 },
				uReduce: { value: this.reducedMotion ? 1 : 0 },
				uPointer: { value: [0.5, 0.5] },
				uOverlay: { value: hexToRgb(opts.overlayColor) },
			},
		});
		this.mesh = new Mesh(this.gl, {
			geometry: this.geometry,
			program: this.program,
		});

		this.boundContextLost = this.onContextLost.bind(this);
		this.canvas.addEventListener(
			"webglcontextlost",
			this.boundContextLost,
			false
		);

		this.resizeObserver = new ResizeObserver(() => this.resize());
		this.resizeObserver.observe(container);
		this.resize();

		this.loadTextures();

		this.boundLoop = this.loop.bind(this);
		this.raf = requestAnimationFrame(this.boundLoop);
	}
	/** Loads the current and next slide only; the rest load as the slider moves. */
	private loadTextures(): void {
		this.loadTexture(this.current);
		this.loadTexture(this.wrap(this.current + 1));
	}
	private loadTexture(index: number): void {
		const item = this.items[index];
		if (!item || this.requested.has(index)) {
			return;
		}
		this.requested.add(index);
		const placeholder = this.textures[index];
		const img = new Image();
		let triedFallback = false;
		img.crossOrigin = "anonymous";
		img.decoding = "async";
		img.src = item.image;
		img.onload = () => {
			const texture = new Texture(this.gl, { generateMipmaps: false });
			texture.image = img;
			texture.needsUpdate = true;
			this.textures[index] = texture;
			this.sizes[index] = [img.naturalWidth || 1, img.naturalHeight || 1];
			const { uniforms } = this.program;
			if (uniforms.tCurrent.value === placeholder) {
				uniforms.tCurrent.value = texture;
				uniforms.uCurrentSize.value = this.sizes[index];
			}
			if (uniforms.tNext.value === placeholder) {
				uniforms.tNext.value = texture;
				uniforms.uNextSize.value = this.sizes[index];
			}
		};
		img.onerror = () => {
			if (triedFallback || !item.fallbackImage) {
				return;
			}
			triedFallback = true;
			img.src = item.fallbackImage;
		};
	}
	private resize(): void {
		const rect = this.container.getBoundingClientRect();
		const w = Math.max(rect.width, 1);
		const h = Math.max(rect.height, 1);
		this.renderer.setSize(w, h);
		this.program.uniforms.uResolution.value = [
			this.gl.canvas.width,
			this.gl.canvas.height,
		];
	}
	private syncOptions(): void {
		const opts = this.getOptions();
		this.program.uniforms.uMode.value = TRANSITIONS[opts.transition] ?? 0;
		this.program.uniforms.uIntensity.value = opts.intensity;
		this.program.uniforms.uScale.value = opts.scale;
		this.program.uniforms.uAberration.value = opts.aberration;
		this.program.uniforms.uDrift.value = opts.drift;
		this.program.uniforms.uOverlay.value = hexToRgb(opts.overlayColor);
	}
	private loop(t: number): void {
		this.program.uniforms.uTime.value = t * 0.001;
		if (!(this.dragging || this.animating)) {
			this.syncOptions();
		}
		this.renderer.render({ scene: this.mesh });
		this.raf = requestAnimationFrame(this.boundLoop);
	}

	private wrap(i: number): number {
		const n = this.items.length;
		return ((i % n) + n) % n;
	}
	private prepareNext(dir: number): number {
		const target = this.wrap(this.current + dir);
		this.loadTexture(target);
		this.program.uniforms.tCurrent.value = this.textures[this.current];
		this.program.uniforms.uCurrentSize.value = this.sizes[this.current];
		this.program.uniforms.tNext.value = this.textures[target];
		this.program.uniforms.uNextSize.value = this.sizes[target];
		this.program.uniforms.uDir.value = dir;
		return target;
	}
	goTo(dir: number): void {
		if (this.animating || this.dragging || this.items.length < 2) {
			return;
		}
		const opts = this.getOptions();
		if (!opts.loop) {
			const raw = this.current + dir;
			if (raw < 0 || raw > this.items.length - 1) {
				return;
			}
		}
		this.syncOptions();
		const target = this.prepareNext(dir);
		this.animating = true;
		this.announce(target);
		const duration = this.reducedMotion
			? Math.min(opts.duration, 0.4)
			: opts.duration;
		this.tween = gsap.fromTo(
			this.program.uniforms.uProgress,
			{ value: 0 },
			{
				value: 1,
				duration,
				ease: opts.ease,
				onComplete: () => this.commit(target),
			}
		);
	}
	private announce(index: number): void {
		if (index === this.shownIndex) {
			return;
		}
		this.shownIndex = index;
		this.onIndexChange(index);
	}

	private commit(target: number): void {
		this.current = target;
		this.program.uniforms.tCurrent.value = this.textures[target];
		this.program.uniforms.uCurrentSize.value = this.sizes[target];
		this.program.uniforms.uProgress.value = 0;
		this.animating = false;
		this.tween = null;
		this.announce(target);
		this.loadTexture(this.wrap(target + 1));
		this.loadTexture(this.wrap(target - 1));
	}
	next(): void {
		this.goTo(1);
	}

	prev(): void {
		this.goTo(-1);
	}

	setPointer(x: number, y: number): void {
		this.program.uniforms.uPointer.value = [x, y];
	}

	beginDrag(): boolean {
		if (this.animating || this.items.length < 2) {
			return false;
		}
		this.dragging = true;
		this.dragDir = 0;
		this.syncOptions();
		return true;
	}
	drag(ndx: number): void {
		if (!this.dragging) {
			return;
		}
		const opts = this.getOptions();
		const dir = ndx < 0 ? 1 : -1;
		if (!opts.loop) {
			const raw = this.current + dir;
			if (raw < 0 || raw > this.items.length - 1) {
				this.program.uniforms.uProgress.value = 0;
				return;
			}
		}
		if (dir !== this.dragDir) {
			this.dragDir = dir;
			this.prepareNext(dir);
		}
		const progress = Math.min(Math.abs(ndx), 1);
		this.program.uniforms.uProgress.value = progress;
		this.announce(
			progress > 0.5 ? this.wrap(this.current + dir) : this.current
		);
	}
	endDrag(): void {
		if (!this.dragging) {
			return;
		}
		this.dragging = false;
		const p = this.program.uniforms.uProgress.value as number;
		if (this.dragDir === 0) {
			return;
		}
		const target = this.wrap(this.current + this.dragDir);
		const duration = this.reducedMotion ? 0.3 : 0.5;
		this.animating = true;
		if (p > 0.4) {
			this.announce(target);
			this.tween = gsap.to(this.program.uniforms.uProgress, {
				value: 1,
				duration,
				ease: "power2.out",
				onComplete: () => this.commit(target),
			});
		} else {
			this.announce(this.current);
			this.tween = gsap.to(this.program.uniforms.uProgress, {
				value: 0,
				duration,
				ease: "power2.out",
				onComplete: () => {
					this.animating = false;
					this.tween = null;
				},
			});
		}
	}
	private onContextLost(e: Event): void {
		e.preventDefault();
		cancelAnimationFrame(this.raf);
	}
	destroy(): void {
		cancelAnimationFrame(this.raf);
		if (this.tween) {
			this.tween.kill();
		}
		this.resizeObserver.disconnect();
		this.canvas.removeEventListener("webglcontextlost", this.boundContextLost);
		for (const tex of this.textures) {
			if (tex?.texture) {
				this.gl.deleteTexture(tex.texture);
			}
		}
		if (this.program?.program) {
			this.gl.deleteProgram(this.program.program);
		}
		const ext = this.gl.getExtension("WEBGL_lose_context");
		if (ext) {
			ext.loseContext();
		}
		if (this.canvas.parentNode) {
			this.canvas.parentNode.removeChild(this.canvas);
		}
	}
}
