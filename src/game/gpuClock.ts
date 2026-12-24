/** Measures how long the graphics card works on a picture. Not every browser allows it; then `ms` stays null. */
export class GpuClock {
  /** Average over the last pictures, in milliseconds. */
  ms: number | null = null;
  private gl: WebGL2RenderingContext;
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private waiting: WebGLQuery[] = [];
  private spare: WebGLQuery[] = [];
  private open = false;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = this.find();
  }
  private find(): typeof this.ext { return this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as typeof this.ext; }
  begin(): void {
    const { gl, ext } = this;
    if (!ext || this.waiting.length > 4 || this.open) return;
    const q = this.spare.pop() ?? gl.createQuery();
    if (!q) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    this.waiting.push(q);
    this.open = true;
  }
  end(): void {
    const { gl, ext } = this;
    if (!ext || !this.open) return;
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    this.open = false;
    const first = this.waiting[0]!;
    if (this.waiting.length < 2 || !gl.getQueryParameter(first, gl.QUERY_RESULT_AVAILABLE)) return;
    this.waiting.shift();
    const wrong = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean, took = Number(gl.getQueryParameter(first, gl.QUERY_RESULT)) / 1e6;
    this.spare.push(first);
    if (!wrong && took > 0 && took < 10000) this.ms = this.ms === null ? took : this.ms * 0.9 + took * 0.1;
  }
  /** The graphics card was reset; its timers are gone. */
  forget(): void { this.waiting = []; this.spare = []; this.open = false; this.ms = null; this.ext = this.find(); }
}
